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

export default async (req, res) => {
  if (applyCors(req, res, 'GET, POST, PUT, DELETE')) return;

  try {
    if (req.method === 'GET') {
      // The admin panel also needs the inactive ones, to reactivate them.
      const query = getAdmin(req) ? {} : { status: 'active' };
      const categories = await withCollection('categories', (col) =>
        col.find(query).sort({ createdAt: 1 }).toArray()
      );
      return res.status(200).json(categories.map(withId));
    }

    if (!requireAdmin(req, res)) return;

    if (req.method === 'POST') {
      // Categories keep their slug-style `id` (e.g. "velas"), so allow it on create.
      const body = cleanBody(req.body);
      if (typeof req.body?.id === 'string' && req.body.id.length <= 100) body.id = req.body.id;
      const now = new Date();
      const data = { ...body, createdAt: now, updatedAt: now };
      const result = await withCollection('categories', (col) => col.insertOne(data));
      return res.status(201).json(withId({ _id: result.insertedId, ...data }));
    }

    const id = queryString(req, 'id');
    if (!id) return res.status(400).json({ error: 'ID is required' });

    if (req.method === 'PUT') {
      const result = await withCollection('categories', (col) =>
        col.findOneAndUpdate(
          idFilter(id),
          { $set: { ...cleanBody(req.body), updatedAt: new Date() } },
          { returnDocument: 'after' }
        )
      );
      if (!result) return res.status(404).json({ error: 'Category not found' });
      return res.status(200).json(withId(result));
    }

    if (req.method === 'DELETE') {
      const result = await withCollection('categories', (col) => col.deleteOne(idFilter(id)));
      if (result.deletedCount === 0) return res.status(404).json({ error: 'Category not found' });
      return res.status(200).json({ message: 'Category deleted' });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (error) {
    return serverError(res, error);
  }
};
