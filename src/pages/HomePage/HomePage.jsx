import { localizeCatalog } from '../../features/products/data/localizeCatalog';
import { formatStorePrice } from '../../shared/lib/formatStorePrice';
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { fetchSaleItems } from '../../features/sale/saleSlice';
import { Card, Loader } from '../../shared/ui';
import CartProductControl from '../../features/cart/components/CartProductControl';
import ProductImage from '../../features/products/components/ProductImage';
import styles from './HomePage.module.css';

const normalizeRating = (rating) => {
  if (typeof rating === 'number') return rating;
  if (rating && typeof rating === 'object') return rating.rate || rating.average || 0;
  return 0;
};

const HomePage = () => {
  const { t, i18n } = useTranslation();
  const dispatch = useDispatch();
  const { items: saleItems, loading, error } = useSelector((state) => state.sale);

  useEffect(() => {
    if (saleItems.length === 0 && !loading) {
      dispatch(fetchSaleItems());
    }
  }, [dispatch, saleItems.length, loading]);

  return (
    <div className={styles.homePage}>
      <section className={styles.hero}>
        <h1 className={styles.heroTitle}>{t('home.heroTitle')}</h1>
        <p className={styles.heroSubtitle}>{t('home.heroSubtitle')}</p>
        <Link to="/products" className={styles.catalogCta}>{t('home.catalogCta')}</Link>
      </section>

      {(loading || error || saleItems.length > 0) && <section className={styles.saleSection}>
        <h2 className={styles.sectionTitle}>{t('home.saleTitle')}</h2>
        <p className={styles.selectionHint}>{t('home.selectionHint')}</p>
        {loading && saleItems.length === 0 && <Loader />}
        {error && <div className={styles.error}>{t('common.error')}: {error}</div>}
        {!error && <div className={styles.productsGrid}>
          {saleItems.map((product, index) => {
            const ratingValue = normalizeRating(product.rating);
            return (
              <Card className={styles.productCard} key={`sale-${product.id}`}>
                  <div className={styles.discountBadge}>-{Math.round(product.discountPercent)}%</div>
                <Link
                  to={`/product/${product.id}`}
                  state={{
                    fromSale: true,
                    salePrice: product.salePrice,
                    originalPrice: product.originalPrice,
                    discountPercent: product.discountPercent
                  }}
                  className={styles.productLink}
                >
                  <ProductImage
                    className={styles.productImage}
                    src={product.thumbnail || product.images?.[0]}
                    alt={localizeCatalog(product.title, i18n.resolvedLanguage)}
                    loading={index < 2 ? 'eager' : 'lazy'}
                  />
                  <div className={styles.productInfo}>
                    <h3 className={styles.productTitle}>
                      {localizeCatalog(product.title, i18n.resolvedLanguage)}
                    </h3>
                    <p className={styles.productCategory}>{product.category}</p>
                    <div className={styles.rating}>
                      {'★'.repeat(Math.floor(ratingValue))}
                      {'☆'.repeat(5 - Math.floor(ratingValue))}
                      <span className={styles.ratingValue}>({ratingValue.toFixed(1)})</span>
                    </div>
                    <div className={styles.priceContainer}>
                      <span className={styles.originalPrice}>{formatStorePrice(product.originalPrice, i18n.language)}</span>
                      <span className={styles.salePrice}>{formatStorePrice(product.salePrice, i18n.language)}</span>
                    </div>
                  </div>
                </Link>
                <div className={styles.productFooter}>
                  <CartProductControl
                    item={{
                      product: { id: product.id, source: 'demo', title: product.title,
                        image: product.thumbnail || product.images?.[0] || '', category: product.category, stock: product.stock },
                      price: product.salePrice,
                      originalPrice: product.originalPrice,
                      hasDiscount: true,
                      discountPercent: product.discountPercent,
                    }}
                    className={`${styles.addToCartBtn} add-to-cart-btn`}
                  />
                </div>
              </Card>
            );
          })}
        </div>}
      </section>}
    </div>
  );
};

export default HomePage;
