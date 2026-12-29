import {
  applyCors,
  cleanBody,
  getAdmin,
  idFilter,
  queryString,
  requireAdmin,
  serverError,
  withCollection,
  withId,
} from '../lib/apiHelpers.js';
import { hasPhotoLinks, restorePhotos, withPhotoLinks } from '../lib/photos.js';

function normalizeVariants(data) {
  if (data.variants && typeof data.variants === 'object') {
    data.variants = {
      type: typeof data.variants.type === 'string' ? data.variants.type : '',
      options: Array.isArray(data.variants.options) ? data.variants.options : [],
    };
  }
  return data;
}

export default async (req, res) => {
  if (applyCors(req, res, 'GET, POST, PUT, DELETE')) return;

  try {
    if (req.method === 'GET') {
      const isAdmin = !!getAdmin(req);
      const category = queryString(req, 'category');
      const status = queryString(req, 'status', 20);

      const query = {};
      if (category && category !== 'all') query.category = category;
      if (req.query?.featured) query.isFeatured = true;
      if (isAdmin) {
        if (status) query.status = status;
      } else {
        // Visitors only ever see published products (missing status counts as published).
        query.status = { $in: ['published', null] };
      }

      const products = await withCollection('products', (col) =>
        col.find(query).sort({ createdAt: -1 }).toArray()
      );
      const list = products.map(withId);
      // The admin panel needs the full photos for its JSON backup.
      return res.status(200).json(isAdmin ? list : list.map(withPhotoLinks));
    }

    if (!requireAdmin(req, res)) return;

    if (req.method === 'POST') {
      const now = new Date();
      const productData = normalizeVariants({ ...cleanBody(req.body), createdAt: now, updatedAt: now });
      const result = await withCollection('products', (col) => col.insertOne(productData));
      return res.status(201).json(withId({ _id: result.insertedId, ...productData }));
    }

    const id = queryString(req, 'id');
    if (!id) return res.status(400).json({ error: 'ID is required' });

    if (req.method === 'PUT') {
      let updateData = normalizeVariants({ ...cleanBody(req.body), updatedAt: new Date() });
      if (hasPhotoLinks(updateData)) {
        const stored = await withCollection('products', (col) => col.findOne(idFilter(id)));
        updateData = restorePhotos(updateData, stored);
        if (!updateData) {
          return res.status(400).json({ error: 'No se guardó: una foto ya no existe. Recarga la página e inténtalo de nuevo.' });
        }
      }
      const result = await withCollection('products', (col) =>
        col.findOneAndUpdate(idFilter(id), { $set: updateData }, { returnDocument: 'after' })
      );
      if (!result) return res.status(404).json({ error: 'Product not found' });
      return res.status(200).json(withId(result));
    }

    if (req.method === 'DELETE') {
      const result = await withCollection('products', (col) => col.deleteOne(idFilter(id)));
      if (result.deletedCount === 0) return res.status(404).json({ error: 'Product not found' });
      return res.status(200).json({ message: 'Product deleted' });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (error) {
    return serverError(res, error);
  }
};
