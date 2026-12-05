import { localizeCatalog } from '../../features/products/data/localizeCatalog';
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
  const stageHeading = useRef(null);
  const [stage, setStage] = useState('city');
  const [payment, setPayment] = useState('');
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
  const [pickupCity, setPickupCity] = useState('');
  const [addressId, setAddressId] = useState('');
  const [street, setStreet] = useState('');
  const [deliveryId, setDeliveryId] = useState('');
  const [deliveryType, setDeliveryType] = useState('');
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


  useEffect(() => { headingRef.current?.focus(); }, []);
  useEffect(() => { if (stage !== 'city') stageHeading.current?.focus(); }, [stage]);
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
    const courierOptions = current.delivery.filter(method => method.type === 'courier');
    const pickupCities = current.pickupCities ?? [];
    const cityFlow = cities.length > 0 || current.hasCityCourier;
    const activeStage = cityFlow ? stage : stage === 'city' ? 'delivery' : stage;
    const steps = ['delivery', 'destination', 'recipient', 'payment'];
    const stepNames = cityFlow ? ['city', ...steps] : steps;
    const stepIndex = stepNames.indexOf(activeStage);
    const city = cityDraft.trim();
    const pickupAtHome = pickupCities.find(value => value.toLocaleLowerCase() === city.toLocaleLowerCase());
    const destinationCity = deliveryType === 'pickup' && pickupCities.length ? pickupCity : city;
    const canOrder = current.canPlaceOrder && customer;
    const recipientName = recipient ?? contact?.name ?? user?.name ?? '';
    const recipientPhone = phone ?? contact?.phone ?? '';
    const formatDays = method => method.daysMin === method.daysMax
      ? t('checkout.deliveryDays', { count: method.daysMin })
      : t('checkout.deliveryRange', { from: method.daysMin, to: method.daysMax });

    const sameCity = destinationCity === request.city && result.request === request;
    function chooseDelivery(type) {
      if (deliveryType === type) return;
      setDeliveryType(type);
      setDeliveryId('');
      const destination = type === 'pickup' && pickupCities.length ? pickupCity || pickupAtHome || '' : city;
      if (type === 'pickup') setPickupCity(destination);
      setRequest({ city: destination });
    }
    const activeCourier = selected?.type === 'courier' ? selected : courierOptions.length === 1 ? courierOptions[0] : null;
    const selectedMethod = deliveryType === 'courier' ? activeCourier : selected;
    async function placeOrder(event) {
      event.preventDefault();
      if (!selectedMethod || !sameCity || pending.current) return;
      const input = Object.fromEntries(new FormData(event.currentTarget));
      const options = {
        payment: input.payment, recipient: recipientName, phone: recipientPhone,
        ...(selectedMethod.type === 'courier' ? { address: street } : {}),
        deliveryId: selectedMethod.id, expectedTotalMinor: selectedMethod.totalMinor,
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
      <ol className={styles.progress} aria-label={t('checkout.checkoutProgress')}>
        {stepNames.map((step, index) => <li key={step} aria-current={index === stepIndex ? 'step' : undefined} data-complete={index < stepIndex}>
          <span aria-hidden="true">{index + 1}</span>{t(step === 'destination' ? 'checkout.destinationStep' : 'checkout.steps.' + step)}
        </li>)}
      </ol>
      <div className={styles.liveGrid}>
        <section className={styles.summary} aria-labelledby="delivery-heading">
          <p className={styles.stepCount}>{t('checkout.stepCount', { step: stepIndex + 1, total: stepNames.length })}</p>
          <h2 id="delivery-heading" ref={stageHeading} tabIndex={-1}>{t(activeStage === 'destination'
            ? deliveryType === 'pickup' ? 'checkout.pickupPoint' : 'checkout.deliveryAddress'
            : 'checkout.steps.' + activeStage)}</h2>
          {activeStage === 'city' && <form onSubmit={event => {
            event.preventDefault();
            if (!city) return;
            if (deliveryType === '') setRequest({ city });
            setStage('delivery');
          }}>
            <label className={styles.nameField}>
              <input aria-labelledby="delivery-heading" name="delivery-city" autoComplete="off" maxLength={80} value={cityDraft} required onChange={event => {
                addressWasEdited.current = true;
                const city = event.target.value;
                setCityDraft(city);
                setDeliveryId('');
                setDeliveryType('');
                setPickupCity('');
                setOrderStatus('');
                const saved = addresses.find(address => address.city.toLocaleLowerCase() === city.trim().toLocaleLowerCase());
                setAddressId(saved?.id ?? '');
                setStreet(saved ? displayStreet(saved) : '');
              }} />
            </label>
            <button type="submit" className={styles.confirm} disabled={!city}>{t('checkout.nextStep')}</button>
          </form>}
          {activeStage === 'delivery' && <form onSubmit={event => {
            event.preventDefault();
            if (deliveryType) setStage('destination');
          }}>
            {city && <p className={styles.priceNote}>{city}</p>}
            {city && pickupCities.length > 0 && !pickupAtHome && <p className={styles.pickupNotice}>{t('checkout.pickupElsewhere', { city })}</p>}
            <fieldset className={styles.methods} aria-labelledby="delivery-heading">
              {(pickupCities.length > 0 || pickupPoints.length > 0) && <label className={styles.deliveryOption}>
                <input type="radio" name="delivery-type" checked={deliveryType === 'pickup'} onChange={() => chooseDelivery('pickup')} />
                <span><b>{t('checkout.pickupPoint')}</b></span>
              </label>}
              {(current.hasCityCourier || courierOptions.length > 0) && <label className={styles.deliveryOption}>
                <input type="radio" name="delivery-type" checked={deliveryType === 'courier'} onChange={() => chooseDelivery('courier')} />
                <span><b>{t('checkout.courierOptions')}</b></span>
              </label>}
            </fieldset>
            <button type="submit" className={styles.confirm} disabled={!deliveryType}>{t('checkout.nextStep')}</button>
          </form>}
          {activeStage === 'destination' && <form onSubmit={event => {
            event.preventDefault();
            if (selectedMethod && sameCity && canOrder) setStage('recipient');
          }}>
            {deliveryType === 'courier' && city && <p className={styles.priceNote}>{city}</p>}
            {deliveryType === 'pickup' && pickupCities.length > 0 && <label className={styles.nameField}>{t('checkout.pickupCity')}
              <select value={pickupCity} required onChange={event => {
                const city = event.target.value;
                setPickupCity(city);
                setDeliveryId('');
                setRequest({ city });
              }}>
                <option value="">{t('checkout.cityPlaceholder')}</option>
                {pickupCities.map(city => <option key={city} value={city}>{city}</option>)}
              </select>
            </label>}
            {destinationCity && !sameCity && <p className={styles.priceNote} role="status">{t('checkout.quoteLoading')}</p>}
            {deliveryType === 'pickup' && sameCity && pickupPoints.length > 0 && <div className={styles.pickupChoice}>
              <label className={styles.nameField}>
                {t('checkout.pickupAddress')}
                <select name="pickup-point" value={selected?.type === 'pickup' ? selected.id : ''} onChange={event => setDeliveryId(event.target.value)}>
                  <option value="">{t('checkout.selectPickupPoint')}</option>
                  {pickupPoints.map(point => <option key={point.id} value={point.id}>
                    {pickupCity && point.address.startsWith(pickupCity + ', ') ? point.address.slice(pickupCity.length + 2) : point.address}
                  </option>)}
                </select>
              </label>
              {selected?.type === 'pickup' && <p className={styles.priceNote}>{formatDays(selected)} · {format(selected.priceMinor)}</p>}
            </div>}
            {deliveryType === 'courier' && sameCity && courierOptions.length > 1 && <fieldset className={styles.methods}>
              <legend>{t('checkout.courierOptions')}</legend>
              {courierOptions.map(method => <label className={styles.deliveryOption} key={method.id}>
                <input type="radio" name="delivery" value={method.id} checked={deliveryId === method.id} onChange={() => setDeliveryId(method.id)} />
                <span><b>{method.label}</b><small>{formatDays(method)}</small></span>
                <strong>{format(method.priceMinor)}</strong>
              </label>)}
            </fieldset>}
            {deliveryType === 'courier' && sameCity && !courierOptions.length && <p className={styles.priceNote}>{t('checkout.courierUnavailable')}</p>}
            {deliveryType === 'courier' && sameCity && activeCourier && <>
              {addresses.filter(address => address.city === cityDraft).length > 1 && <label className={styles.nameField}>
                {t('checkout.savedAddress')}
                <select value={addressId} onChange={event => {
                  const saved = addresses.find(address => address.id === event.target.value);
                  setAddressId(saved?.id ?? '');
                  setStreet(saved ? displayStreet(saved) : '');
                }}>
                  <option value="">{t('checkout.enterAddress')}</option>
                  {addresses.filter(address => address.city === cityDraft).map(address =>
                    <option key={address.id} value={address.id}>{displayStreet(address)}</option>
                  )}
                </select>
              </label>}
              {canOrder && <label className={styles.nameField}>{t('checkout.address')}
                <input name="address" value={street} onChange={event => setStreet(event.target.value)} autoComplete="street-address" minLength={8} maxLength={240} required />
              </label>}
            </>}
            {canOrder && <button type="submit" className={styles.confirm} disabled={!selectedMethod || !sameCity}>{t('checkout.nextStep')}</button>}
          </form>}
          {activeStage === 'recipient' && <form onSubmit={event => {
            event.preventDefault();
            setStage('payment');
          }}>
            <label className={styles.nameField}>{t('checkout.recipient')}
              <input name="recipient" autoComplete="name" minLength={2} maxLength={80} required
                value={recipientName} onChange={event => setRecipient(event.target.value)} />
            </label>
            <label className={styles.nameField}>{t('checkout.phone')}
              <input name="phone" type="tel" autoComplete="tel" minLength={10} maxLength={30} required
                value={recipientPhone} onChange={event => setPhone(event.target.value)} />
            </label>
            <button type="submit" className={styles.confirm}>{t('checkout.nextStep')}</button>
          </form>}
          {activeStage === 'payment' && <form id="checkout-order" onSubmit={placeOrder}>
            <fieldset className={styles.methods} disabled={orderStatus === 'pending'}>
              <legend>{t('checkout.paymentMethod')}</legend>
              {current.canPayOnline && <label className={styles.deliveryOption}>
                <input type="radio" name="payment" value="online" checked={payment === 'online'} onChange={() => setPayment('online')} required />{t('checkout.onlineCard')}
              </label>}
              <label className={styles.deliveryOption}>
                <input type="radio" name="payment" value="card_on_delivery" checked={payment === 'card_on_delivery'} onChange={() => setPayment('card_on_delivery')} required />{t('checkout.cardOnDelivery')}
              </label>
              <label className={styles.deliveryOption}>
                <input type="radio" name="payment" value="cash_on_delivery" checked={payment === 'cash_on_delivery'} onChange={() => setPayment('cash_on_delivery')} required />{t('checkout.cashOnDelivery')}
              </label>
            </fieldset>
            {orderStatus && orderStatus !== 'pending' && <div role="alert" className={styles.priceNote}>
              <p>{t(`checkout.orderErrors.${['stock', 'price_changed', 'validation', 'unauthorized'].includes(orderStatus) ? orderStatus : 'unavailable'}`)}</p>
              {['stock', 'price_changed'].includes(orderStatus) && <button type="button" className={styles.confirm} onClick={() => {
                setDeliveryId('');
                setDeliveryType('');
                setOrderStatus('');
                setStage('delivery');
                setRequest({ city: request.city });
              }}>{t('checkout.refreshQuote')}</button>}
            </div>}
            <button type="submit" className={styles.confirm} disabled={orderStatus === 'pending' || !selectedMethod || !sameCity}>
              {t(orderStatus === 'pending' ? 'checkout.placing' : 'checkout.placeOrder')}
            </button>
          </form>}
          {stepIndex > 0 && <button type="button" className={styles.stepBack} disabled={orderStatus === 'pending'}
            onClick={() => setStage(stepNames[stepIndex - 1])}>{t('checkout.stepBack')}</button>}
        </section>
        <section className={`${styles.summary} ${styles.orderSummary}`} aria-labelledby="live-summary">
          <h2 id="live-summary">{t('checkout.summaryTitle')}</h2>
          <ul>
            {current.lines.map(item => <li key={item.lineKey}>
              <div className={styles.itemInfo}>
                <span>{localizeCatalog(item.title, i18n.resolvedLanguage)}</span>
                <span className={styles.itemQuantity}>{t('checkout.quantity', { count: item.quantity })} · {format(item.unitMinor)}</span>
              </div>
              <strong>{format(item.totalMinor)}</strong>
            </li>)}
          </ul>
          <p className={styles.itemCount}><span>{t('checkout.subtotal')}</span><strong>{format(current.subtotalMinor)}</strong></p>
          {sameCity && selectedMethod && <div role="status">
            <p className={styles.itemCount}><span>{t('nav.delivery')}</span><strong>{format(selectedMethod.priceMinor)}</strong></p>
            <p className={styles.subtotal}><span>{t('checkout.finalTotal')}</span><strong data-testid="quote-total">{format(selectedMethod.totalMinor)}</strong></p>
          </div>}
          <p className={styles.priceNote}>{(!selectedMethod || !sameCity) && t('checkout.totalAfterChoice')}{selectedMethod && !current.canPlaceOrder && t('checkout.paymentPending')}</p>
          {sameCity && selectedMethod && current.canPlaceOrder && !customer && <p className={styles.priceNote}>
            <Link className={styles.returnLink} to="/login?next=/checkout">{t('checkout.signInToOrder')}</Link>
          </p>}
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
            <span>{localizeCatalog(item.title, i18n.resolvedLanguage)}</span>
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
