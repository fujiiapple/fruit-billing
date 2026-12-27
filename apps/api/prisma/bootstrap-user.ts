import '../src/env.ts';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { createDatabase } from '../src/db.ts';
import { hashPassword, isEmailValid, MIN_PASSWORD_LENGTH, normalizeEmail, type UserRole } from '../src/auth.ts';

async function promptHidden(label: string): Promise<string> {
  let muted = false;
  const output = new Writable({
    write(chunk, _encoding, callback) {
      if (!muted) process.stdout.write(chunk);
      callback();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  try {
    process.stdout.write(label);
    muted = true;
    const answer = await rl.question('');
    process.stdout.write('\n');
    return answer;
  } finally {
    rl.close();
  }
}

async function promptText(label: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(label)).trim();
  } finally {
    rl.close();
  }
}

const emailRaw = process.env.ADMIN_EMAIL || (process.stdin.isTTY ? await promptText('Email: ') : '');
const name = (process.env.ADMIN_NAME || '').trim().slice(0, 150) || (process.stdin.isTTY ? (await promptText('Name (optional): ')).slice(0, 150) : '');
const cliRole = process.argv.includes('--admin') ? 'admin' : '';
const roleRaw = (cliRole || process.env.ADMIN_ROLE || (process.stdin.isTTY ? await promptText('Role (admin/user) [user]: ') : 'user')).trim().toLowerCase() || 'user';
const password = process.env.ADMIN_PASSWORD || (process.stdin.isTTY ? await promptHidden(`Password (min ${MIN_PASSWORD_LENGTH} chars): `) : '');

const email = normalizeEmail(emailRaw);
if (!isEmailValid(email)) {
  console.error('Provide a valid email address (via ADMIN_EMAIL or interactive prompt).');
  process.exit(1);
}
if (roleRaw !== 'user' && roleRaw !== 'admin') {
  console.error('Role must be either "user" or "admin".');
  process.exit(1);
}
const role: UserRole = roleRaw;
if (password.length < MIN_PASSWORD_LENGTH || password.length > 200) {
  console.error(`Password must be between ${MIN_PASSWORD_LENGTH} and 200 characters (via ADMIN_PASSWORD or interactive prompt).`);
  process.exit(1);
}

const passwordHash = await hashPassword(password);
const { prisma, disconnect } = createDatabase();
try {
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  const user = await prisma.user.upsert({
    where: { email },
    update: { passwordHash, role, active: true, ...(name ? { name } : {}) },
    create: { email, name: name || email.split('@')[0], role, passwordHash, active: true },
    select: { id: true, email: true, name: true, role: true },
  });
  if (existing) {
    await prisma.session.deleteMany({ where: { userId: user.id } });
    console.log(`Updated ${user.role} account ${user.email} and revoked existing sessions.`);
  } else {
    console.log(`Created bootstrapped ${user.role} account ${user.email} (${user.name}).`);
  }
} finally {
  await disconnect();
}
