import { serverError, withCollection } from '../lib/apiHelpers.js';

// Vercel calls this once a day (see "crons" in vercel.json): the free MongoDB cluster pauses after 30 days unused.
export default async (req, res) => {
  try {
    await withCollection('products', (col) => col.findOne({}, { projection: { _id: 1 } }));
    return res.status(200).json({ status: 'healthy' });
  } catch (error) {
    return serverError(res, error);
  }
};
