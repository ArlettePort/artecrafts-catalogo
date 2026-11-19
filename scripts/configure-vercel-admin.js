// Configura el acceso de administración en Vercel (producción) y en .env.local.
// Uso (desde la carpeta del proyecto):  node scripts/configure-vercel-admin.js
// Pide el correo y la contraseña en la terminal; la contraseña no se muestra ni se guarda,
// solo su hash bcrypt. También genera un JWT_SECRET nuevo.
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import fs from 'fs';
import readline from 'readline';
import { spawnSync } from 'child_process';

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      rl._writeToOutput = (s) => {
        if (s.includes(question)) rl.output.write(s);
        else if (s === '\r\n' || s === '\n') rl.output.write(s);
        else rl.output.write('*');
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer);
    });
  });
}

function setVercelEnv(name, value) {
  // Remove the old value if there is one (ignore "not found"), then add the new one via stdin.
  spawnSync('vercel', ['env', 'rm', name, 'production', '-y'], { shell: true, encoding: 'utf8' });
  const r = spawnSync('vercel', ['env', 'add', name, 'production'], {
    shell: true,
    encoding: 'utf8',
    input: value,
  });
  if (r.status !== 0) {
    console.error(`❌ No se pudo guardar ${name} en Vercel:\n${r.stderr || r.stdout}`);
    process.exit(1);
  }
  console.log(`✅ ${name} guardada en Vercel`);
}

function setLocalEnv(vars) {
  const file = '.env.local';
  let text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  for (const [name, value] of Object.entries(vars)) {
    const line = `${name}=${value}`;
    const re = new RegExp(`^${name}=.*$`, 'm');
    text = re.test(text) ? text.replace(re, () => line) : `${text.trimEnd()}\n${line}\n`;
  }
  fs.writeFileSync(file, text);
  console.log('✅ .env.local actualizado');
}

const email = (await ask('Correo con el que entrarás al panel: ')).trim().toLowerCase();
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error('❌ Correo no válido.');
  process.exit(1);
}
const name = (await ask('Tu nombre (se muestra en el panel): ')).trim() || 'Administradora';

const password = await ask('Contraseña nueva (mínimo 12 caracteres): ', { hidden: true });
if (password.length < 12) {
  console.error('❌ La contraseña debe tener al menos 12 caracteres.');
  process.exit(1);
}
const confirm = await ask('Repite la contraseña: ', { hidden: true });
if (password !== confirm) {
  console.error('❌ Las contraseñas no coinciden.');
  process.exit(1);
}

console.log('\nGuardando...');
const hash = bcrypt.hashSync(password, 12);
const jwtSecret = crypto.randomBytes(48).toString('base64url');

setVercelEnv('ADMIN_EMAIL', email);
setVercelEnv('ADMIN_NAME', name);
setVercelEnv('ADMIN_PASSWORD_HASH', hash);
setVercelEnv('JWT_SECRET', jwtSecret);
setLocalEnv({ ADMIN_EMAIL: email, ADMIN_NAME: name, ADMIN_PASSWORD_HASH: hash, JWT_SECRET: jwtSecret });

console.log('\n🎉 Listo. Ahora falta publicar (vercel --prod).');
