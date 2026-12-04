import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useLogout } from '../../../features/auth/model/useLogout';
import LogoutFeedback from '../../../features/auth/components/LogoutFeedback';
import { useAccountProfile } from '../../../features/account/model/useAccountProfile';
import AccountAvatar from '../../../features/account/components/AccountAvatar';
import styles from './ProfileDrawer.module.css';

const ProfileDrawer = ({ isOpen, onClose }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const signOut = useLogout(() => { onClose(); navigate('/'); });
  const profile = useAccountProfile();
  const demo = useSelector(state => state.auth.mode === 'demo');
  const panel = useRef(null);

  useLayoutEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement;
    const page = window.location.href;
    const scrollPosition = { top: window.scrollY, left: window.scrollX, behavior: 'instant' };
    const restoreScroll = () => {
      if (window.location.href === page && (window.scrollY !== scrollPosition.top || window.scrollX !== scrollPosition.left)) window.scrollTo(scrollPosition);
    };
    const node = panel.current;
    const controls = () => [...node.querySelectorAll('button:not(:disabled), a[href]')];
    controls()[0]?.focus({ preventScroll: true });
    restoreScroll();
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'Tab') {
        const stops = controls();
        const first = stops[0];
        const last = stops.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    }
    node.addEventListener('keydown', onKeyDown);
    return () => {
      node.removeEventListener('keydown', onKeyDown);
      if (opener?.isConnected) opener.focus({ preventScroll: true });
      restoreScroll();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return createPortal(
    <>
      <div className={styles.overlay} onClick={onClose} />
      <div className={styles.drawer} ref={panel} role="dialog" aria-modal="true" aria-labelledby="profile-drawer-heading">
        <div className={styles.header}>
          <h3 id="profile-drawer-heading">{t('profile.drawerTitle')}</h3>
          <button className={styles.closeBtn} onClick={onClose} aria-label={t('common.close')}>✕</button>
        </div>
        <div className={styles.content}>
          <div className={styles.userInfo}>
            <AccountAvatar profile={profile} className={styles.avatar} />
            <div>
              <p className={styles.userName}>{profile.displayName}</p>
              {demo && <>
                <p>{t('auth.demoNotice')}</p>
                <p>{t('auth.demoRefresh')}</p>
              </>}
            </div>
          </div>
          <div className={styles.menu}>
            <Link to="/account" className={styles.menuItem} onClick={onClose}>
              {t('account.title')}
            </Link>

          </div>
          <button className={styles.logoutBtn} onClick={signOut.run} disabled={signOut.pending}>
            {t(signOut.pending ? 'auth.submitting' : 'nav.logout')}
          </button>
          {signOut.error && <LogoutFeedback />}
        </div>
      </div>
    </>, document.body,
  );
};

export default ProfileDrawer;
