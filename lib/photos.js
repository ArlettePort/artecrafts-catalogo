// Photos are stored inside each product as base64 text. Visitors get a short link per photo
// instead, so the browser downloads only the ones on screen and keeps them cached.
import crypto from 'crypto';

// SVG is left out on purpose: served from our own domain it could run scripts.
const STORED_PHOTO = /^data:(image\/(?:webp|jpeg|png|gif));base64,/;
const PHOTO_LINK = /\/api\/image\?id=[^&]+&v=([0-9a-f]{16})$/;

const isStored = (photo) => typeof photo === 'string' && STORED_PHOTO.test(photo);
const version = (photo) => crypto.createHash('sha256').update(photo).digest('hex').slice(0, 16);
const photosOf = (product) => [...(Array.isArray(product?.images) ? product.images : []), product?.mainImage];

function mapPhotos(product, fn) {
  const out = { ...product };
  if (Array.isArray(product.images)) out.images = product.images.map(fn);
  if (product.mainImage) out.mainImage = fn(product.mainImage);
  return out;
}

export function withPhotoLinks(product) {
  return mapPhotos(product, (photo) =>
    isStored(photo) ? `/api/image?id=${encodeURIComponent(product.id)}&v=${version(photo)}` : photo
  );
}

export function findPhoto(product, v) {
  const photo = photosOf(product).find((p) => isStored(p) && version(p) === v);
  if (!photo) return null;
  const [prefix, type] = STORED_PHOTO.exec(photo);
  return { type, data: Buffer.from(photo.slice(prefix.length), 'base64') };
}

export const hasPhotoLinks = (product) =>
  photosOf(product).some((p) => typeof p === 'string' && PHOTO_LINK.test(p));

// Turns links back into the stored photos, so saving a product never replaces a photo with its link.
// Returns null when a link matches no stored photo.
export function restorePhotos(data, stored) {
  const byVersion = new Map(photosOf(stored).filter(isStored).map((p) => [version(p), p]));
  let missing = false;
  const restored = mapPhotos(data, (photo) => {
    const link = typeof photo === 'string' && PHOTO_LINK.exec(photo);
    if (!link) return photo;
    if (!byVersion.has(link[1])) missing = true;
    return byVersion.get(link[1]);
  });
  return missing ? null : restored;
}
