import { formatStorePrice } from '../../shared/lib/formatStorePrice';
import { apiPath } from '../../shared/lib/apiPath';
import { useEffect, useLayoutEffect, useState } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useGetProductByIdQuery } from '../../features/products/api/productsApi';
import { getDemoProductById } from '../../features/products/data/demoProducts';
import catalogReviews from '../../features/products/data/catalog-reviews.json';
import { hasCatalogTranslation, localizeCatalog } from '../../features/products/data/localizeCatalog';
import { catalogGallery } from '../../features/products/data/catalogMedia';
import ProductImage from '../../features/products/components/ProductImage';
import { Button, Loader } from '../../shared/ui';
import CartProductControl from '../../features/cart/components/CartProductControl';
import styles from './ProductDetailsPage.module.css';

const ImageCarousel = ({ images, title }) => {
  const { t } = useTranslation();
  const [currentIndex, setCurrentIndex] = useState(0);
  
  const displayImages = images.length ? images : [''];

  const nextSlide = () => {
    setCurrentIndex((prev) => (prev + 1) % displayImages.length);
  };

  const prevSlide = () => {
    setCurrentIndex((prev) => (prev - 1 + displayImages.length) % displayImages.length);
  };

  return (
    <div className={styles.carousel}>
      {displayImages.length > 1 && <button type="button" className={styles.carouselBtn} onClick={prevSlide} aria-label={t('product.previousImage')}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>
      </button>}
      <ProductImage
        key={displayImages[currentIndex]}
        className={styles.imageSlot}
        src={displayImages[currentIndex]}
        alt={`${title} - ${currentIndex + 1}`}
        width={400}
        height={400}
        loading="eager"
      />
      {displayImages.length > 1 && <button type="button" className={styles.carouselBtn} onClick={nextSlide} aria-label={t('product.nextImage')}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round"><path d="m9 6 6 6-6 6" /></svg>
      </button>}
      {displayImages.length > 1 && <div className={styles.carouselDots}>
        {displayImages.map((_, idx) => (
          <button
            type="button"
            key={idx}
            className={`${styles.dot} ${idx === currentIndex ? styles.active : ''}`}
            aria-label={t('product.showImage', { number: idx + 1 })}
            aria-current={idx === currentIndex ? 'true' : undefined}
            onClick={() => setCurrentIndex(idx)}
          />
        ))}
      </div>}
    </div>
  );
};

const Reviews = ({ reviews }) => {
  const { t, i18n } = useTranslation();
  
  if (!reviews || reviews.length === 0) {
    return (
      <div className={styles.reviews}>
        <h3>{t('product.reviews')} (0)</h3>
        <p className={styles.noReviews}>{t('product.noReviews')}</p>
      </div>
    );
  }

  const formatDate = (dateString) => {
    const date = new Date(dateString);
    return date.toLocaleDateString(i18n.language);
  };

  return (
    <div className={styles.reviews}>
      <h3>{t('product.reviews')} ({reviews.length})</h3>
      <div className={styles.reviewsList}>
        {reviews.map((review, index) => {
          return (
            <div key={index} className={styles.reviewItem}>
              <div className={styles.reviewHeader}>
                <span className={styles.reviewAuthor}>{review.reviewerName}</span>
                <span className={styles.reviewRating}>
                  {'★'.repeat(Math.floor(review.rating))}
                  {'☆'.repeat(5 - Math.floor(review.rating))}
                </span>
                <span className={styles.reviewDate}>{formatDate(review.date)}</span>
              </div>
              <p className={styles.reviewComment}>{review.comment}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const ProductDetailsPage = () => {
  const { t, i18n } = useTranslation();
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const isApiMode = new URLSearchParams(location.search).get('source') === 'api';

  const [productReviews, setProductReviews] = useState(null);
  const reviewSource = isApiMode ? 'api' : 'demo';
  useEffect(() => {
    const controller = new AbortController();
    fetch(apiPath(`/api/v1/product-reviews/${reviewSource}/${encodeURIComponent(id)}`), { signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(result => {
        if (!controller.signal.aborted && result) setProductReviews({ id, reviewSource, reviews: result.reviews.map(review => ({
          reviewerName: review.display_name, buyer: true, rating: review.rating, comment: review.comment, date: review.updated_at,
        })) });
      }).catch(() => {});
    return () => controller.abort();
  }, [id, reviewSource]);

  const { data: apiProduct, isLoading, error } = useGetProductByIdQuery(id, { skip: !isApiMode });
  const product = isApiMode ? apiProduct : getDemoProductById(id);
  const productId = product?.id;
  const [translated, setTranslated] = useState(null);
  const imported = isApiMode ? product?.reviews : catalogReviews[id];
  const language = i18n.resolvedLanguage;
  const activeTranslation = language === 'ru' && translated?.id === id && translated?.source === reviewSource ? translated : null;
  useEffect(() => {
    if (language !== 'ru' || !isApiMode || !product?.title) return;
    const inputs = [product.title, product.description, ...(imported ?? []).map(review => review.comment)];
    const missing = [...new Set(inputs.filter(text => text && !hasCatalogTranslation(text)))].slice(0, 12);
    if (!missing.length) return;
    const controller = new AbortController();
    fetch(apiPath('/api/v1/catalog-translation'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texts: missing }),
      signal: controller.signal,
    }).then(response => response.ok ? response.json() : null).then(result => {
      if (!controller.signal.aborted && result) {
        const texts = new Map(missing.map((text, index) => [text, result.translations[index]]));
        setTranslated({ id, source: reviewSource, texts });
      }
    }).catch(() => {});
    return () => controller.abort();
  }, [id, imported, isApiMode, language, product?.description, product?.title, reviewSource]);

  useLayoutEffect(() => {
    if (location.hash === '#reviews') document.getElementById('reviews')?.scrollIntoView({ block: 'start' });
    else window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [id, isApiMode, location.hash, productId]);

  const saleInfo = location.state || {};
  const hasDiscount = saleInfo.fromSale || false;
  const discountPercent = saleInfo.discountPercent || 0;
  const salePrice = saleInfo.salePrice || null;
  const originalPriceFromState = saleInfo.originalPrice || null;

  const displayPrice = hasDiscount && salePrice ? salePrice : product?.price;
  const displayOriginalPrice = hasDiscount && originalPriceFromState ? originalPriceFromState : product?.price;
  const showDiscount = hasDiscount && discountPercent > 0;

  if (isLoading) {
    return <Loader fullPage />;
  }

  if (error || !product) {
    return (
      <div className={styles.error}>
        <p>{t('common.error')}</p>
        <Button onClick={() => navigate('/products')}>{t('button.back')}</Button>
      </div>
    );
  }

  const productImages = isApiMode && product.images?.length ? product.images : catalogGallery(product);
  const localize = text => activeTranslation?.texts.get(text) ?? localizeCatalog(text, language);
  const title = localize(product.title);
  const description = localize(product.description);

  return (
    <div className={styles.productDetailsPage}>
      <button type="button" className={styles.backBtn} onClick={() => navigate(-1)}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m12 19-7-7 7-7" />
          <path d="M5 12h14" />
        </svg>
        <span>{t('button.back')}</span>
      </button>
      
      <div className={styles.productContent}>
        <div className={styles.productGallery}>
          <ImageCarousel images={productImages} title={title} />
        </div>
        
        <div className={styles.productInfo}>
          <h1>{title}</h1>
          <p className={styles.productCategory}>{t('categories.' + product.category, { defaultValue: product.category })}</p>
          <div className={styles.rating}>
            {'★'.repeat(Math.floor(product.rating || 0))}
            {'☆'.repeat(5 - Math.floor(product.rating || 0))}
            <span className={styles.ratingValue}>({product.rating || 0})</span>
          </div>
          <p className={styles.productDescription}>{description}</p>
          <div className={styles.priceContainer}>
            {showDiscount ? (
              <>
                <span className={styles.originalPrice}>{formatStorePrice(displayOriginalPrice, i18n.language)}</span>
                <span className={styles.salePrice}>{formatStorePrice(displayPrice, i18n.language)}</span>
                <span className={styles.discountBadge}>-{Math.round(discountPercent)}%</span>
              </>
            ) : (
              <span className={styles.productPrice}>{formatStorePrice(displayPrice, i18n.language)}</span>
            )}
          </div>
          <CartProductControl
            item={{
              product: { id: product.id, source: isApiMode ? 'api' : 'demo',
                title: product.title, image: product.thumbnail || productImages[0] || '',
                category: product.category, stock: product.stock },
              price: displayPrice,
              originalPrice: displayOriginalPrice,
              hasDiscount: showDiscount,
              discountPercent,
            }}
            size="lg"
            variant="detail"
            containerClassName={styles.addToCartAction}
            className={styles.addToCartBtn}
          />
        </div>
      </div>
      
      <div className={styles.productDetails}>
        <div className={styles.detailsSection}>
          <h3>{t('product.specifications')}</h3>
          <ul>
            <li><strong>Бренд:</strong> {product.brand || 'MyMy Shop'}</li>
            <li><strong>SKU:</strong> {product.sku || `SKU-${product.id}`}</li>
            {Number.isSafeInteger(product.stock) && <li><strong>{t('product.stock')}:</strong> {product.stock}</li>}
          </ul>
        </div>
        
        <section id="reviews" aria-label={t('product.reviews')}>
          <Reviews reviews={[
            ...(productReviews?.id === id && productReviews.reviewSource === reviewSource ? productReviews.reviews : []),
            ...(imported ?? []).map(review => ({ ...review, comment: localize(review.comment) })),
          ]} />
        </section>
      </div>
    </div>
  );
};

export default ProductDetailsPage;
