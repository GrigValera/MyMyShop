import { useTranslation } from 'react-i18next';
import { ToggleSwitch } from '../../shared/ui';

const LanguageSwitcher = () => {
  const { i18n, t } = useTranslation();
  const currentLanguage = i18n.language;

  const changeLanguage = (english) => {
    const newLang = english ? 'en' : 'ru';
    i18n.changeLanguage(newLang);
    localStorage.setItem('language', newLang);
  };

  return (
    <ToggleSwitch
      checked={currentLanguage === 'en'}
      onChange={changeLanguage}
      accessibleLabel={t('language.label')}
      leftName="Русский"
      rightName="English"
      labelLeft="RU"
      labelRight="EN"
    />
  );
};
export default LanguageSwitcher;