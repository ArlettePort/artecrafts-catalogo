import { applyCors, requireAdmin, serverError, withCollection } from '../lib/apiHelpers.js';
import { parseSettings, readSettings } from '../lib/settings.js';

export default async (req, res) => {
  if (applyCors(req, res, 'GET, PUT')) return;

  try {
    if (req.method === 'GET') {
      return res.status(200).json(await withCollection('settings', (_col, db) => readSettings(db)));
    }
    if (req.method !== 'PUT') return res.status(405).json({ error: 'Method not allowed' });
    if (!requireAdmin(req, res)) return;

    const settings = parseSettings(req.body);
    if (settings.error) return res.status(400).json(settings);
    await withCollection('settings', (col) =>
      col.updateOne({ _id: 'store' }, { $set: settings }, { upsert: true })
    );
    return res.status(200).json(settings);
  } catch (error) {
    return serverError(res, error);
  }
};
