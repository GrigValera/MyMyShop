import { formatStorePrice } from '../../shared/lib/formatStorePrice';
import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { customerTool } from '../../features/account/api/customerTools';
import { selectSessionUser } from '../../features/auth/store/authSlice';
import { checkoutService } from '../../features/checkout/api/checkoutService';
import { clearCart, linkPendingOrder, removeFromCart, resolvePendingOrder } from '../../features/cart/store/cartSlice';
import { orderService } from '../../features/orders/api/orderService';
import styles from './CheckoutPage.module.css';

const displayStreet = address => address.street.split(',').map(part => part.trim()).filter((part, index, entries) =>
      part && part.toLocaleLowerCase() !== address.city.toLocaleLowerCase() &&
      entries.findIndex(value => value.toLocaleLowerCase() === part.toLocaleLowerCase()) === index).join(', ');

export default function CheckoutPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const headingRef = useRef(null);
  const pending = useRef(false);
  const submission = useRef(null);
  const placed = useRef(false);
  const addressWasEdited = useRef(false);
  const cartItems = useSelector((state) => state.cart.items);
  const pendingOrder = useSelector((state) => state.cart.pendingOrder);
  const customer = useSelector((state) => state.auth.mode === 'customer');
  const user = useSelector(selectSessionUser);
  const preview = checkoutService.preview(cartItems);
  const [request, setRequest] = useState({ city: '' });
  const [result, setResult] = useState(null);
  const cities = result?.quote?.cities ?? [];
  const [addresses, setAddresses] = useState([]);
  const [contact, setContact] = useState(null);
  const [recipient, setRecipient] = useState();
  const [phone, setPhone] = useState();
  const [cityDraft, setCityDraft] = useState('');
  const [addressId, setAddressId] = useState('');
  const [street, setStreet] = useState('');
  const [deliveryId, setDeliveryId] = useState('');
  const [orderStatus, setOrderStatus] = useState('');
  const [pendingCheck, setPendingCheck] = useState(null);
  const pendingCheckId = pendingCheck?.id === pendingOrder?.id ? pendingCheck?.status : null;
  const current = result?.items === cartItems ? result.quote : null;

  useEffect(() => {
    if (!customer) return;
    const controller = new AbortController();
    customerTool('checkout', 'GET', undefined, controller.signal).then(result => {
      if (!controller.signal.aborted) {
        setAddresses(result.addresses);
        setContact(result.contact);
        if (!addressWasEdited.current && result.addresses.length === 1) {
          const [address] = result.addresses;
          setAddressId(address.id);
          setStreet(displayStreet(address));
          setCityDraft(address.city);
          setRequest({ city: address.city });
        }
      }
    }).catch(() => {});
    return () => controller.abort();
  }, [customer]);

  useEffect(() => {
    if (!cartItems.length) return;
    const controller = new AbortController();
    checkoutService.quote(cartItems, request.city, controller.signal).then(quote => {
      if (!controller.signal.aborted) setResult({ items: cartItems, request, quote });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ items: cartItems, request, quote: { status: 'unavailable' } });
    });
    return () => controller.abort();
  }, [cartItems, request]);

  useEffect(() => {
    const city = cityDraft.trim();
    if (city === request.city) return;
    const timeout = setTimeout(() => setRequest({ city }), 350);
    return () => clearTimeout(timeout);
  }, [cityDraft, request.city]);

  useEffect(() => { headingRef.current?.focus(); }, []);
  useEffect(() => {
    if (!customer || !pendingOrder) return;
    let active = true;
    orderService.getOrder(pendingOrder.id, true).then(result => {
      if (!active) return;
      if (result.status === 'success' && result.data.status === 'awaiting_payment') {
        setPendingCheck({ id: pendingOrder.id, status: 'awaiting_payment' });
      } else if (result.status === 'success' || result.status === 'not-found') {
        dispatch(resolvePendingOrder({ id: pendingOrder.id, paid: result.data?.paymentSnapshot?.status === 'sandbox_paid' }));
      } else {
        setPendingCheck({ id: pendingOrder.id, status: 'error' });
      }
    });
    return () => { active = false; };
  }, [customer, dispatch, pendingOrder]);
  useEffect(() => () => {
    if (placed.current) dispatch(clearCart());
  }, [dispatch]);

  if (preview.items.length === 0) return <Navigate to="/cart" replace />;

  if (customer && pendingOrder) return <div className={styles.page}>
    <h1 ref={headingRef} tabIndex={-1}>{t('checkout.liveTitle')}</h1>
    {pendingCheckId === 'awaiting_payment' ? <section className={styles.notice}>
      <h2>{t('orders.status.awaiting_payment')}</h2>
      <p>{t('checkout.pendingOrder')}</p>
      <Link className={styles.returnLink} to={`/account/orders/${pendingOrder.id}/payment`}>{t('orders.onlinePayment.resume')}</Link>
    </section> : pendingCheckId === 'error' ? <section className={styles.notice}>
      <p role="alert">{t('orders.unavailable')}</p>
      <Link className={styles.returnLink} to="/account/orders">{t('account.orders')}</Link>
    </section> : <p role="status">{t('orders.loading')}</p>}
    <Link className={styles.returnLink} to="/cart">{t('checkout.backToCart')}</Link>
  </div>;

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
    const pickupPoints = current.delivery.filter(method => method.type === 'pickup');
    const multiplePickupPoints = pickupPoints.length > 1;
    const deliveryOptions = multiplePickupPoints ? current.delivery.filter(method => method.type !== 'pickup') : current.delivery;
    const deliveryAvailable = current.delivery.length > 0;
    const sameCity = cityDraft.trim() === request.city && result.request === request;
    async function placeOrder(event) {
      event.preventDefault();
      if (!selected || pending.current) return;
      const input = Object.fromEntries(new FormData(event.currentTarget));
      const options = {
        ...input, deliveryId, expectedTotalMinor: selected.totalMinor,
        ...(request.city ? { city: request.city } : {}),
      };
      const key = JSON.stringify({ items: cartItems, options });
      if (submission.current?.key !== key) submission.current = { key, id: crypto.randomUUID() };
      pending.current = true;
      setOrderStatus('pending');
      try {
        const response = await checkoutService.place(cartItems, { ...options, requestKey: submission.current.id });
        if (response.order) {
          if (response.order.status === 'awaiting_payment') dispatch(linkPendingOrder({ id: response.order.id, items: cartItems }));
          else placed.current = true;
          const orderPath = '/account/orders/' + response.order.id;
          navigate(response.order.status === 'awaiting_payment' ? orderPath + '/payment' : orderPath,
            { replace: true, state: { orderPlaced: response.order.status !== 'awaiting_payment' } });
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
          {addresses.length > 0 && <label className={styles.nameField}>
            {t('checkout.savedAddress')}
            <select value={addressId} onChange={event => {
              addressWasEdited.current = true;
              const id = event.target.value;
              setAddressId(id);
              const address = addresses.find(item => item.id === id);
              if (address) {
                setStreet(displayStreet(address));
                setCityDraft(address.city);
                setDeliveryId('');
              } else setStreet('');
            }}>
              <option value="">{t('checkout.enterAddress')}</option>
              {addresses.map(address => <option key={address.id} value={address.id}>{[address.city, displayStreet(address)].filter(Boolean).join(', ')}</option>)}
            </select>
          </label>}
          {cities.length > 0 && <label className={styles.nameField}>
            {t('checkout.city')}
            <input value={cityDraft} autoComplete="address-level2" maxLength={80} list="checkout-cities"
              placeholder={t('checkout.cityPlaceholder')} onChange={event => {
                addressWasEdited.current = true;
                setCityDraft(event.target.value);
                setAddressId('');
                setStreet('');
                setDeliveryId('');
              }} />
            <datalist id="checkout-cities">
              {cities.map(city => <option key={city} value={city} />)}
            </datalist>
          </label>}
          {request.city && sameCity && !deliveryAvailable && <p role="status" className={styles.priceNote}>
            {t('checkout.cityUnavailable', { city: request.city })}
          </p>}
          {deliveryAvailable && sameCity && <fieldset className={styles.methods}>
            <legend>{t('checkout.chooseReceiving')}</legend>
            {multiplePickupPoints && <label className={styles.nameField}>
              {t('checkout.pickupPoint')}
              <select value={selected?.type === 'pickup' ? selected.id : ''} onChange={event => setDeliveryId(event.target.value)}>
                <option value="">{t('checkout.selectPickupPoint')}</option>
                {pickupPoints.map(point => <option key={point.id} value={point.id}>{point.address}</option>)}
              </select>
              {selected?.type === 'pickup' && <small>
                {t('checkout.deliveryDays', { count: selected.daysMin })} · {format(selected.priceMinor)}
              </small>}
            </label>}
            {deliveryOptions.map(method => <label className={styles.deliveryOption} key={method.id}>
              <input type="radio" name="delivery" value={method.id} checked={deliveryId === method.id} onChange={() => setDeliveryId(method.id)} />
              <span>
                <b>{method.label}</b>
                <small>{method.type === 'pickup' ? method.address : request.city}</small>
                <small>{method.daysMin === method.daysMax
                  ? t('checkout.deliveryDays', { count: method.daysMin })
                  : t('checkout.deliveryRange', { from: method.daysMin, to: method.daysMax })}</small>
              </span>
              <strong>{format(method.priceMinor)}</strong>
            </label>)}
          </fieldset>}
          {selected && current.canPlaceOrder && customer && <form id="checkout-order" className={styles.receivingDetails} onSubmit={placeOrder}>
            <h2>{t('checkout.contactTitle')}</h2>
            <label className={styles.nameField}>{t('checkout.recipient')}<input name="recipient" autoComplete="name" minLength={2} maxLength={80} required
              value={recipient ?? contact?.name ?? user?.name ?? ''} onChange={event => setRecipient(event.target.value)} /></label>
            <label className={styles.nameField}>{t('checkout.phone')}<input name="phone" type="tel" autoComplete="tel" minLength={10} maxLength={30} required
              value={phone ?? contact?.phone ?? ''} onChange={event => setPhone(event.target.value)} /></label>
            {selected.type === 'courier' && <>
              <label className={styles.nameField}>{t('checkout.address')}
                <input name="address" value={street} onChange={event => setStreet(event.target.value)} autoComplete="street-address" minLength={8} maxLength={240} required />
              </label>
            </>}
            <fieldset className={styles.methods} disabled={orderStatus === 'pending'}>
              <legend>{t('checkout.paymentMethod')}</legend>
              {current.canPayOnline && <label className={styles.deliveryOption}>
                <input type="radio" name="payment" value="online" required />{t('checkout.onlineCard')}
              </label>}
              <label className={styles.deliveryOption}>
                <input type="radio" name="payment" value="card_on_delivery" required />{t('checkout.cardOnDelivery')}
              </label>
              <label className={styles.deliveryOption}>
                <input type="radio" name="payment" value="cash_on_delivery" required />{t('checkout.cashOnDelivery')}
              </label>
            </fieldset>
            {orderStatus && orderStatus !== 'pending' && <div role="alert" className={styles.priceNote}>
              <p>{t(`checkout.orderErrors.${['stock', 'price_changed', 'validation', 'unauthorized'].includes(orderStatus) ? orderStatus : 'unavailable'}`)}</p>
              {['stock', 'price_changed'].includes(orderStatus) && <button type="button" className={styles.confirm} onClick={() => {
                setDeliveryId('');
                setOrderStatus('');
                setRequest({ city: request.city });
              }}>{t('checkout.refreshQuote')}</button>}
            </div>}

          </form>}
        </section>
        <section className={`${styles.summary} ${styles.orderSummary}`} aria-labelledby="live-summary">
          <h2 id="live-summary">{t('checkout.summaryTitle')}</h2>
          <ul>
            {current.lines.map(item => <li key={item.lineKey}>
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
          {selected && current.canPlaceOrder && customer && <>
            <button type="submit" form="checkout-order" className={styles.confirm} disabled={orderStatus === 'pending'}>
              {t(orderStatus === 'pending' ? 'checkout.placing' : 'checkout.placeOrder')}
            </button>
          </>}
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
          <strong>{formatStorePrice((item.price * item.quantity), i18n.language)}</strong>
        </li>)}
      </ul>
      <p className={styles.itemCount}><span>{t('checkout.itemCount')}</span><strong>{preview.itemCount}</strong></p>
      <p className={styles.subtotal}><span>{t('checkout.subtotal')}</span><strong>{formatStorePrice(preview.subtotal, i18n.language)}</strong></p>
      <p className={styles.priceNote}>{t('checkout.priceNote')}</p>
    </section>
    <div className={styles.actions}>
      <Link to="/products" className={styles.catalogLink}>{t('common.continue')}</Link>
    </div>
  </div>;
}
