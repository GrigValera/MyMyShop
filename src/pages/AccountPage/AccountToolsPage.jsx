import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Button } from '../../shared/ui';
import { customerTool } from '../../features/account/api/customerTools';
import { minimumPasswordLength, passwordPattern } from '../../../server/auth/passwordPolicy';
import AccountPlaceholder from './AccountPlaceholder';
import styles from './AccountPage.module.css';

function CustomerTools({ section }) {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [recoveryCode, setRecoveryCode] = useState('');
  useEffect(() => {
    if (section === 'settings') return;
    const controller = new AbortController();
    customerTool(section, 'GET', undefined, controller.signal).then(value => {
      if (!controller.signal.aborted) setData(value[section]);
    }).catch(() => { if (!controller.signal.aborted) setMessage('error'); });
    return () => controller.abort();
  }, [section, revision]);

  async function save(path, method, fields, form) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      await customerTool(path, method, fields);
      if (section !== 'reviews') form?.reset();
      setMessage('saved');
      setRevision(value => value + 1);
    } catch {
      setMessage(section === 'settings' ? 'passwordError' : 'error');
    } finally {
      setBusy(false);
    }
  }
  function submit(event, path, method, convert = fields => fields) {
    event.preventDefault();
    const form = event.currentTarget;
    void save(path, method, convert(Object.fromEntries(new FormData(form))), form);
  }
  async function issueCode(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    setBusy(true);
    setMessage('');
    setRecoveryCode('');
    try {
      const result = await customerTool('recovery-code', 'POST', Object.fromEntries(new FormData(form)));
      setRecoveryCode(result.code);
      form.reset();
    } catch {
      setMessage('passwordError');
    } finally {
      setBusy(false);
    }
  }

  return <section className={styles.profilePage}>
    <h1>{t(`account.${section}`)}</h1>
    {section !== 'settings' && !data && !message && <p role="status">{t('account.loading')}</p>}
    {message && <p role={message === 'saved' ? 'status' : 'alert'}>{t(`account.tools.${message}`)}</p>}
    {section === 'addresses' && <>
      {data?.length === 0 && <p>{t('account.tools.noAddresses')}</p>}
      {data && <ul className={styles.toolsList}>{data.map(address => <li key={address.id}>
        <span>{address.city}, {address.street}</span>
        <Button variant="secondary" disabled={busy} onClick={() => save('addresses/' + address.id, 'DELETE')}>{t('cart.remove')}</Button>
      </li>)}</ul>}
      <form className={styles.toolsForm} onSubmit={event => submit(event, 'addresses', 'POST')}>
        <label className={styles.field}>{t('checkout.city')}<input name="city" maxLength={80} autoComplete="address-level2" required /></label>
        <label className={styles.field}>{t('checkout.address')}<input name="street" minLength={8} maxLength={240} autoComplete="street-address" required /></label>
        <Button type="submit" disabled={busy}>{t('account.tools.addAddress')}</Button>
      </form>
    </>}
    {section === 'reviews' && <>
      {data?.length === 0 && <p>{t('account.tools.noReviews')}</p>}
      {data?.map(item => <form key={item.id} className={styles.toolsForm} onSubmit={event => submit(event, 'reviews', 'PUT', fields => ({
        ...fields, productId: item.id, rating: Number(fields.rating),
      }))}>
        <h2>{item.title}</h2>
        <label className={styles.field}>{t('account.tools.rating')}
          <select name="rating" defaultValue={item.rating || '5'}>{[5, 4, 3, 2, 1].map(value => <option key={value}>{value}</option>)}</select>
        </label>
        <label className={styles.field}>{t('account.tools.comment')}<textarea name="comment" defaultValue={item.comment} maxLength={1000} required /></label>
        <Button type="submit" disabled={busy}>{t('account.tools.saveReview')}</Button>
      </form>)}
    </>}
    {section === 'settings' && <><form className={styles.toolsForm} onSubmit={event => {
      setRecoveryCode('');
      submit(event, 'password', 'PATCH');
    }}>
      <label className={styles.field}>{t('account.tools.currentPassword')}<input type="password" name="currentPassword" autoComplete="current-password" maxLength={128} required /></label>
      <div className={styles.field}>
        <label htmlFor="settings-new-password">{t('account.tools.newPassword')}</label>
        <input id="settings-new-password" type="password" name="newPassword" autoComplete="new-password" minLength={minimumPasswordLength} pattern={passwordPattern} maxLength={128} required aria-describedby="new-password-requirements" />
        <small id="new-password-requirements">{t('auth.validation.shortPassword')}</small>
      </div>
      <Button type="submit" disabled={busy}>{t('account.tools.changePassword')}</Button>
    </form>
    <form className={styles.toolsForm} onSubmit={issueCode}>
      <h2>{t('auth.recovery.code')}</h2>
      <p className={styles.help}>{t('auth.recovery.issueHint')}</p>
      <label className={styles.field}>{t('auth.recovery.passwordToIssue')}
        <input type="password" name="password" autoComplete="current-password" maxLength={128} required />
      </label>
      <Button type="submit" variant="secondary" disabled={busy}>{t('auth.recovery.issue')}</Button>
      {recoveryCode && <label className={styles.field}>{t('auth.recovery.saveCode')}
        <input readOnly value={recoveryCode} autoComplete="off" spellCheck={false} onFocus={event => event.currentTarget.select()} />
      </label>}
    </form></>}
  </section>;
}

export default function AccountToolsPage({ section }) {
  const customer = useSelector(state => state.auth.mode === 'customer');
  return customer ? <CustomerTools key={section} section={section} /> : <AccountPlaceholder section={section} />;
}
