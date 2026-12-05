import { localizeCatalog } from '../../features/products/data/localizeCatalog';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { orderService } from '../../features/orders/api/orderService';
import { countOrderItems, formatOrderDate, formatOrderMoney, orderItemImage, orderSnapshotLabel } from '../../features/orders/model/orderPresentation';
import ProductImage from '../../features/products/components/ProductImage';
import styles from './OrdersPage.module.css';

export default function OrdersPage() {
  const { t, i18n } = useTranslation();
  const customer = useSelector((state) => state.auth.mode === 'customer');
  const [result, setResult] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => { setResult({ status: 'loading' }); setAttempt((value) => value + 1); }, []);

  useEffect(() => {
    let active = true;
    orderService.listOrders(customer).then((value) => { if (active) setResult(value); });
    return () => { active = false; };
  }, [attempt, customer]);

  const followOrders = customer && result.data?.some(order => ['processing', 'ready_for_pickup', 'shipped'].includes(order.status));
  useEffect(() => {
    if (!followOrders) return;
    let active = true;
    const timer = setInterval(() => {
      orderService.listOrders(true).then(value => {
        if (active && value.status === 'success') setResult(value);
      });
    }, 5000);
    return () => { active = false; clearInterval(timer); };
  }, [followOrders]);

  return <div className={styles.page}>
    <header className={styles.pageHeader}>
      <h1>{t('account.orders')}</h1>
      {!customer && <p className={styles.demoLabel}>{t('orders.demoLabel')}</p>}
    </header>
    {result.status === 'loading' && <p role="status">{t('orders.loading')}</p>}
    {result.status === 'error' && <div className={styles.state} role="alert">
      <p>{t('orders.unavailable')}</p>
      <button type="button" onClick={retry}>{t('common.retry')}</button>
    </div>}
    {result.status === 'success' && result.data.length === 0 && <div className={styles.state}>
      <h2>{t('orders.empty')}</h2>
      <Link to="/products">{t('orders.browseCatalog')}</Link>
    </div>}
    {result.status === 'success' && result.data.length > 0 && <ol className={styles.orderList}>
      {result.data.map((order) => <li key={order.id}>
        <article className={styles.order} aria-labelledby={`order-${order.id}`}>
          <div className={styles.orderHeading}>
            <div>
              <p className={`${styles.status} ${styles[order.status]}`}>{t(`orders.status.${order.status}`)}</p>
              <h2 id={`order-${order.id}`}>{t('orders.orderNumber', { number: order.displayNumber })}</h2>
              <time dateTime={order.placedAt}>{formatOrderDate(order.placedAt, i18n.language)}</time>
            </div>
            <strong className={styles.orderTotal}>{formatOrderMoney(order.totals.totalMinor, order.currency, i18n.language)}</strong>
          </div>
          <div className={styles.orderBody}>
            <div className={styles.thumbnails} aria-hidden="true">
              {order.items.slice(0, 2).map((item) => <ProductImage key={item.lineKey || item.productId} src={orderItemImage(item)} alt="" width={72} height={72} />)}
            </div>
            <div className={styles.summary}>
              <p>{order.items.map((item) => localizeCatalog(item.titleSnapshot, i18n.resolvedLanguage)).join(' · ')}</p>
              <span>{t('orders.itemCount', { count: countOrderItems(order) })}</span>
            </div>
          </div>
          {order.deliverySnapshot?.type === 'pickup' && <p className={styles.pickupAddress}>
            <strong>{orderSnapshotLabel(order.deliverySnapshot.methodLabel, i18n.language)}</strong>
            <span>{order.deliverySnapshot.addressLines.join(', ')}</span>
          </p>}
          <div className={styles.orderActions}>
            {customer && order.status === 'awaiting_payment' && (
              <Link className={styles.payLink} to={`/account/orders/${order.id}/payment`}>{t('orders.onlinePayment.resume')}</Link>
            )}
            <Link className={styles.detailsLink} to={`/account/orders/${order.id}`}>
              {t('orders.viewDetails', { number: order.displayNumber })}
            </Link>
          </div>
        </article>
      </li>)}
    </ol>}
  </div>;
}
