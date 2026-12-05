import { readFileSync } from 'node:fs';

const money = value => Number.isSafeInteger(value) && value >= 0 && value <= 100_000_000;
const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const productKey = ({ source, id }) => `${source}:${id}`;

export function loadCheckoutCatalog(path) {
  if (!path) return null;
  const catalog = JSON.parse(readFileSync(path, 'utf8'));
  if (!catalog || !/^[A-Z]{3}$/.test(catalog.currency) ||
      !Array.isArray(catalog.products) || !catalog.products.length ||
      !Array.isArray(catalog.delivery) || !catalog.delivery.length) {
    throw new Error('Invalid checkout catalog');
  }
  const products = new Map();
  for (const product of catalog.products) {
    if (!product || !['demo', 'api'].includes(product.source) ||
        !Number.isSafeInteger(product.id) || product.id < 1 || !text(product.title, 200) ||
        !money(product.unitMinor) || (product.saleMinor !== undefined && (!money(product.saleMinor) || product.saleMinor > product.unitMinor)) ||
        !Number.isSafeInteger(product.stock) || product.stock < 0 ||
        products.has(productKey(product))) throw new Error('Invalid checkout product');
    products.set(productKey(product), product);
  }
  const methods = new Set();
  for (const method of catalog.delivery) {
    if (!method || !text(method.id, 40) || methods.has(method.id) || !text(method.label, 120) ||
        !money(method.priceMinor) || !Number.isInteger(method.daysMin) || !Number.isInteger(method.daysMax) ||
        method.daysMin < 0 || method.daysMax < method.daysMin || method.daysMax > 365 ||
        !['pickup', 'courier'].includes(method.type)) throw new Error('Invalid checkout delivery method');
    if (method.type === 'pickup' && !text(method.address, 240)) throw new Error('Invalid pickup address');
    if (method.cities && (!Array.isArray(method.cities) || !method.cities.length ||
        method.cities.some(city => !text(city, 80)))) throw new Error('Invalid delivery cities');
    if (method.postalPrefixes && (!Array.isArray(method.postalPrefixes) || !method.postalPrefixes.length ||
        method.postalPrefixes.some(prefix => typeof prefix !== 'string' || !/^\d{2,6}$/.test(prefix)))) {
      throw new Error('Invalid delivery coverage');
    }
    if (method.anyCity !== undefined && (method.anyCity !== true || method.type !== 'courier' || method.cities || method.postalPrefixes)) throw new Error('Invalid delivery coverage');
    if (method.type === 'courier' && !method.anyCity && !method.cities && !method.postalPrefixes) throw new Error('Invalid delivery coverage');
    methods.add(method.id);
  }
  return { currency: catalog.currency, products, delivery: catalog.delivery };
}

export const quoteSchema = {
  type: 'object', required: ['items'], additionalProperties: false,
  properties: {
    postalCode: { type: 'string', pattern: '^[0-9]{6}$' },
    city: { type: 'string', minLength: 1, maxLength: 80 },
    items: {
      type: 'array', minItems: 1, maxItems: 100,
      items: {
        type: 'object', required: ['source', 'id', 'quantity'], additionalProperties: false,
        properties: {
          source: { enum: ['demo', 'api'] },
          id: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
          quantity: { type: 'integer', minimum: 1, maximum: 999 },
          pricing: { enum: ['sale'] },
        },
      },
    },
  },
};

export function calculateQuote(catalog, { items, postalCode, city }, reserved = () => 0) {
  const quantities = new Map();
  const pricedQuantities = new Map();
  for (const item of items) {
    const key = productKey(item);
    quantities.set(key, { id: item.id, source: item.source, quantity: (quantities.get(key)?.quantity ?? 0) + item.quantity });
    const priceKey = item.pricing === 'sale' ? key + ':sale' : key;
    pricedQuantities.set(priceKey, { ...item, quantity: (pricedQuantities.get(priceKey)?.quantity ?? 0) + item.quantity });
  }

  const lines = [];
  const unavailable = [];
  for (const [key, item] of quantities) {
    const product = catalog.products.get(key);
    const available = product ? Math.max(0, product.stock - reserved(item.source, item.id)) : 0;
    if (item.quantity > available) {
      unavailable.push({ ...item, available });
      continue;
    }
  }
  if (unavailable.length) return { unavailable };
  for (const [lineKey, item] of pricedQuantities) {
    const product = catalog.products.get(productKey(item));
    const unitMinor = item.pricing === 'sale' ? product.saleMinor ?? product.unitMinor : product.unitMinor;
    lines.push({ ...item, lineKey, title: product.title, image: product.image, unitMinor, totalMinor: unitMinor * item.quantity });
  }

  const subtotalMinor = lines.reduce((sum, line) => sum + line.totalMinor, 0);
  const cities = [...new Set(catalog.delivery.flatMap(method => method.cities ?? []))];
  const pickupCities = [...new Set(catalog.delivery.filter(method => method.type === 'pickup').flatMap(method => method.cities ?? []))];
  const hasCityCourier = catalog.delivery.some(method => method.type === 'courier' && (method.anyCity || method.cities));
  const available = catalog.delivery.filter(method => {
    if (city?.trim()) {
      if (method.anyCity) return !catalog.delivery.some(other => other.type === 'courier'
        && other.cities?.some(name => name.toLocaleLowerCase() === city.trim().toLocaleLowerCase()));
      return method.cities?.some(name => name.toLocaleLowerCase() === city.trim().toLocaleLowerCase()) ?? method.type === 'pickup';
    }
    if (method.type === 'pickup') return !method.cities;
    return postalCode && method.postalPrefixes?.some(prefix => postalCode.startsWith(prefix));
  });
  const delivery = available.map(({ id, type, label, address, priceMinor, daysMin, daysMax }) => ({
    id, type, label, address, priceMinor, daysMin, daysMax, totalMinor: subtotalMinor + priceMinor,
  }));
  return { currency: catalog.currency, lines, subtotalMinor, delivery, cities, pickupCities, hasCityCourier, quantities: [...quantities.values()] };
}
