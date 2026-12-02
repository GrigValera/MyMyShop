import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import styles from './ChatBot.module.css';

const ChatBot = () => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [showTooltip, setShowTooltip] = useState(false);

  const openChat = () => {
    setShowTooltip(false);
    setIsOpen(true);
  };

  const closeChat = () => {
    setShowTooltip(false);
    setIsOpen(false);
  };

  return (
    <div className={styles.chatBot}>
      {!isOpen ? (
        <div 
          className={styles.chatToggleWrapper}
          onMouseEnter={() => setShowTooltip(true)}
          onMouseLeave={() => setShowTooltip(false)}
        >
          <button className={styles.chatToggle} onClick={openChat} aria-label={t('chatBot.tooltip')}>
            💬
          </button>
          {showTooltip && <span className={styles.tooltip}>{t('chatBot.tooltip')}</span>}
        </div>
      ) : (
        <div className={styles.chatWindow}>
          <div className={styles.chatHeader}>
            <span>{t('chatBot.title')}</span>
            <button onClick={closeChat} aria-label={t('common.close')}>✕</button>
          </div>
          <div className={styles.chatMessages}>
            <p>{t('chatBot.contactIntro')}</p>
            <Link className={styles.supportLink} to="/contact" onClick={closeChat}>{t('chatBot.writeSupport')}</Link>
          </div>
        </div>
      )}
    </div>
  );
};

export default ChatBot;
