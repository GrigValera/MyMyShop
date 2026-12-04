import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import SupportForm from '../../shared/components/SupportForm/SupportForm';
import styles from './ContactPage.module.css';

const supportEmail = 'mymyshop@hopmail.ru';

export default function ContactPage() {
  const { t } = useTranslation();
  const location = useLocation();

  return (
    <div className={styles.contactPage}>
      <h1>{t('contact.title')}</h1>
      <div className={styles.contactContent}>
        <section className={styles.panel} aria-labelledby="support-title">
          <h2 id="support-title">{t('contact.contactInfo')}</h2>
          <p>{t('contact.emailHelp')}</p>
          <a className={styles.email} href={`mailto:${supportEmail}`}>{supportEmail}</a>
        </section>
        <section className={styles.panel} aria-labelledby="seller-title">
          <h2 id="seller-title">{t('contact.seller')}</h2>
          <p>ООО «Маркет МУ»</p>
          <address>г. Москва, ул. Малая Мытарская, д. 12, стр. 2А, оф. 407</address>
        </section>
      </div>
      <section className={`${styles.panel} ${styles.messagePanel}`} aria-labelledby="message-title">
        <h2 id="message-title">{t('contact.questionTitle')}</h2>
        <SupportForm key={location.key} initialMessage={location.state?.supportQuestion ?? ''} />
      </section>
    </div>
  );
}
