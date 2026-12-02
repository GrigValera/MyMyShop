import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { clearCart } from '../../features/cart/store/cartSlice';
import styles from './CheckoutPage.module.css';

const key = 'mymyshop.portfolio.v1';
const money = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'USD' });
const date = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeStyle: 'short' });

function read() {
  try {
    const data = JSON.parse(localStorage.getItem(key) || '{}');
    return { name: typeof data?.name === 'string' ? data.name : '', orders: Array.isArray(data?.orders) ? data.orders : [] };
  } catch { return { name: '', orders: [] }; }
}

function save(data) {
  localStorage.setItem(key, JSON.stringify(data));
}

function Lines({ items }) {
  return <ul>{items.map(({ title, quantity, price }, index) => <li key={index}>
    <span>{title} × {quantity}</span><strong>{money.format(price * quantity)}</strong>
  </li>)}</ul>;
}

export function PortfolioCheckout() {
  const items = useSelector(state => state.cart.items);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const subtotal = items.reduce((sum, item) => sum + Math.round(item.price * 100) * item.quantity, 0) / 100;

  function submit(event) {
    event.preventDefault();
    const { method, payment } = Object.fromEntries(new FormData(event.currentTarget));
    if (!items.length || !['pickup', 'delivery'].includes(method) || !['later', 'confirm'].includes(payment)) return;
    const workspace = read();
    const order = { id: crypto.randomUUID(), created: new Date().toISOString(), method, payment, subtotal,
      items: items.map(({ title, price, quantity }) => ({ title, price, quantity })) };
    try { save({ ...workspace, orders: [order, ...workspace.orders].slice(0, 40) }); }
    catch { setError('Браузер не сохранил заказ. Проверьте настройки хранения данных.'); return; }
    dispatch(clearCart());
    navigate('/account/orders?order=' + order.id, { replace: true });
  }

  return <div className={styles.page}>
    <h1>Оформление заказа</h1>
    {items.length ? <div className={styles.portfolioGrid}>
      <form onSubmit={submit} className={styles.summary}>
        <h2>Получение</h2>
        <fieldset className={styles.methods}>
          <legend>Выберите способ</legend>
          <label><input type="radio" name="method" value="pickup" defaultChecked /> Самовывоз</label>
          <label><input type="radio" name="method" value="delivery" /> Курьерская доставка</label>
        </fieldset>
        <fieldset className={styles.methods}>
          <legend>Оплата</legend>
          <label><input type="radio" name="payment" value="later" defaultChecked /> Сохранить без подтверждения</label>
          <label><input type="radio" name="payment" value="confirm" /> Подтвердить без списания</label>
        </fieldset>
        <p className={styles.priceNote}>Деньги не списываются. Заказ сохраняется в этом браузере и не передаётся в доставку.</p>
        {error && <p role="alert">{error}</p>}
        <button className={styles.confirm} type="submit">Оформить заказ</button>
      </form>
      <section className={styles.summary} aria-label="Состав заказа">
        <h2>Ваш заказ</h2><Lines items={items} />
        <p className={styles.subtotal}><span>Стоимость товаров</span><strong>{money.format(subtotal)}</strong></p>
      </section>
    </div> : <p className={styles.notice}>Корзина пуста. <Link to="/products">Перейти в каталог</Link></p>}
  </div>;
}

export function PortfolioAccount() {
  const [workspace, setWorkspace] = useState(read);
  const [status, setStatus] = useState('');
  const [query] = useSearchParams();
  const confirmed = workspace.orders.find(order => order.id === query.get('order'));
  function update(event) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name')).trim();
    if (!name) return;
    const updated = { ...read(), name };
    try { save(updated); } catch { setStatus('Браузер не сохранил профиль.'); return; }
    setWorkspace(updated);
    setStatus('Профиль сохранён.');
  }

  return <div className={styles.page}>
    <h1>{workspace.name ? 'Кабинет · ' + workspace.name : 'Личный кабинет'}</h1>
    {confirmed && <section className={styles.notice} aria-label="Подтверждение заказа">
      <h2>Заказ оформлен</h2>
      <p>Номер {confirmed.id.slice(0, 8).toUpperCase()}. {confirmed.payment === 'confirm' ? 'Сценарий оплаты подтверждён, деньги не списаны.' : 'Оплата не подтверждалась.'} Заказ сохранён ниже.</p>
    </section>}
    <div className={styles.portfolioGrid}>
      <form className={styles.summary} onSubmit={update}>
        <h2>Профиль</h2>
        <p className={styles.priceNote}>Имя и история заказов доступны в этом браузере.</p>
        <label className={styles.nameField}>Как к вам обращаться?<input name="name" defaultValue={workspace.name} maxLength={50} required /></label>
        <button className={styles.confirm} type="submit">Сохранить профиль</button>
        <p role="status">{status}</p>
      </form>
      <section className={styles.summary} aria-label="История заказов">
        <h2>История заказов</h2>
        {workspace.orders.length ? workspace.orders.map(order =>
          <details key={order.id} className={styles.order} open={confirmed?.id === order.id || undefined}>
            <summary><strong>№ {order.id.slice(0, 8).toUpperCase()}</strong> · {money.format(order.subtotal)}</summary>
            <p className={styles.priceNote}>{date.format(new Date(order.created))} · {order.method === 'pickup' ? 'Самовывоз' : 'Курьерская доставка'}</p>
            <Lines items={order.items} />
          </details>
        ) : <p className={styles.priceNote}>Здесь появятся ваши заказы.</p>}
        <Link className={styles.returnLink} to="/products">В каталог</Link>
      </section>
    </div>
  </div>;
}
