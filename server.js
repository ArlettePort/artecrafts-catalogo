// Servidor local de desarrollo (npm run dev:api).
// Ejecuta exactamente los mismos handlers de /api que usa Vercel en producción,
// así lo que pruebas en local es lo mismo que se publica.
import express from 'express';
import dotenv from 'dotenv';

import auth from './api/auth.js';
import products from './api/products.js';
import categories from './api/categories.js';
import orders from './api/orders.js';
import health from './api/health.js';
import image from './api/image.js';
import settings from './api/settings.js';

dotenv.config({ path: '.env.local' });

if (!process.env.MONGODB_URI) {
  console.error('❌ Error: MONGODB_URI no está definida en .env.local');
  process.exit(1);
}

const app = express();
const PORT = 3000;

// Vercel limits request bodies to 4.5 MB; mirror that locally.
app.use(express.json({ limit: '4.5mb' }));

const wrap = (handler) => (req, res) =>
  Promise.resolve(handler(req, res)).catch((error) => {
    console.error(error);
    if (!res.headersSent) res.status(500).json({ error: 'Error interno del servidor' });
  });

app.all('/api/auth', wrap(auth));
app.all('/api/products', wrap(products));
app.all('/api/categories', wrap(categories));
app.all('/api/orders', wrap(orders));
app.all('/api/health', wrap(health));
app.all('/api/image', wrap(image));
app.all('/api/settings', wrap(settings));

app.listen(PORT, () => {
  console.log(`\n✅ API local en http://localhost:${PORT}`);
  if (!process.env.ADMIN_PASSWORD_HASH || !process.env.JWT_SECRET) {
    console.log('⚠️  Falta ADMIN_PASSWORD_HASH o JWT_SECRET en .env.local: el login no funcionará.');
    console.log('   Ejecuta: node scripts/setup-admin.js "TuContraseña"\n');
  }
});
