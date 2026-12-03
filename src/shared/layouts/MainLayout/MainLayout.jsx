import { matchPath, Outlet, useLocation } from 'react-router-dom';
import Header from '../../components/Header/Header';
import Footer from '../../components/Footer/Footer';
import ChatBot from '../../components/ChatBot/ChatBot';
import MobileNavigation from '../../components/MobileNavigation/MobileNavigation';
import styles from './MainLayout.module.css';

const MainLayout = () => {
  const { pathname } = useLocation();
  const checkoutFlow = Boolean(matchPath('/checkout', pathname) || matchPath('/account/orders/:orderId/payment', pathname));
  return (
    <div className={styles.layout}>
      <Header />
      <main className={styles.main}>
        <div className="container">
          <Outlet />
        </div>
      </main>
      <Footer />
      {!checkoutFlow && <ChatBot />}
      <MobileNavigation />
    </div>
  );
};

export default MainLayout;
