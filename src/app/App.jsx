import { Component, lazy, Suspense, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { useTranslation } from 'react-i18next';
import MainLayout from '../shared/layouts/MainLayout/MainLayout';
import HomePage from '../pages/HomePage/HomePage';
import LoginPage from '../pages/LoginPage/LoginPage';
import RegisterPage from '../pages/RegisterPage/RegisterPage';
import ForgotPasswordPage from '../pages/ForgotPasswordPage/ForgotPasswordPage';
import { restoreAuth } from '../features/auth/store/authSlice';
import AccountPage from '../pages/AccountPage/AccountPage';
import AccountLayout from '../pages/AccountPage/AccountLayout';
import ProfileEditor from '../pages/AccountPage/ProfileEditor';
import AccountPlaceholder from '../pages/AccountPage/AccountPlaceholder';
import OrdersPage from '../pages/AccountPage/OrdersPage';
import OrderDetailsPage from '../pages/AccountPage/OrderDetailsPage';
import OrderPaymentPage from '../pages/AccountPage/OrderPaymentPage';
import OperatorOrdersPage from '../pages/AccountPage/OperatorOrdersPage';
import RequireSession from '../features/auth/components/RequireSession';
import NotFoundPage from '../pages/NotFoundPage/NotFoundPage';
import { Loader } from '../shared/ui';
import styles from './App.module.css';

// Страницы с отложенной загрузкой
const ProductsPage = lazy(() => import('../pages/ProductsPage/ProductsPage'));
const ProductDetailsPage = lazy(() => import('../pages/ProductDetailsPage/ProductDetailsPage'));
const CartPage = lazy(() => import('../pages/CartPage/CartPage'));
const CheckoutPage = lazy(() => import('../pages/CheckoutPage/CheckoutPage'));
const PortfolioCheckout = lazy(() => import('../pages/CheckoutPage/PortfolioStore').then(module => ({ default: module.PortfolioCheckout })));
const PortfolioAccount = lazy(() => import('../pages/CheckoutPage/PortfolioStore').then(module => ({ default: module.PortfolioAccount })));
const portfolio = import.meta.env.VITE_PORTFOLIO === '1';
const AboutPage = lazy(() => import('../pages/AboutPage/AboutPage'));
const DeliveryPage = lazy(() => import('../pages/DeliveryPage/DeliveryPage'));
const ContactPage = lazy(() => import('../pages/ContactPage/ContactPage'));

class PageErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    console.error('Page render failed:', error, info.componentStack);
  }

  render() {
    if (this.state.failed) {
      return (
        <section className={styles.loadError} role="alert">
          <h1>{this.props.title}</h1>
          <p>{this.props.description}</p>
          <button type="button" onClick={() => window.location.reload()}>{this.props.reload}</button>
        </section>
      );
    }
    return this.props.children;
  }
}

const LazyPage = ({ children }) => {
  const { t } = useTranslation();
  const location = useLocation();

  return (
    <PageErrorBoundary
      key={location.pathname}
      title={t('pageError.title')}
      description={t('pageError.description')}
      reload={t('pageError.reload')}
    >
      <Suspense fallback={<Loader fullPage />}>{children}</Suspense>
    </PageErrorBoundary>
  );
};

function App() {
  const dispatch = useDispatch();

  useEffect(() => {
    if (portfolio) return undefined;
    dispatch(restoreAuth());
    const restoreInvalidSession = () => dispatch(restoreAuth());
    window.addEventListener('mymyshop:session-invalid', restoreInvalidSession);
    return () => window.removeEventListener('mymyshop:session-invalid', restoreInvalidSession);
  }, [dispatch]);

  return (
    <Routes>
      <Route path="/" element={<MainLayout />}>
        <Route path="login" element={portfolio ? <Navigate to="/account" replace /> : <LoginPage />} />
        <Route path="register" element={portfolio ? <Navigate to="/account" replace /> : <RegisterPage />} />
        <Route path="forgot-password" element={portfolio ? <Navigate to="/account" replace /> : <ForgotPasswordPage />} />
        <Route index element={<HomePage />} />
        <Route 
          path="products" 
          element={
            <LazyPage>
              <ProductsPage />
            </LazyPage>
          } 
        />
        <Route 
          path="product/:id" 
          element={
            <LazyPage>
              <ProductDetailsPage />
            </LazyPage>
          } 
        />
        <Route 
          path="cart" 
          element={
            <LazyPage>
              <CartPage />
            </LazyPage>
          } 
        />
        <Route path="checkout" element={<LazyPage>{portfolio ? <PortfolioCheckout /> : <CheckoutPage />}</LazyPage>} />
        <Route 
          path="about" 
          element={
            <LazyPage>
              <AboutPage />
            </LazyPage>
          } 
        />
        <Route 
          path="delivery" 
          element={
            <LazyPage>
              <DeliveryPage />
            </LazyPage>
          } 
        />
        <Route 
          path="contact" 
          element={
            <LazyPage>
              <ContactPage />
            </LazyPage>
          } 
        />
        {portfolio ? <Route path="account/*" element={<LazyPage><PortfolioAccount /></LazyPage>} /> : <Route element={<RequireSession />}>
          <Route path="account" element={<AccountLayout />}>
            <Route index element={<AccountPage />} />
            <Route path="profile" element={<ProfileEditor />} />
            <Route path="orders" element={<OrdersPage />} />
            <Route path="orders/:orderId" element={<OrderDetailsPage />} />
            <Route path="orders/:orderId/payment" element={<OrderPaymentPage />} />
            <Route path="manage-orders" element={<OperatorOrdersPage />} />
            <Route path="addresses" element={<AccountPlaceholder section="addresses" />} />
            <Route path="reviews" element={<AccountPlaceholder section="reviews" />} />
            <Route path="settings" element={<AccountPlaceholder section="settings" />} />
          </Route>
        </Route>}
        <Route path="profile" element={<Navigate to="/account" replace />} />
        <Route path="admin" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export default App;
