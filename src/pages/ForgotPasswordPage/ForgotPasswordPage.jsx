import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';
import { Button, Card } from '../../shared/ui';
import { customerTool } from '../../features/account/api/customerTools';
import { selectCanCustomerSignIn } from '../../features/auth/store/authSlice';
import { minimumPasswordLength } from '../../../server/auth/passwordPolicy';
import authStyles from '../../features/auth/components/AuthField.module.css';
import formStyles from '../../features/auth/components/LoginForm.module.css';
import styles from '../LoginPage/LoginPage.module.css';

export default function ForgotPasswordPage() {
  const { t } = useTranslation();
  const available = useSelector(selectCanCustomerSignIn);
  const [state, setState] = useState('idle');
  const [stage, setStage] = useState('request');
  const [email, setEmail] = useState('');

  async function requestCode(event) {
    event.preventDefault();
    if (state === 'pending') return;
    setState('pending');
    try {
      await customerTool('recovery-email', 'POST', { email });
      setStage('code');
      setState('idle');
    } catch {
      setState('requestError');
    }
  }

  async function recover(event) {
    event.preventDefault();
    if (state === 'pending') return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setState('pending');
    try {
      await customerTool('recover', 'POST', fields);
      setState('success');
    } catch {
      setState('error');
    }
  }

  return <div className={styles.loginPage}>
    <Card staticSurface className={formStyles.loginCard}>
      <h1 className={formStyles.title}>{t('auth.recovery.title')}</h1>
      {state === 'success' ? <p role="status">{t('auth.recovery.success')}</p>
        : available ? stage === 'request' ? <form className={formStyles.form} onSubmit={requestCode}>
          <p className={formStyles.intro}>{t('auth.recovery.emailInstructions')}</p>
          <label className={authStyles.field}>{t('auth.email')}
            <input className={authStyles.input} type="email" name="email" autoComplete="username" required maxLength={254}
              value={email} onChange={event => setEmail(event.target.value)} />
          </label>
          {state === 'requestError' && <p role="alert" className={formStyles.formError}>
            {t('auth.recovery.requestError')} <Link to="/contact">{t('nav.contact')}</Link>
          </p>}
          <Button type="submit" disabled={state === 'pending'}>{t('auth.recovery.sendCode')}</Button>
        </form> : <form className={formStyles.form} onSubmit={recover}>
          <p className={formStyles.intro}>{t('auth.recovery.checkInbox')}</p>
          <label className={authStyles.field}>{t('auth.email')}
            <input className={authStyles.input} type="email" name="email" autoComplete="username" required maxLength={254} value={email} readOnly />
          </label>
          <label className={authStyles.field}>{t('auth.recovery.code')}
            <input className={authStyles.input} type="text" name="code" autoComplete="off" spellCheck={false} required minLength={32} maxLength={32} />
          </label>
          <div className={authStyles.field}>
            <label htmlFor="recovery-new-password">{t('account.tools.newPassword')}</label>
            <input id="recovery-new-password" className={authStyles.input} type="password" name="password" autoComplete="new-password"
              required minLength={minimumPasswordLength} maxLength={128} aria-describedby="recovery-password-requirements" />
            <small id="recovery-password-requirements" className={authStyles.hint}>{t('auth.validation.shortPassword')}</small>
          </div>
          {state === 'error' && <p role="alert" className={formStyles.formError}>{t('auth.recovery.failed')}</p>}
          <Button type="submit" disabled={state === 'pending'}>{t('auth.recovery.submit')}</Button>
          <Button variant="secondary" disabled={state === 'pending'} onClick={() => { setStage('request'); setState('idle'); }}>
            {t('auth.recovery.changeEmail')}
          </Button>
        </form> : <p>{t('auth.identityUnavailable')}</p>}
      <Link className={formStyles.backLink} to="/login">{t('auth.backToLogin')}</Link>
    </Card>
  </div>;
}
