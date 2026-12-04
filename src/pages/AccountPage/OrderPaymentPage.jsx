import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useDispatch } from 'react-redux';
import { resolvePendingOrder } from '../../features/cart/store/cartSlice';
import { orderService } from '../../features/orders/api/orderService';
import { formatOrderMoney } from '../../features/orders/model/orderPresentation';
import { Button } from '../../shared/ui';
import styles from '../CheckoutPage/CheckoutPage.module.css';

export default function OrderPaymentPage() {
  const { orderId } = useParams();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const busy = useRef(false);
  const [result, setResult] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const orderPath = '/account/orders/' + encodeURIComponent(orderId);

  useEffect(() => {
    let active = true;
    orderService.getOrder(orderId, true).then(result => {
      if (!active) return;
      setResult({ ...result, orderId });
      if (result.status === 'success' && result.data.status !== 'awaiting_payment') {
        dispatch(resolvePendingOrder({ id: orderId, paid: result.data.paymentSnapshot.status === 'sandbox_paid' }));
      }
    });
    return () => { active = false; };
  }, [dispatch, orderId]);
  const current = result?.orderId === orderId ? result : null;
  const order = current?.data;
  const expiresAt = order?.paymentSnapshot?.expiresAt;

  async function pay(outcome) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(false);
    try {
      const updated = await orderService.updatePayment(orderId, outcome);
      if (updated.status === 'awaiting_payment') setResult({ status: 'success', data: updated, orderId });
      else {
        dispatch(resolvePendingOrder({ id: orderId, paid: updated.paymentSnapshot.status === 'sandbox_paid' }));
        navigate(orderPath, { replace: true, state: { orderPlaced: updated.status === 'processing', confirmationEmail: updated.confirmationEmail } });
      }
    } catch {
      const fresh = await orderService.getOrder(orderId, true);
      if (fresh.status === 'success') {
        setResult({ ...fresh, orderId });
        if (fresh.data.status !== 'awaiting_payment') {
          dispatch(resolvePendingOrder({ id: orderId, paid: fresh.data.paymentSnapshot.status === 'sandbox_paid' }));
        }
      }
      setError(true);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return <section className={styles.summary} aria-labelledby="payment-title">
    <h1 id="payment-title">{t('orders.onlinePayment.title')}</h1>
    {!current && <p role="status">{t('orders.loading')}</p>}
    {current && !order && <p role="alert">{t('orders.unavailable')}</p>}
    {order?.status === 'awaiting_payment' && <>
      <p className={styles.itemCount}><span>{t('support.orderNumber')}</span><strong>№ {order.displayNumber}</strong></p>
      <p className={styles.itemCount}><span>{t('checkout.paymentMethod')}</span><strong>{t('checkout.onlineCard')}</strong></p>
      <p className={styles.subtotal}><span>{t('checkout.finalTotal')}</span><strong>{formatOrderMoney(order.totals.totalMinor, order.currency, i18n.language)}</strong></p>
      <p className={styles.priceNote}>{t(order.confirmationByEmail ? 'orders.onlinePayment.confirmationByEmail' : 'orders.onlinePayment.confirmationInOrder')}</p>
      {expiresAt && <p className={styles.priceNote}>{t('orders.onlinePayment.payBefore', {
        time: new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit' }).format(new Date(expiresAt)),
      })}</p>}
      {order.paymentSnapshot.status === 'sandbox_declined' && <p role="alert" className={styles.priceNote}>{t('orders.onlinePayment.declined')}</p>}
      {error && <p role="alert" className={styles.priceNote}>{t('orders.onlinePayment.unavailable')}</p>}
      <div className={styles.paymentActions}>
        <Button disabled={pending} onClick={() => pay('success')}>{t('orders.onlinePayment.pay', { amount: formatOrderMoney(order.totals.totalMinor, order.currency, i18n.language) })}</Button>
        <Button disabled={pending} variant="secondary" onClick={() => pay('cancel')}>{t('orders.onlinePayment.cancel')}</Button>
      </div>
    </>}
    {order && order.status !== 'awaiting_payment' && <p>{t(`orders.paymentStatus.${order.paymentSnapshot.status}`, { defaultValue: t(`orders.status.${order.status}`) })}</p>}
    <Link to={order ? orderPath : '/account/orders'} className={styles.returnLink}>{t('orders.onlinePayment.back')}</Link>
  </section>;
}
