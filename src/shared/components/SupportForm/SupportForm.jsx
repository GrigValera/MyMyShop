import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiPath } from '../../lib/apiPath';
import { Button } from '../../ui';
import styles from './SupportForm.module.css';

export default function SupportForm({ initialMessage = '' }) {
  const { t } = useTranslation();
  const statusId = useId();
  const [state, setState] = useState('idle');

  async function submit(event) {
    event.preventDefault();
    if (state === 'sending') return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setState('sending');
    try {
      const response = await fetch(apiPath('/api/v1/support'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: data.get('email').trim(), message: data.get('message').trim() }),
      });
      if (!response.ok) throw new Error('Delivery failed');
      form.reset();
      setState('sent');
    } catch {
      setState('error');
    }
  }

  return <form className={styles.form} onSubmit={submit} aria-describedby={statusId}>
    <label>{t('auth.email')}<input type="email" name="email" autoComplete="email" required maxLength={254} /></label>
    <label>{t('support.message')}<textarea name="message" required minLength={8} maxLength={2000} rows={4} defaultValue={initialMessage} /></label>
    <Button type="submit" disabled={state === 'sending'}>{t(state === 'sending' ? 'auth.submitting' : 'support.send')}</Button>
    <p id={statusId} role={state === 'error' ? 'alert' : 'status'}>{['sent', 'error'].includes(state) && t('support.' + state)}</p>
  </form>;
}
