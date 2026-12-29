import { applyCors, idFilter, queryString, serverError, withCollection } from '../lib/apiHelpers.js';
import { findPhoto } from '../lib/photos.js';

export default async (req, res) => {
  if (applyCors(req, res, 'GET')) return;
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const id = queryString(req, 'id');
    const v = queryString(req, 'v', 16);
    if (!id || !v) return res.status(400).json({ error: 'ID is required' });

    const product = await withCollection('products', (col) =>
      col.findOne(
        { $and: [idFilter(id), { status: { $in: ['published', null] } }] },
        { projection: { images: 1, mainImage: 1 } }
      )
    );
    const photo = findPhoto(product, v);
    if (!photo) return res.status(404).json({ error: 'Image not found' });

    // The link changes when the photo changes, so browsers and Vercel can keep it for a year.
    res.setHeader('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable');
    res.setHeader('Content-Type', photo.type);
    return res.status(200).send(photo.data);
  } catch (error) {
    return serverError(res, error);
  }
};
