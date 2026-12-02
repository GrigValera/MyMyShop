import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { orderService } from '../../features/orders/api/orderService';
import { formatOrderMoney } from '../../features/orders/model/orderPresentation';
import { Button } from '../../shared/ui';
import styles from '../CheckoutPage/CheckoutPage.module.css';

export default function OrderPaymentPage() {
  const { orderId } = useParams();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const busy = useRef(false);
  const [result, setResult] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const orderPath = '/account/orders/' + encodeURIComponent(orderId);

  useEffect(() => {
    let active = true;
    orderService.getOrder(orderId, true).then(data => {
      if (active) setResult({ ...data, orderId });
    });
    return () => { active = false; };
  }, [orderId]);
  const current = result?.orderId === orderId ? result : null;
  const order = current?.data;

  async function pay(outcome) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(false);
    try {
      const updated = await orderService.testPayment(orderId, outcome);
      if (outcome === 'decline') setResult({ status: 'success', data: updated, orderId });
      else navigate(orderPath, { replace: true, state: { orderPlaced: outcome === 'success' } });
    } catch {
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
      <p className={styles.priceNote}>{t('orders.onlinePayment.testNote')}</p>
      <p className={styles.subtotal}><span>{t('checkout.finalTotal')}</span><strong>{formatOrderMoney(order.totals.totalMinor, order.currency, i18n.language)}</strong></p>
      {order.paymentSnapshot.status === 'sandbox_declined' && <p role="alert" className={styles.priceNote}>{t('orders.onlinePayment.declined')}</p>}
      {error && <p role="alert" className={styles.priceNote}>{t('orders.onlinePayment.unavailable')}</p>}
      <div className={styles.paymentActions}>
        <Button disabled={pending} onClick={() => pay('success')}>{t('orders.onlinePayment.pay')}</Button>
        <Button disabled={pending} variant="secondary" onClick={() => pay('decline')}>{t('orders.onlinePayment.testDecline')}</Button>
        <Button disabled={pending} variant="secondary" onClick={() => pay('cancel')}>{t('orders.onlinePayment.cancel')}</Button>
      </div>
    </>}
    {order && order.status !== 'awaiting_payment' && <p>{t(`orders.status.${order.status}`)}</p>}
    <Link to={order ? orderPath : '/account/orders'} className={styles.returnLink}>{t('orders.onlinePayment.back')}</Link>
  </section>;
}
