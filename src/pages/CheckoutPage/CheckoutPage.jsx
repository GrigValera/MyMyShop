import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { checkoutService } from '../../features/checkout/api/checkoutService';
import { clearCart, removeFromCart } from '../../features/cart/store/cartSlice';
import styles from './CheckoutPage.module.css';

export default function CheckoutPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const headingRef = useRef(null);
  const pending = useRef(false);
  const submission = useRef(null);
  const placed = useRef(false);
  const cartItems = useSelector((state) => state.cart.items);
  const customer = useSelector((state) => state.auth.mode === 'customer');
  const preview = checkoutService.preview(cartItems);
  const [request, setRequest] = useState({ postalCode: '' });
  const [result, setResult] = useState(null);
  const [deliveryId, setDeliveryId] = useState('');
  const [orderStatus, setOrderStatus] = useState('');
  const current = result?.items === cartItems && result?.request === request ? result.quote : null;

  useEffect(() => {
    if (!cartItems.length) return;
    const controller = new AbortController();
    checkoutService.quote(cartItems, request.postalCode, controller.signal).then(quote => {
      if (!controller.signal.aborted) setResult({ items: cartItems, request, quote });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ items: cartItems, request, quote: { status: 'unavailable' } });
    });
    return () => controller.abort();
  }, [cartItems, request]);

  useEffect(() => { headingRef.current?.focus(); }, []);
  useEffect(() => () => {
    if (placed.current) dispatch(clearCart());
  }, [dispatch]);

  if (preview.items.length === 0) return <Navigate to="/cart" replace />;

  if (!current) return <div className={styles.page}>
    <h1 ref={headingRef} tabIndex={-1}>{t('checkout.title')}</h1>
    <p role="status">{t('checkout.quoteLoading')}</p>
  </div>;

  if (current.status === 'stock') return <div className={styles.page}>
    <h1 ref={headingRef} tabIndex={-1}>{t('checkout.liveTitle')}</h1>
    <section className={styles.notice} role="alert">
      <h2>{t('checkout.stockTitle')}</h2>
      <ul>
        {current.unavailable.map(item => (
          <li key={`${item.source}:${item.id}`}>
            {cartItems.find(row => row.id === item.id && (row.source || 'demo') === item.source)?.title}
            {' — '}{t('checkout.stockCount', { count: item.available })}
            {item.available === 0 && <button type="button" className={styles.inlineAction} onClick={() => {
              for (const row of cartItems) {
                if (row.id === item.id && (row.source || 'demo') === item.source) dispatch(removeFromCart(row));
              }
            }}>{t('cart.remove')}</button>}
          </li>
        ))}
      </ul>
      <Link to="/cart" className={styles.returnLink}>{t('checkout.backToCart')}</Link>
    </section>
  </div>;

  if (current.status === 'ready') {
    const money = new Intl.NumberFormat(i18n.language, { style: 'currency', currency: current.currency });
    const format = minor => money.format(minor / 100);
    const selected = current.delivery.find(method => method.id === deliveryId);
    const courierAvailable = current.delivery.some(method => method.type === 'courier');
    async function placeOrder(event) {
      event.preventDefault();
      if (!selected || pending.current) return;
      const input = Object.fromEntries(new FormData(event.currentTarget));
      const options = {
        ...input, deliveryId, expectedTotalMinor: selected.totalMinor,
        ...(request.postalCode ? { postalCode: request.postalCode } : {}),
      };
      const key = JSON.stringify({ items: cartItems, options });
      if (submission.current?.key !== key) submission.current = { key, id: crypto.randomUUID() };
      pending.current = true;
      setOrderStatus('pending');
      try {
        const response = await checkoutService.place(cartItems, { ...options, requestKey: submission.current.id });
        if (response.order) {
          placed.current = true;
          navigate('/account/orders/' + response.order.id, { replace: true, state: { orderPlaced: true } });
        } else {
          setOrderStatus(response.error || 'unavailable');
        }
      } catch {
        setOrderStatus('unavailable');
      } finally {
        pending.current = false;
      }
    }

    return <div className={`${styles.page} ${styles.livePage}`}>
      <h1 ref={headingRef} tabIndex={-1}>{t('checkout.liveTitle')}</h1>
      <div className={styles.liveGrid}>
        <section className={styles.summary} aria-labelledby="delivery-heading">
          <h2 id="delivery-heading">{t('checkout.receiving')}</h2>
          <form className={styles.postalForm} onSubmit={event => {
            event.preventDefault();
            const postalCode = new FormData(event.currentTarget).get('postalCode');
            if (postalCode !== request.postalCode) {
              setDeliveryId('');
              setRequest({ postalCode });
            }
          }}>
            <label className={styles.nameField}>
              {t('checkout.postalCode')}
              <input name="postalCode" autoComplete="postal-code" inputMode="numeric"
                pattern="[0-9]{6}" maxLength={6} required defaultValue={request.postalCode} />
            </label>
            <button type="submit" className={styles.confirm}>{t('checkout.checkDelivery')}</button>
          </form>
          {request.postalCode && !courierAvailable && <p role="status" className={styles.priceNote}>
            {t('checkout.noCourier', { postalCode: request.postalCode })}
          </p>}
          {current.delivery.length > 0 && <fieldset className={styles.methods}>
            <legend>{t('checkout.chooseReceiving')}</legend>
            {current.delivery.map(method => <label className={styles.deliveryOption} key={method.id}>
              <input type="radio" name="delivery" value={method.id} checked={deliveryId === method.id} onChange={() => setDeliveryId(method.id)} />
              <span>
                <b>{method.label}</b>
                <small>{method.type === 'pickup' ? method.address : t('checkout.deliveryPostal', { postalCode: request.postalCode })}</small>
                <small>{method.daysMin === method.daysMax
                  ? t('checkout.deliveryDays', { count: method.daysMin })
                  : t('checkout.deliveryRange', { from: method.daysMin, to: method.daysMax })}</small>
              </span>
              <strong>{format(method.priceMinor)}</strong>
            </label>)}
          </fieldset>}
        </section>
        <section className={styles.summary} aria-labelledby="live-summary">
          <h2 id="live-summary">{t('checkout.summaryTitle')}</h2>
          <ul>
            {current.lines.map(item => <li key={`${item.source}:${item.id}`}>
              <div className={styles.itemInfo}>
                <span>{item.title}</span>
                <span className={styles.itemQuantity}>{t('checkout.quantity', { count: item.quantity })} · {format(item.unitMinor)}</span>
              </div>
              <strong>{format(item.totalMinor)}</strong>
            </li>)}
          </ul>
          <p className={styles.itemCount}><span>{t('checkout.subtotal')}</span><strong>{format(current.subtotalMinor)}</strong></p>
          {selected && <div role="status">
            <p className={styles.itemCount}><span>{t('nav.delivery')}</span><strong>{format(selected.priceMinor)}</strong></p>
            <p className={styles.subtotal}><span>{t('checkout.finalTotal')}</span><strong data-testid="quote-total">{format(selected.totalMinor)}</strong></p>
          </div>}
          <p className={styles.priceNote}>{!selected && t('checkout.totalAfterChoice')}{selected && !current.canPlaceOrder && t('checkout.paymentPending')}</p>
          {selected && current.canPlaceOrder && !customer && <p className={styles.priceNote}>
            <Link className={styles.returnLink} to="/login?next=/checkout">{t('checkout.signInToOrder')}</Link>
          </p>}
          {selected && current.canPlaceOrder && customer && <form onSubmit={placeOrder}>
            <fieldset className={styles.methods} disabled={orderStatus === 'pending'}>
              <legend>{t('checkout.paymentMethod')}</legend>
              <label><input type="radio" name="payment" value="card_on_delivery" required />{t('checkout.cardOnDelivery')}</label>
              <label><input type="radio" name="payment" value="cash_on_delivery" required />{t('checkout.cashOnDelivery')}</label>
            </fieldset>
            <label className={styles.nameField}>{t('checkout.recipient')}<input name="recipient" autoComplete="name" minLength={2} maxLength={80} required /></label>
            <label className={styles.nameField}>{t('checkout.phone')}<input name="phone" type="tel" autoComplete="tel" minLength={10} maxLength={30} required /></label>
            {selected.type === 'courier' && <label className={styles.nameField}>{t('checkout.address')}
              <input name="address" autoComplete="street-address" minLength={8} maxLength={240} required />
            </label>}
            {orderStatus && orderStatus !== 'pending' && <div role="alert" className={styles.priceNote}>
              <p>{t(`checkout.orderErrors.${['stock', 'price_changed', 'validation', 'unauthorized'].includes(orderStatus) ? orderStatus : 'unavailable'}`)}</p>
              {['stock', 'price_changed'].includes(orderStatus) && <button type="button" className={styles.confirm} onClick={() => {
                setDeliveryId('');
                setOrderStatus('');
                setRequest({ postalCode: request.postalCode });
              }}>{t('checkout.refreshQuote')}</button>}
            </div>}
            <button type="submit" className={styles.confirm} disabled={orderStatus === 'pending'}>{t(orderStatus === 'pending' ? 'checkout.placing' : 'checkout.placeOrder')}</button>
          </form>}
          <Link to="/cart" className={styles.returnLink}>{t('checkout.backToCart')}</Link>
        </section>
      </div>
    </div>;
  }

  return <div className={styles.page}>
    <h1 ref={headingRef} tabIndex={-1}>{t('checkout.title')}</h1>
    <section className={styles.notice} aria-labelledby="checkout-status-title">
      <h2 id="checkout-status-title">{t('checkout.unavailableTitle')}</h2>
      <p>{t('checkout.unavailableBody')}</p>
      <Link to="/cart" className={styles.returnLink}>{t('checkout.backToCart')}</Link>
    </section>
    <section className={styles.summary} aria-labelledby="checkout-summary-title">
      <h2 id="checkout-summary-title">{t('checkout.summaryTitle')}</h2>
      <ul>
        {preview.items.map((item) => <li key={`${item.source || 'demo'}-${item.id}-${item.hasDiscount}-${item.price}`}>
          <div className={styles.itemInfo}>
            <span>{item.title}</span>
            <span className={styles.itemQuantity}>{t('checkout.quantity', { count: item.quantity })}</span>
          </div>
          <strong>${(item.price * item.quantity).toFixed(2)}</strong>
        </li>)}
      </ul>
      <p className={styles.itemCount}><span>{t('checkout.itemCount')}</span><strong>{preview.itemCount}</strong></p>
      <p className={styles.subtotal}><span>{t('checkout.subtotal')}</span><strong>${preview.subtotal.toFixed(2)}</strong></p>
      <p className={styles.priceNote}>{t('checkout.priceNote')}</p>
    </section>
    <div className={styles.actions}>
      <Link to="/products" className={styles.catalogLink}>{t('common.continue')}</Link>
    </div>
  </div>;
}
