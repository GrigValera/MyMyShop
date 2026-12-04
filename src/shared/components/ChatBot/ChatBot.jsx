import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import SupportForm from '../SupportForm/SupportForm';
import styles from './ChatBot.module.css';

const complaint = /жалоб|претенз|не хватает|недоста[её]|не долож|complaint|missing item|wrong item/i;

const topics = [
  { id: 'delivery', pattern: /достав|курьер|самовывоз|пункт выдачи|shipping|delivery|pickup/i, path: '/delivery' },
  { id: 'orders', pattern: /заказ|оплат|отмен|order|payment|cancel/i, path: '/account/orders' },
  { id: 'catalog', pattern: /товар|налич|скид|каталог|product|stock|discount|catalog/i, path: '/products' },
];

export default function ChatBot() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState([]);
  const [contact, setContact] = useState(null);
  const log = useRef(null);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [open, turns, contact]);

  function ask(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const question = new FormData(form).get('question').trim();
    if (!question) return;
    const isComplaint = complaint.test(question);
    const answer = isComplaint ? null : topics.find(topic => topic.pattern.test(question));
    setTurns(previous => [...previous, { question, answer, isComplaint }]);
    setContact(null);
    form.reset();
  }

  return <div className={styles.chatBot}>
    {!open ? <button type="button" className={styles.chatToggle} onClick={() => setOpen(true)} aria-label={t('chatBot.tooltip')}>
      <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" /><path d="M7 11h10" /></svg>
    </button> : <section className={styles.chatWindow} aria-labelledby="support-chat-title">
      <header className={styles.chatHeader}>
        <span id="support-chat-title">{t('support.title')}</span>
        <button type="button" onClick={() => setOpen(false)} aria-label={t('common.close')}>✕</button>
      </header>
      <div className={styles.chatMessages} role="log" ref={log}>
        {turns.map(({ question, answer, isComplaint }, index) => <div className={styles.turn} key={index}>
          <p className={`${styles.message} ${styles.user}`}>{question}</p>
          <div className={`${styles.message} ${styles.bot}`}>
            <p>{answer ? t('support.answers.' + answer.id) : t(isComplaint ? 'support.complaint' : 'support.noAnswer')}</p>
            {answer ? <Link className={styles.supportLink} to={answer.path} onClick={() => setOpen(false)}>{t('support.open')}</Link> :
              <button type="button" className={styles.anotherQuestion} onClick={() => setContact({ index, question })}>{t('support.write')}</button>}
          </div>
        </div>)}
        {contact && <SupportForm key={contact.index} initialMessage={contact.question} />}
      </div>
      <form className={styles.chatInput} onSubmit={ask}>
        <input name="question" required maxLength={2000} aria-label={t('support.question')} placeholder={t('support.question')} />
        <button type="submit">{t('support.find')}</button>
      </form>
    </section>}
  </div>;
}
