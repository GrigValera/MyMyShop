import russian from './catalog-ru.generated.json';
import editorial from './catalog-ru.editorial.json';

export const hasCatalogTranslation = text => Object.hasOwn(editorial, text) || Object.hasOwn(russian, text);

export function localizeCatalog(text, language) {
  if (language !== 'ru') return text;
  if (Object.hasOwn(editorial, text)) return editorial[text];
  return Object.hasOwn(russian, text) ? russian[text] : text;
}
