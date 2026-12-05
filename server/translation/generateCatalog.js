import { writeFile } from 'node:fs/promises';
import products from '../../src/features/products/data/products.snapshot.json' with { type: 'json' };
import reviews from '../../src/features/products/data/catalog-reviews.json' with { type: 'json' };
import editorial from '../../src/features/products/data/catalog-ru.editorial.json' with { type: 'json' };
import { createCatalogTranslator } from './bergamot.js';

const source = [...new Set([
  ...products.flatMap(product => [product.title, product.description]),
  ...Object.values(reviews).flatMap(entries => entries.map(review => review.comment)),
].filter(Boolean))];
const missing = source.filter(text => !Object.hasOwn(editorial, text));
const translator = missing.length ? createCatalogTranslator() : null;
try {
  const output = translator ? await translator.translate(missing) : [];
  if (output.some(text => !text)) throw new Error('Empty catalog translation');
  const catalog = Object.fromEntries(missing.map((text, index) => [text, output[index]]));
  await writeFile(new URL('../../src/features/products/data/catalog-ru.generated.json', import.meta.url),
    JSON.stringify(catalog, null, 2) + '\n', 'utf8');
  console.log(`Catalog: ${products.length} products, ${source.length - missing.length} reviewed texts, ${missing.length} new translations.`);
} finally {
  await translator?.close();
}
