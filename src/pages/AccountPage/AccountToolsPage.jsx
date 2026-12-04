import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Button } from '../../shared/ui';
import { customerTool } from '../../features/account/api/customerTools';
import { minimumPasswordLength } from '../../../server/auth/passwordPolicy';
import AccountPlaceholder from './AccountPlaceholder';
import styles from './AccountPage.module.css';

function CustomerTools({ section }) {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [message, setMessage] = useState('');
  const [reviewFeedback, setReviewFeedback] = useState({});
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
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
    const reviewId = section === 'reviews' ? fields.productId : null;
    if (reviewId) setReviewFeedback(value => ({ ...value, [reviewId]: '' }));
    try {
      const result = await customerTool(path, method, fields);
      if (section === 'addresses') setData([result]);
      if (section === 'settings') form?.reset();
      if (reviewId) setReviewFeedback(value => ({ ...value, [reviewId]: 'saved' }));
      else setMessage('saved');
      setRevision(value => value + 1);
    } catch {
      if (reviewId) setReviewFeedback(value => ({ ...value, [reviewId]: 'error' }));
      else setMessage(section === 'settings' ? 'passwordError' : 'error');
    } finally {
      setBusy(false);
    }
  }
  function submit(event, path, method, convert = fields => fields) {
    event.preventDefault();
    const form = event.currentTarget;
    void save(path, method, convert(Object.fromEntries(new FormData(form))), form);
  }
  return <section className={styles.profilePage}>
    <h1>{t(`account.${section}`)}</h1>
    {section !== 'settings' && !data && !message && <p role="status">{t('account.loading')}</p>}
    {message && <p role={message === 'saved' ? 'status' : 'alert'}>{t(`account.tools.${message}`)}</p>}
    {section === 'addresses' && data && <form key={revision} className={styles.toolsForm} onSubmit={event => submit(event, 'addresses', 'POST')}>
      <label className={styles.field}>{t('checkout.city')}<input name="city" defaultValue={data[0]?.city} maxLength={80} autoComplete="address-level2" required /></label>
      <label className={styles.field}>{t('checkout.address')}<input name="street" defaultValue={data[0]?.street} minLength={8} maxLength={240} autoComplete="street-address" required /></label>
      <Button type="submit" disabled={busy}>{t(data.length ? 'account.save' : 'account.tools.addAddress')}</Button>
    </form>}
    {section === 'reviews' && <>
      {data?.length === 0 && <p>{t('account.tools.noReviews')}</p>}
      {data?.map(item => <form key={item.id} className={styles.toolsForm} onSubmit={event => submit(event, 'reviews', 'PUT', fields => ({
        ...fields, productId: item.id, rating: Number(fields.rating),
      }))}>
        <h2>{item.title}</h2>
        <fieldset className={styles.rating}>
          <legend>{t('account.tools.rating')}</legend>
          <div className={styles.ratingOptions}>{[1, 2, 3, 4, 5].map(value => <label className={styles.ratingOption} key={value}>
            <input type="radio" name="rating" value={value} defaultChecked={value === (item.rating || 5)} aria-label={t('account.tools.ratingValue', { value })} />
            <span aria-hidden="true">★</span>
          </label>)}</div>
        </fieldset>
        <label className={styles.field}>{t('account.tools.comment')}<textarea name="comment" defaultValue={item.comment} maxLength={1000} required /></label>
        <div className={styles.actions}>
          <Button type="submit" disabled={busy}>{t('account.tools.saveReview')}</Button>
          {reviewFeedback[item.id] === 'saved' && <Link to={`/product/${item.id.split(':')[1]}${item.id.startsWith('api:') ? '?source=api' : ''}#reviews`}>{t('account.tools.viewReview')}</Link>}
        </div>
        <p role={reviewFeedback[item.id] === 'error' ? 'alert' : 'status'} className={styles.reviewFeedback}>{reviewFeedback[item.id] && t(`account.tools.${reviewFeedback[item.id]}`)}</p>
      </form>)}
    </>}
    {section === 'settings' && <><form className={styles.toolsForm} onSubmit={event => {
      submit(event, 'password', 'PATCH');
    }}>
      <label className={styles.field}>{t('account.tools.currentPassword')}<input type="password" name="currentPassword" autoComplete="current-password" maxLength={128} required /></label>
      <div className={styles.field}>
        <label htmlFor="settings-new-password">{t('account.tools.newPassword')}</label>
        <input id="settings-new-password" type="password" name="newPassword" autoComplete="new-password" minLength={minimumPasswordLength} maxLength={128} required aria-describedby="new-password-requirements" />
        <small id="new-password-requirements">{t('auth.validation.shortPassword')}</small>
      </div>
      <Button type="submit" disabled={busy}>{t('account.tools.changePassword')}</Button>
    </form></>}
  </section>;
}

export default function AccountToolsPage({ section }) {
  const customer = useSelector(state => state.auth.mode === 'customer');
  return customer ? <CustomerTools key={section} section={section} /> : <AccountPlaceholder section={section} />;
}
