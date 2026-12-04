const formatters = {
  en: new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }),
  ru: new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'USD' }),
};

export function formatStorePrice(amount, language) {
  return formatters[language === 'en' ? 'en' : 'ru'].format(amount);
}
