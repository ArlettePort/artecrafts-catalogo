import test from 'node:test';
import assert from 'node:assert/strict';
import { findPhoto, hasPhotoLinks, restorePhotos, withPhotoLinks } from './photos.js';

const A = `data:image/webp;base64,${Buffer.from('foto A').toString('base64')}`;
const B = `data:image/png;base64,${Buffer.from('foto B').toString('base64')}`;
const product = { id: 'abc', name: 'Florero', images: [A, B, 'https://example.com/x.jpg'], mainImage: B };

test('links lead back to the right photo and external URLs stay as they are', () => {
  const linked = withPhotoLinks(product);
  assert.ok(!JSON.stringify(linked).includes('base64'));
  assert.equal(linked.images[2], 'https://example.com/x.jpg');
  assert.equal(linked.mainImage, linked.images[1]);
  const v = new URL(linked.images[1], 'http://x').searchParams.get('v');
  assert.deepEqual(findPhoto(product, v), { type: 'image/png', data: Buffer.from('foto B') });
  assert.equal(findPhoto(product, '0'.repeat(16)), null);
});

test('saving links keeps the stored photos', () => {
  const linked = withPhotoLinks(product);
  const edited = { ...linked, images: [`http://localhost:3000${linked.images[1]}`, linked.images[0]] };
  assert.ok(hasPhotoLinks(edited));
  assert.deepEqual(restorePhotos(edited, product).images, [B, A]);
  assert.equal(restorePhotos(edited, product).mainImage, B);
  assert.equal(restorePhotos(linked, { images: [A] }), null);
  assert.equal(hasPhotoLinks(product), false);
});

test('svg is never served', () => {
  const svg = 'data:image/svg+xml;base64,PHN2Zy8+';
  assert.equal(withPhotoLinks({ id: '1', images: [svg] }).images[0], svg);
});
