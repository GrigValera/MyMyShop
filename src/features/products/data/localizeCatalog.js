import russian from './catalog-ru.generated.json';

export const hasCatalogTranslation = text => Object.hasOwn(russian, text);

export function localizeCatalog(text, language) {
  return language === 'ru' && hasCatalogTranslation(text) ? russian[text] : text;
}
