// Shared helpers for the serverless API handlers in /api.
// Lives outside /api so Vercel does not expose it as an endpoint.
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { MongoClient, ObjectId } from 'mongodb';

export const TOKEN_TTL = '8h';

export function applyCors(req, res, methods) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', `${methods}, OPTIONS`);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

// Returns the verified token payload, or null if the request carries no valid admin token.
export function getAdmin(req) {
  const secret = process.env.JWT_SECRET;
  const header = req.headers?.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!secret || !match) return null;
  try {
    const payload = jwt.verify(match[1], secret, { algorithms: ['HS256'] });
    return payload && payload.role === 'admin' ? payload : null;
  } catch {
    return null;
  }
}

// Sends 401 and returns false when the request is not from a logged-in admin.
export function requireAdmin(req, res) {
  if (getAdmin(req)) return true;
  res.status(401).json({ error: 'No autorizado. Inicia sesión como administradora.' });
  return false;
}

export function signAdminToken(email) {
  return jwt.sign({ role: 'admin', email }, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: TOKEN_TTL,
    subject: 'admin',
  });
}

// Only accept plain short strings from the query string (blocks `?id[$ne]=x` style injection).
export function queryString(req, name, maxLength = 100) {
  const value = req.query?.[name];
  return typeof value === 'string' && value.length > 0 && value.length <= maxLength ? value : null;
}

// Documents may be keyed by Mongo's _id or by a legacy string `id` field.
export function idFilter(id) {
  if (ObjectId.isValid(id) && new ObjectId(id).toString() === id) {
    return { $or: [{ _id: new ObjectId(id) }, { id }] };
  }
  return { id };
}

// Drop fields a client must never set directly, and any key Mongo would treat as an operator.
export function cleanBody(body, extraBlocked = []) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return {};
  const blocked = new Set(['_id', 'id', 'createdAt', ...extraBlocked]);
  const out = {};
  for (const [key, value] of Object.entries(body)) {
    if (blocked.has(key) || key.startsWith('$') || key.includes('.')) continue;
    out[key] = value;
  }
  return out;
}

export function withId(doc) {
  if (!doc) return doc;
  const { _id, ...rest } = doc;
  return { ...rest, id: _id?.toString() || rest.id };
}

export async function withCollection(name, fn) {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI not configured');
  const client = new MongoClient(uri, {
    maxPoolSize: 1,
    minPoolSize: 0,
    serverSelectionTimeoutMS: 15000,
    socketTimeoutMS: 15000,
    connectTimeoutMS: 10000,
    retryWrites: true,
  });
  try {
    await client.connect();
    return await fn(client.db('artecrafts').collection(name), client.db('artecrafts'));
  } finally {
    await client.close().catch(() => {});
  }
}

// Vercel sets these headers itself, so the client cannot spoof them there.
export function clientIp(req) {
  const realIp = req.headers?.['x-real-ip'];
  if (typeof realIp === 'string' && realIp) return realIp;
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded) return forwarded.split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

let rateLimitIndexReady = false;

// Fixed-window rate limit stored in MongoDB (serverless instances share no memory).
// Only a hash of the IP is stored, and documents expire on their own via a TTL index.
// Returns true when the request may proceed; otherwise sends 429 and returns false.
// Pass `perIp: false` for a site-wide limit shared by every visitor.
export async function rateLimit(req, res, { scope, limit, windowSeconds, perIp = true }) {
  try {
    const ipHash = perIp
      ? crypto.createHash('sha256').update(clientIp(req)).digest('hex').slice(0, 32)
      : 'all';
    const windowStart = Math.floor(Date.now() / 1000 / windowSeconds) * windowSeconds;
    const resetAt = new Date((windowStart + windowSeconds) * 1000);

    const entry = await withCollection('rate_limits', async (col) => {
      if (!rateLimitIndexReady) {
        await col.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
        rateLimitIndexReady = true;
      }
      return col.findOneAndUpdate(
        { _id: `${scope}:${ipHash}:${windowStart}` },
        { $inc: { count: 1 }, $setOnInsert: { expiresAt: resetAt } },
        { upsert: true, returnDocument: 'after' }
      );
    });

    if (entry && entry.count > limit) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((resetAt - Date.now()) / 1000))));
      res.status(429).json({ error: 'Demasiados intentos. Espera unos minutos y vuelve a intentarlo.' });
      return false;
    }
    return true;
  } catch (error) {
    // If the limiter itself fails, let the request through rather than blocking real customers.
    console.error('Rate limit check failed:', error);
    return true;
  }
}

// Log the real error on the server, but never send internals to the browser.
export function serverError(res, error) {
  console.error('API error:', error);
  if (!res.headersSent) res.status(500).json({ error: 'Error interno del servidor' });
}
