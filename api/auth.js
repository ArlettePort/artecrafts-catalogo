import bcrypt from 'bcryptjs';
import { applyCors, rateLimit, serverError, signAdminToken } from '../lib/apiHelpers.js';

// Used when the email is wrong, so a failed login takes the same time either way.
const DUMMY_HASH = '$2b$12$PeiGmCAKThWGMBjBfEsn4OBINMb61xDzytKGxIbBJbnFW2P3iDnHG';

export default async (req, res) => {
  if (applyCors(req, res, 'POST')) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const passwordHash = process.env.ADMIN_PASSWORD_HASH || '';
    if (!adminEmail || !passwordHash || !process.env.JWT_SECRET) {
      console.error('Auth not configured: set ADMIN_EMAIL, ADMIN_PASSWORD_HASH and JWT_SECRET');
      return res.status(500).json({ error: 'El acceso de administración no está configurado en el servidor.' });
    }

    // 10 login attempts per IP every 15 minutes: stops password guessing.
    if (!(await rateLimit(req, res, { scope: 'login', limit: 10, windowSeconds: 900 }))) return;

    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' || email.length > 200 || password.length > 200) {
      return res.status(400).json({ error: 'Datos de acceso inválidos.' });
    }

    const emailOk = email.trim().toLowerCase() === adminEmail;
    const passwordOk = await bcrypt.compare(password, emailOk ? passwordHash : DUMMY_HASH);

    if (!emailOk || !passwordOk) {
      return res.status(401).json({ error: 'Credenciales inválidas. Verifica tu correo y contraseña.' });
    }

    return res.status(200).json({
      token: signAdminToken(adminEmail),
      user: {
        id: 'admin-01',
        name: process.env.ADMIN_NAME || 'Administradora',
        email: adminEmail,
        role: 'admin',
      },
    });
  } catch (error) {
    return serverError(res, error);
  }
};
