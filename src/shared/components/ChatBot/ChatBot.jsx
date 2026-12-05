import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import styles from './ChatBot.module.css';

const complaint = /жалоб|претенз|не хватает|недоста[её]|не долож|complaint|missing item|wrong item/i;

const topics = [
  { id: 'lateOrder', issue: true, pattern: /не (приш[её]л|поступил|доставил)|not arrived|did not arrive/i, path: '/account/orders' },
  { id: 'defectiveItem', issue: true, pattern: /не\s*качествен|брак|поврежд|defective|damaged/i },
  { id: 'delivery', pattern: /достав|курьер|самовывоз|пункт выдачи|shipping|delivery|pickup/i, path: '/delivery' },
  { id: 'orders', pattern: /заказ|оплат|отмен|order|payment|cancel/i, path: '/account/orders' },
  { id: 'discount', pattern: /скид|промокод|discount|promo code/i, path: '/' },
  { id: 'catalog', pattern: /товар|налич|каталог|product|stock|catalog/i, path: '/products' },
];

export default function ChatBot() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState([]);
  const log = useRef(null);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [open, turns]);

  function ask(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const question = new FormData(form).get('question').trim();
    if (!question) return;
    const isComplaint = complaint.test(question);
    const answer = topics.find(topic => (topic.issue || !isComplaint) && topic.pattern.test(question));
    setTurns(previous => [...previous, { question, answer, isComplaint }]);
    form.reset();
  }

  function handleComposerKey(event) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (event.currentTarget.value.trim()) event.currentTarget.form.requestSubmit();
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
            <p>{answer ? t((answer.issue ? 'support.' : 'support.answers.') + answer.id) : t(isComplaint ? 'support.complaint' : 'support.noAnswer')}</p>
            {answer?.path && <Link className={styles.supportLink} to={answer.path} onClick={() => setOpen(false)}>{t(answer.id === 'lateOrder' ? 'support.openOrders' : 'support.open')}</Link>}
              <Link className={styles.anotherQuestion} to="/contact#message-title" state={{ supportQuestion: question }}
              onClick={() => setOpen(false)}>{t('support.write')}</Link>
          </div>
        </div>)}
      </div>
      <form className={styles.chatInput} onSubmit={ask}>
        <textarea name="question" rows={1} maxLength={2000} onKeyDown={handleComposerKey}
          aria-label={t('support.question')} placeholder={t('support.question')} />
        <button type="submit">{t('support.find')}</button>
      </form>
    </section>}
  </div>;
}
