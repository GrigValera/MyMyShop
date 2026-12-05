import { localizeCatalog } from '../../features/products/data/localizeCatalog';
import { apiPath } from '../../shared/lib/apiPath';
import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Button } from '../../shared/ui';
import { formatOrderMoney } from '../../features/orders/model/orderPresentation';
import styles from './OrdersPage.module.css';

export default function OperatorOrdersPage() {
  const allowed = useSelector(state => state.auth.canManageOrders);
  const { t, i18n } = useTranslation();
  const [orders, setOrders] = useState(null);
  const [pending, setPending] = useState('');
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    fetch(apiPath('/api/v1/operator/orders'), { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error('Orders unavailable');
      const data = await response.json();
      if (!controller.signal.aborted) setOrders(data.orders);
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [allowed]);
  async function update(id, action) {
    setPending(id);
    setError(false);
    try {
      const response = await fetch(apiPath('/api/v1/operator/orders/' + encodeURIComponent(id)), {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }),
      });
      if (!response.ok) throw new Error('Order could not be updated');
      const updated = await response.json();
      setOrders(rows => rows.map(row => row.id === id ? updated : row));
    } catch {
      setError(true);
    } finally {
      setPending('');
    }
  }
  return <section className={styles.page} aria-labelledby="operator-orders">
    <header className={styles.pageHeader}><h1 id="operator-orders">{t('account.manageOrders')}</h1></header>
    {(!allowed || error) && <p role="alert">{t('orders.unavailable')}</p>}
    {allowed && !orders && !error && <p role="status">{t('orders.loading')}</p>}
    {orders?.length === 0 && <p>{t('orders.empty')}</p>}
    {orders && <ul className={styles.orderList}>
      {orders.map(order => <li key={order.id} className={styles.order}>
        <div className={styles.orderHeading}>
          <div>
            <p className={styles.status}>{t(`orders.status.${order.status}`)}</p>
            <h2>{t('orders.orderNumber', { number: order.displayNumber })}</h2>
          </div>
          <strong>{formatOrderMoney(order.totals.totalMinor, order.currency, i18n.language)}</strong>
        </div>
        <p>{order.items.map(item => `${localizeCatalog(item.titleSnapshot, i18n.resolvedLanguage)} × ${item.quantity}`).join(' · ')}</p>
        <p>{order.deliverySnapshot.recipientLabel} · {order.deliverySnapshot.phone}</p>
        <p>{order.deliverySnapshot.methodLabel} · {order.deliverySnapshot.addressLines.join(', ')}</p>
        {order.status !== 'delivered' && <Button disabled={Boolean(pending)} onClick={() => update(order.id, order.status === 'processing' ? 'ready' : 'deliver')}>
          {t(order.status === 'processing'
            ? order.deliverySnapshot.type === 'pickup' ? 'orders.operator.ready' : 'orders.operator.ship'
            : 'orders.operator.deliver')}
        </Button>}
      </li>)}
    </ul>}
  </section>;
}
