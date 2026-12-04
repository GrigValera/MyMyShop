import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { setTheme } from '../store/themeSlice';
import { ToggleSwitch } from '../../../shared/ui';

const ThemeToggle = () => {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const { mode } = useSelector((state) => state.theme);

  return (
    <ToggleSwitch
      checked={mode === 'dark'}
      onChange={(dark) => dispatch(setTheme(dark ? 'dark' : 'light'))}
      accessibleLabel={t('theme.label')}
      leftName={t('theme.light')}
      rightName={t('theme.dark')}
      labelLeft={<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5" /></svg>}
      labelRight={<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="M21 13.4A9 9 0 0 1 10.6 3 9 9 0 1 0 21 13.4Z" /></svg>}
    />
  );
};

export default ThemeToggle;