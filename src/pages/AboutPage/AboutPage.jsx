import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import styles from './AboutPage.module.css';

const AboutPage = () => {
  const { t } = useTranslation();

  return (
    <div className={styles.aboutPage}>
      <h1>{t('about.title')}</h1>
      <p className={styles.intro}>{t('about.intro')}</p>
      <div className={styles.content}>
        {[['catalog', '/products'], ['delivery', '/delivery'], ['support', '/contact']].map(([section, path]) => (
          <section key={section}>
            <h2>{t('about.' + section + 'Title')}</h2>
            <p>{t('about.' + section + 'Text')}</p>
            <Link to={path}>{t('about.' + section + 'Link')}</Link>
          </section>
        ))}
      </div>
    </div>
  );
};

export default AboutPage;
