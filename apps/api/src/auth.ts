import { createHash, randomBytes } from 'node:crypto';
import type { PrismaClient } from './generated/prisma/client.ts';
import { HttpError } from './validation.ts';

export const SESSION_COOKIE_NAME = 'fruit_session';
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
export const MIN_PASSWORD_LENGTH = 10;
const LAST_USED_REFRESH_MS = 15 * 60 * 1000;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_EMAIL_IP = 10;
const RATE_MAX_IP = 30;
const RATE_MAX_KEYS = 5000;

export type UserRole = 'user' | 'admin';

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
};

export type SessionContext = {
  sessionId: string;
  user: AuthUser;
  tokenHash: string;
  expiresAt: string;
};

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isEmailValid(email: string): boolean {
  return email.length >= 3 && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function hashPassword(password: string): Promise<string> {
  return Bun.password.hash(password, {
    algorithm: 'argon2id',
    memoryCost: 65536,
    timeCost: 2,
  });
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  try {
    return await Bun.password.verify(password, hash);
  } catch {
    return false;
  }
}

export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function extractSessionToken(request: Request): { token: string; source: 'bearer' | 'cookie' } | null {
  const authHeader = request.headers.get('authorization');
  if (authHeader) {
    const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
    if (match && match[1].length >= 20 && match[1].length <= 256) {
      return { token: match[1], source: 'bearer' };
    }
    return null;
  }
  const cookieHeader = request.headers.get('cookie');
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    if (key !== SESSION_COOKIE_NAME) continue;
    const raw = part.slice(idx + 1).trim();
    try {
      const value = decodeURIComponent(raw);
      if (value.length >= 20 && value.length <= 256) {
        return { token: value, source: 'cookie' };
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function isSecureRequest(request: Request): boolean {
  const proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  if (proto === 'https') return true;
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return process.env.NODE_ENV === 'production';
  }
}

export function buildSessionCookie(token: string, secure: boolean, maxAge = SESSION_TTL_SECONDS): string {
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ];
  if (secure) attrs.push('Secure');
  return attrs.join('; ');
}

export function buildClearSessionCookie(secure: boolean): string {
  return buildSessionCookie('', secure, 0);
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const realIp = request.headers.get('x-real-ip')?.trim();
  return (forwarded || realIp || 'unknown').slice(0, 64);
}

class LoginRateLimiter {
  private buckets = new Map<string, number[]>();

  private pruneKey(key: string, now: number): number[] {
    const cutoff = now - RATE_WINDOW_MS;
    const list = (this.buckets.get(key) || []).filter(ts => ts > cutoff);
    if (list.length) this.buckets.set(key, list);
    else this.buckets.delete(key);
    return list;
  }

  private ensureCapacity() {
    if (this.buckets.size < RATE_MAX_KEYS) return;
    const firstKey = this.buckets.keys().next().value;
    if (firstKey !== undefined) this.buckets.delete(firstKey);
  }

  check(email: string, ip: string, now: number): number {
    const emailIp = this.pruneKey(`ei:${email}|${ip}`, now);
    const ipOnly = this.pruneKey(`ip:${ip}`, now);
    if (emailIp.length >= RATE_MAX_EMAIL_IP) {
      return Math.ceil((emailIp[0] + RATE_WINDOW_MS - now) / 1000);
    }
    if (ipOnly.length >= RATE_MAX_IP) {
      return Math.ceil((ipOnly[0] + RATE_WINDOW_MS - now) / 1000);
    }
    return 0;
  }

  recordFailure(email: string, ip: string, now: number) {
    for (const key of [`ei:${email}|${ip}`, `ip:${ip}`]) {
      const list = this.pruneKey(key, now);
      if (!this.buckets.has(key)) this.ensureCapacity();
      list.push(now);
      this.buckets.set(key, list);
    }
  }

  clear(email: string, ip: string) {
    this.buckets.delete(`ei:${email}|${ip}`);
  }
}

let dummyHashPromise: Promise<string> | null = null;
function getDummyHash(): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = hashPassword('invalid-dummy-password-for-timing-defense');
  }
  return dummyHashPromise;
}

export class AuthService {
  prisma: PrismaClient;
  now: () => Date;
  private limiter = new LoginRateLimiter();

  constructor(prisma: PrismaClient, now: () => Date = () => new Date()) {
    this.prisma = prisma;
    this.now = now;
  }

  async login(
    emailRaw: string,
    password: string,
    meta: { ip: string; userAgent: string },
  ): Promise<{ token: string; expiresAt: string; user: AuthUser }> {
    const email = normalizeEmail(emailRaw);
    const current = this.now();
    const nowMs = current.getTime();
    const retryAfter = this.limiter.check(email, meta.ip, nowMs);
    if (retryAfter > 0) {
      throw new HttpError(429, `Too many login attempts. Please try again in ${retryAfter} seconds.`);
    }

    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, name: true, role: true, passwordHash: true, active: true },
    });

    const hashToCheck = user?.active ? user.passwordHash : await getDummyHash();
    const valid = await verifyPassword(password, hashToCheck);
    if (!user || !user.active || !valid) {
      this.limiter.recordFailure(email, meta.ip, nowMs);
      throw new HttpError(401, 'Invalid email or password.');
    }

    this.limiter.clear(email, meta.ip);

    // Opportunistically clean up expired sessions on login.
    await this.prisma.session.deleteMany({
      where: { expiresAt: { lte: current } },
    });

    const token = generateSessionToken();
    const tokenHash = hashSessionToken(token);
    const expiresAt = new Date(nowMs + SESSION_TTL_SECONDS * 1000);

    await this.prisma.session.create({
      data: {
        userId: user.id,
        tokenHash,
        userAgent: meta.userAgent.slice(0, 300),
        expiresAt,
        lastUsedAt: current,
      },
    });

    return {
      token,
      expiresAt: expiresAt.toISOString(),
      user: { id: user.id, email: user.email, name: user.name, role: user.role === 'admin' ? 'admin' : 'user' },
    };
  }

  async authenticate(request: Request): Promise<SessionContext | null> {
    const extracted = extractSessionToken(request);
    if (!extracted) return null;

    const tokenHash = hashSessionToken(extracted.token);
    const current = this.now();
    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
      include: {
        user: { select: { id: true, email: true, name: true, role: true, active: true } },
      },
    });

    if (!session || !session.user.active || session.expiresAt <= current) {
      if (session) {
        await this.prisma.session.delete({ where: { id: session.id } }).catch(() => {});
      }
      return null;
    }

    if (current.getTime() - session.lastUsedAt.getTime() > LAST_USED_REFRESH_MS) {
      await this.prisma.session
        .update({
          where: { id: session.id },
          data: { lastUsedAt: current },
        })
        .catch(() => {});
    }

    return {
      sessionId: session.id,
      tokenHash,
      expiresAt: session.expiresAt.toISOString(),
      user: {
        id: session.user.id,
        email: session.user.email,
        name: session.user.name,
        role: session.user.role === 'admin' ? 'admin' : 'user',
      },
    };
  }

  async logout(request: Request): Promise<void> {
    const extracted = extractSessionToken(request);
    if (!extracted) return;
    const tokenHash = hashSessionToken(extracted.token);
    await this.prisma.session.deleteMany({ where: { tokenHash } });
  }

  async changePassword(
    session: SessionContext,
    currentPassword: string,
    newPassword: string,
  ): Promise<{ changed: true }> {
    const user = await this.prisma.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, passwordHash: true, active: true },
    });
    if (!user || !user.active) throw new HttpError(401, 'Please sign in to continue.');

    const valid = await verifyPassword(currentPassword, user.passwordHash);
    if (!valid) throw new HttpError(400, 'Current password is incorrect.');
    if (newPassword === currentPassword) {
      throw new HttpError(400, 'New password must be different from your current password.');
    }

    const passwordHash = await hashPassword(newPassword);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash },
      }),
      // Revoke all other sessions while keeping the current session signed in.
      this.prisma.session.deleteMany({
        where: { userId: user.id, id: { not: session.sessionId } },
      }),
    ]);

    return { changed: true };
  }
}
