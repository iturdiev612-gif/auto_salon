import { createHmac, timingSafeEqual, scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { requireSigning, signingSecret } from './runtime.js';
import { reply } from './http.js';
const deriveKey = promisify(scrypt);
// Keep expensive password work off the event loop and compare fixed-length buffers.
export async function hashPassword(password, salt) {
  return (await deriveKey(password, salt, 64)).toString('hex');
}
export async function verifyPassword(password, user) {
  if (!user?.salt || !/^[a-f0-9]{128}$/i.test(user.passwordHash || '')) return false;
  const actual = Buffer.from(await hashPassword(password, user.salt), 'hex');
  return timingSafeEqual(actual, Buffer.from(user.passwordHash, 'hex'));
}
export function tokenFor(user) {
  requireSigning();
  const encode = (value) => Buffer.from(value).toString('base64url');
  const now = Date.now();
  const unsigned = `${encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${encode(JSON.stringify({ sub: user.email, name: user.name, role: user.role, iat: now, exp: now + 7 * 86400000 }))}`;
  const signature = createHmac('sha256', signingSecret()).update(unsigned).digest('base64url');
  return `${unsigned}.${signature}`;
}
export function userFromToken(req) {
  try {
    const authorization = req.headers.authorization || '';
    const cookie = (req.headers.cookie || '')
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith('tfa_token='))
      ?.slice(10);
    const token = authorization.startsWith('Bearer ')
      ? authorization.slice(7)
      : decodeURIComponent(cookie || '');
    const segments = token.split('.');
    if (segments.length !== 3) return null;
    const [header, payload, signature] = segments;
    const metadata = JSON.parse(Buffer.from(header, 'base64url').toString());
    if (metadata.alg !== 'HS256' || metadata.typ !== 'JWT') return null;
    const unsigned = `${header}.${payload}`;
    const expected = createHmac('sha256', signingSecret()).update(unsigned).digest();
    const actual = Buffer.from(signature, 'base64url');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
    const user = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return typeof user.sub === 'string' &&
      Number.isFinite(user.iat) &&
      Number.isFinite(user.exp) &&
      user.exp > Date.now() &&
      user.iat <= Date.now()
      ? user
      : null;
  } catch {
    return null;
  }
}
export function requireUser(req, res, admin = false, store) {
  requireSigning();
  const claims = userFromToken(req);
  const storedUser = claims && store?.users.find((item) => item.email === claims.sub);
  if (
    storedUser?.passwordChangedAt &&
    Number(claims.iat || 0) < Number(storedUser.passwordChangedAt)
  ) {
    reply(res, 401, { error: 'Пароль изменён. Войдите снова.' });
    return null;
  }
  const user = storedUser
    ? { ...claims, role: effectiveRole(storedUser), name: storedUser.name }
    : null;
  if (!user) {
    reply(res, 401, { error: 'Нужно войти в аккаунт' });
    return null;
  }
  if (
    admin &&
    (user.role !== 'admin' ||
      user.sub !==
        String(process.env.ADMIN_EMAIL || '')
          .trim()
          .toLowerCase())
  ) {
    reply(res, 403, { error: 'Доступ только для администратора' });
    return null;
  }
  return user;
}
export function effectiveRole(user) {
  return user.role === 'admin' &&
    user.email ===
      String(process.env.ADMIN_EMAIL || '')
        .trim()
        .toLowerCase()
    ? 'admin'
    : 'user';
}
export function sendCookie(res, token) {
  res.setHeader(
    'Set-Cookie',
    `tfa_token=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`,
  );
}
