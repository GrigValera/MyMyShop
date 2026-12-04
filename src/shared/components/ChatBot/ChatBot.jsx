import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import SupportForm from '../SupportForm/SupportForm';
import styles from './ChatBot.module.css';

const complaint = /жалоб|претенз|complaint/i;

const topics = [
  { id: 'delivery', pattern: /достав|курьер|самовывоз|пункт выдачи|shipping|delivery|pickup/i, path: '/delivery' },
  { id: 'orders', pattern: /заказ|оплат|отмен|order|payment|cancel/i, path: '/account/orders' },
  { id: 'catalog', pattern: /товар|налич|скид|каталог|product|stock|discount|catalog/i, path: '/products' },
];

export default function ChatBot() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [answer, setAnswer] = useState(null);
  const [message, setMessage] = useState('');
  const [showContact, setShowContact] = useState(false);
  const [submittingQuestion, setSubmittingQuestion] = useState(false);

  function ask(event) {
    event.preventDefault();
    const question = new FormData(event.currentTarget).get('question').trim();
    if (!question) return;
    setMessage(question);
    setShowContact(false);
    setAnswer(complaint.test(question) ? null : topics.find(topic => topic.pattern.test(question)) ?? null);
    setSubmittingQuestion(true);
  }

  return <div className={styles.chatBot}>
    {!open ? <button type="button" className={styles.chatToggle} onClick={() => setOpen(true)} aria-label={t('chatBot.tooltip')}>
      <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" /><path d="M7 11h10" /></svg>
    </button> : <section className={styles.chatWindow} aria-labelledby="support-chat-title">
      <header className={styles.chatHeader}>
        <span id="support-chat-title">{t('support.title')}</span>
        <button type="button" onClick={() => setOpen(false)} aria-label={t('common.close')}>✕</button>
      </header>
      <div className={styles.chatMessages}>
        <form className={styles.askForm} onSubmit={ask}>
          <label>{t('support.question')}<input name="question" required maxLength={2000} /></label>
          <button type="submit">{t('support.find')}</button>
        </form>
        {submittingQuestion && (answer ? <div role="status">
          <p>{t('support.answers.' + answer.id)}</p>
          <Link className={styles.supportLink} to={answer.path} onClick={() => setOpen(false)}>{t('support.open')}</Link>
          <button type="button" className={styles.anotherQuestion} onClick={() => { setAnswer(null); setShowContact(true); }}>{t('support.write')}</button>
        </div> : <div role="status">
          <p>{t(complaint.test(message) ? 'support.complaint' : 'support.noAnswer')}</p>
          {!showContact && <button type="button" className={styles.anotherQuestion} onClick={() => setShowContact(true)}>{t('support.write')}</button>}
        </div>)}
        {showContact && <SupportForm key={message} initialMessage={message} />}
      </div>
    </section>}
  </div>;
}
