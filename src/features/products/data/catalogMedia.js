import media from './catalog-media.json';

const files = new Set(media);

function localPath(value) {
  return typeof value === 'string'
    ? value.match(/^(?:https:\/\/cdn\.dummyjson\.com\/|\/?)(product-images\/[^?#]+\.webp)$/i)?.[1]
    : undefined;
}

export function catalogImage(value) {
  const path = localPath(value);
  return files.has(path) ? import.meta.env.BASE_URL + path : value;
}

export function catalogGallery(product) {
  const images = (product.images ?? []).filter(image => files.has(localPath(image)));
  return images.length ? images : [product.thumbnail].filter(Boolean);
}
