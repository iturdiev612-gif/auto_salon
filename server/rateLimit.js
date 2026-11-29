import { createHash } from 'node:crypto';
import { ServiceError, storeCredentials } from './runtime.js';

const localCounters = new Map();
const MAX_LOCAL_COUNTERS = 10000;

// Vercel overwrites x-forwarded-for. Counters expire and are shared by function instances.
export async function enforceRateLimit(req, route, command) {
  if (process.env.NODE_ENV !== 'production' || !['POST', 'GET'].includes(req.method)) return;
  const auth = route === 'auth' || route.startsWith('auth/') || route.startsWith('oauth/');
  const lead = ['contact', 'bookings', 'reviews'].includes(route);
  if (req.method === 'GET' && !route.startsWith('oauth/')) return;
  if (!auth && !lead) return;
  const seconds = auth ? 900 : 600;
  const limit = auth ? 30 : route === 'reviews' ? 5 : 20;
  // Only Vercel's overwritten header is trusted. A direct server uses the socket peer.
  const ip =
    process.env.VERCEL === '1'
      ? String(req.headers['x-forwarded-for'] || 'unknown')
          .split(',')[0]
          .trim()
      : String(req.socket?.remoteAddress || 'unknown');
  const identifier = createHash('sha256').update(ip).digest('hex').slice(0, 32);
  const key = `tfa:limit:${route}:${identifier}`;
  const script =
    "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n";
  try {
    let count;
    if (process.env.VERCEL === '1' || storeCredentials().url) {
      count = await command(['EVAL', script, '1', key, String(seconds)]);
      if (!Number.isSafeInteger(Number(count)) || Number(count) < 1)
        throw new Error('Invalid rate counter');
    } else {
      const now = Date.now();
      for (const [entryKey, entry] of localCounters)
        if (entry.expiresAt <= now) localCounters.delete(entryKey);
      let entry = localCounters.get(key);
      if (!entry) {
        if (localCounters.size >= MAX_LOCAL_COUNTERS)
          throw new ServiceError(
            'RATE_LIMITED',
            'Сервис занят. Попробуйте через несколько минут.',
            429,
          );
        entry = { count: 0, expiresAt: now + seconds * 1000 };
        localCounters.set(key, entry);
      }
      count = ++entry.count;
    }
    if (Number(count) > limit)
      throw new ServiceError(
        'RATE_LIMITED',
        'Слишком много попыток. Подождите несколько минут и попробуйте снова.',
        429,
      );
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw new ServiceError('STORAGE_UNAVAILABLE', 'Сервис временно недоступен. Попробуйте позже.');
  }
}
