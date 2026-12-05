import { writeFile } from 'node:fs/promises';
import products from '../../src/features/products/data/products.snapshot.json' with { type: 'json' };
import reviews from '../../src/features/products/data/catalog-reviews.json' with { type: 'json' };
import { createCatalogTranslator } from './bergamot.js';

const source = [...new Set([
  ...products.flatMap(product => [product.title, product.description]),
  ...Object.values(reviews).flatMap(entries => entries.map(review => review.comment)),
].filter(Boolean))];
const translator = createCatalogTranslator();
try {
  const output = await translator.translate(source);
  if (output.some(text => !text)) throw new Error('Empty catalog translation');
  const catalog = Object.fromEntries(source.map((text, index) => [text, output[index]]));
  await writeFile(new URL('../../src/features/products/data/catalog-ru.generated.json', import.meta.url),
    JSON.stringify(catalog, null, 2) + '\n', 'utf8');
  console.log(`Translated ${products.length} products and their imported reviews (${source.length} unique texts).`);
} finally {
  await translator.close();
}
