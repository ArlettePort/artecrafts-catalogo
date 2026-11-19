// Genera los valores secretos del acceso de administración.
// Uso:  node scripts/setup-admin.js "TuContraseñaSegura"
// Copia las líneas que imprime en .env.local y en Vercel (Settings → Environment Variables).
import bcrypt from 'bcryptjs';
import crypto from 'crypto';

const password = process.argv[2];
if (!password || password.length < 12) {
  console.error('Uso: node scripts/setup-admin.js "TuContraseñaSegura"  (mínimo 12 caracteres)');
  process.exit(1);
}

const hash = bcrypt.hashSync(password, 12);
const jwtSecret = crypto.randomBytes(48).toString('base64url');

console.log('\nAñade estas variables (en .env.local y en Vercel):\n');
console.log('ADMIN_EMAIL=tu-correo@ejemplo.com   <- cámbialo por el correo con el que entrarás');
console.log(`ADMIN_PASSWORD_HASH=${hash}`);
console.log(`JWT_SECRET=${jwtSecret}`);
console.log('ADMIN_NAME=Tu Nombre   <- opcional, se muestra en el panel\n');
