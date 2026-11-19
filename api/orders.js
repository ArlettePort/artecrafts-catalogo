import {
  applyCors,
  idFilter,
  queryString,
  rateLimit,
  requireAdmin,
  serverError,
  withCollection,
  withId,
} from '../lib/apiHelpers.js';

// Must match the shipping rule shown to the customer in CheckoutModal.tsx.
const FREE_SHIPPING_THRESHOLD = 45;
const SHIPPING_COST = 4.5;

const ORDER_STATUSES = ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled'];
const PAYMENT_METHODS = ['whatsapp', 'transferencia', 'contra-entrega', 'tarjeta'];
const MAX_ITEMS = 50;
const MAX_QUANTITY = 99;

class ValidationError extends Error {}

function text(value, max, { required = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw new ValidationError('Faltan datos obligatorios del pedido.');
    return '';
  }
  if (typeof value !== 'string' || value.length > max) {
    throw new ValidationError('Datos del pedido inválidos.');
  }
  return value.trim();
}

function generateOrderNumber() {
  return `AC-${Math.floor(100000 + Math.random() * 900000)}`;
}

const round2 = (n) => Math.round(n * 100) / 100;

// Build the order from the database's products, never from prices sent by the browser.
async function buildOrder(body, db) {
  const c = body?.customer || {};
  const customer = {
    name: text(c.name, 100, { required: true }),
    phone: text(c.phone, 30, { required: true }),
    email: text(c.email, 150),
    address: text(c.address, 300),
    city: text(c.city, 100),
    notes: text(c.notes, 1000),
    paymentMethod: PAYMENT_METHODS.includes(c.paymentMethod) ? c.paymentMethod : 'whatsapp',
  };

  const rawItems = body?.items;
  if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > MAX_ITEMS) {
    throw new ValidationError('El pedido no tiene productos válidos.');
  }

  const products = db.collection('products');
  const items = [];
  for (const raw of rawItems) {
    const productId = raw?.product?.id;
    const quantity = Number(raw?.quantity);
    if (typeof productId !== 'string' || productId.length > 100) {
      throw new ValidationError('Producto inválido en el pedido.');
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      throw new ValidationError('Cantidad inválida en el pedido.');
    }

    const product = await products.findOne({
      $and: [idFilter(productId), { status: { $in: ['published', null] } }],
    });
    if (!product || typeof product.price !== 'number') {
      throw new ValidationError('Uno de los productos ya no está disponible. Actualiza la página e inténtalo de nuevo.');
    }

    items.push({
      product: {
        id: product._id.toString(),
        name: product.name,
        price: product.price,
        category: product.category,
      },
      quantity,
      selectedVariant: text(raw.selectedVariant, 100) || undefined,
    });
  }

  const subtotal = round2(items.reduce((sum, i) => sum + i.product.price * i.quantity, 0));
  const shipping = subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : SHIPPING_COST;
  const orderNumber =
    typeof body.orderNumber === 'string' && /^AC-\d{6}$/.test(body.orderNumber)
      ? body.orderNumber
      : generateOrderNumber();

  const now = new Date();
  return {
    orderNumber,
    customer,
    items,
    subtotal,
    shipping,
    total: round2(subtotal + shipping),
    status: 'pending',
    notes: customer.notes,
    createdAt: now,
    updatedAt: now,
  };
}

export default async (req, res) => {
  if (applyCors(req, res, 'GET, POST, PUT, DELETE')) return;

  try {
    // Placing an order is the only public action; everything else is admin-only.
    if (req.method === 'POST') {
      // 5 orders per IP per 10 minutes, plus a site-wide cap of 100 per hour, against bots.
      if (!(await rateLimit(req, res, { scope: 'order', limit: 5, windowSeconds: 600 }))) return;
      if (!(await rateLimit(req, res, { scope: 'order-global', limit: 100, windowSeconds: 3600, perIp: false }))) return;

      const order = await withCollection('orders', async (col, db) => {
        const data = await buildOrder(req.body, db);
        const result = await col.insertOne(data);
        return { _id: result.insertedId, ...data };
      });
      return res.status(201).json(withId(order));
    }

    if (!requireAdmin(req, res)) return;

    if (req.method === 'GET') {
      const orders = await withCollection('orders', (col) =>
        col.find({}).sort({ createdAt: -1 }).toArray()
      );
      return res.status(200).json(orders.map(withId));
    }

    const id = queryString(req, 'id');
    if (!id) return res.status(400).json({ error: 'ID is required' });

    if (req.method === 'PUT') {
      // Admins may change the status and notes; the rest of an order is a fixed record.
      const update = { updatedAt: new Date() };
      if (req.body?.status !== undefined) {
        if (!ORDER_STATUSES.includes(req.body.status)) {
          return res.status(400).json({ error: 'Estado de pedido inválido.' });
        }
        update.status = req.body.status;
      }
      if (req.body?.notes !== undefined) update.notes = text(req.body.notes, 1000);

      const result = await withCollection('orders', (col) =>
        col.findOneAndUpdate(idFilter(id), { $set: update }, { returnDocument: 'after' })
      );
      if (!result) return res.status(404).json({ error: 'Order not found' });
      return res.status(200).json(withId(result));
    }

    if (req.method === 'DELETE') {
      const result = await withCollection('orders', (col) => col.deleteOne(idFilter(id)));
      if (result.deletedCount === 0) return res.status(404).json({ error: 'Order not found' });
      return res.status(200).json({ message: 'Order deleted' });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (error) {
    if (error instanceof ValidationError) return res.status(400).json({ error: error.message });
    return serverError(res, error);
  }
};
