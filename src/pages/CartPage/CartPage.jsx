import { localizeCatalog } from '../../features/products/data/localizeCatalog';
import { formatStorePrice } from '../../shared/lib/formatStorePrice';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useSelector, useDispatch } from 'react-redux';
import { Link } from 'react-router-dom';
import { Card } from '../../shared/ui';
import { removeFromCart, updateQuantity } from '../../features/cart/store/cartSlice';
import QuantityControls from '../../features/cart/components/QuantityControls';
import RemoveButton from '../../features/cart/components/RemoveButton';
import ProductImage from '../../features/products/components/ProductImage';
import styles from './CartPage.module.css';

const CartPage = () => {
  const { t, i18n } = useTranslation();
  const dispatch = useDispatch();
  const cartItems = useSelector((state) => state.cart.items);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const totalPrice = cartItems.reduce((total, item) => total + item.price * item.quantity, 0);
  const itemCount = cartItems.reduce((count, item) => count + item.quantity, 0);

  const handleRemove = (item) => {
    dispatch(removeFromCart({ id: item.id, source: item.source, hasDiscount: item.hasDiscount, price: item.price }));
  };

  if (cartItems.length === 0) {
    return (
      <div className={styles.cartPage}>
        <h1>{t('cart.title')}</h1>
        <div className={styles.emptyCart}>
          <h2>{t('cart.emptyTitle')}</h2>
          <p>{t('cart.emptyHint')}</p>
          <Link to="/products" className={styles.continueLink}>{t('common.continue')}</Link>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.cartPage}>
      <h1>{t('cart.title')}</h1>
      <Link to="/products" className={styles.continueLink}>{t('common.continue')}</Link>
      <div className={styles.cartContent}>
        <div className={styles.cartItems}>
          {cartItems.map((item) => {
            return (
              <Card key={`${item.source || 'demo'}-${item.id}-${item.hasDiscount}-${item.price}`} className={styles.cartItem}>
                <Link
                  to={`/product/${item.id}${item.source === 'api' ? '?source=api' : ''}`}
                  state={item.hasDiscount ? {
                    fromSale: true,
                    discountPercent: item.discountPercent,
                    salePrice: item.price,
                    originalPrice: item.originalPrice,
                  } : undefined}
                  className={styles.productLink}
                  aria-label={t('cart.viewProduct', { title: localizeCatalog(item.title, i18n.resolvedLanguage) })}
                >
                  <ProductImage className={styles.cartItemImage} src={item.image} alt="" width={80} height={80} />
                  <div className={styles.cartItemDetails}>
                    <h3>{localizeCatalog(item.title, i18n.resolvedLanguage)}</h3>
                    <p className={styles.cartItemPrice}>{formatStorePrice(item.price, i18n.language)}</p>
                    {item.hasDiscount && (
                      <p className={styles.discountBadge}>-{Math.round(item.discountPercent)}%</p>
                    )}
                  </div>
                </Link>
                <div className={styles.cartItemTotal}>
                  <span>{t('cart.subtotal')}</span>
                  <strong>{formatStorePrice((item.price * item.quantity), i18n.language)}</strong>
                </div>
                <div className={styles.itemActions}>
                  <QuantityControls item={item} onChange={(payload) => dispatch(updateQuantity(payload))} />
                  <RemoveButton
                    item={item}
                    onClick={() => handleRemove(item)}
                  />
                </div>
              </Card>
            );
          })}
        </div>
        <div className={styles.cartSummary}>
          <h3>{t('cart.cartSummary')}</h3>
          <div className={styles.summaryRow}>
            <span>{t('cart.itemCount')}</span>
            <span>{itemCount}</span>
          </div>
          <div className={styles.summaryRow}>
            <span>{t('cart.subtotal')}</span>
            <span>{formatStorePrice(totalPrice, i18n.language)}</span>
          </div>
          <p className={styles.checkoutNote}>{t('cart.checkoutNote')}</p>
          <Link to="/checkout" className={styles.checkoutBtn}>
            {t('cart.checkout')}
          </Link>
        </div>
      </div>
    </div>
  );
};

export default CartPage;
