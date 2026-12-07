// API entry point: transport checks, shared limits, then domain-specific handlers.
import { ServiceError, runtimeStatus, requireSigning } from '../server/runtime.js';
import { getStore, hasLocalStore, redisCommand, usesSampleCatalog } from '../server/store.js';
export { setLocalStoreAdapter } from '../server/store.js';
import { effectiveRole } from '../server/auth.js';
import { mailConfigured } from '../server/mail.js';
import { enforceRateLimit } from '../server/rateLimit.js';
import { reply, isSameOrigin } from '../server/http.js';
import { handleOAuth } from '../server/oauth.js';
import { handleAuth } from '../server/routes/auth.js';
import { handleCatalog } from '../server/routes/catalog.js';
import { handleOrders } from '../server/routes/orders.js';
import { handleInquiries } from '../server/routes/inquiries.js';
import { handleOwner } from '../server/routes/owner.js';
let mutationQueue = Promise.resolve();
export default async function handler(req, res) {
  if ((req.method || 'GET') === 'GET') return handleRequest(req, res);
  const task = mutationQueue.then(() => handleRequest(req, res));
  mutationQueue = task.catch(() => {});
  return task;
}
async function handleRequest(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  let url;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch {
    return reply(res, 400, { error: 'Некорректный URL' });
  }
  const route = String(
    url.searchParams.get('path') || url.pathname.replace(/^\/api\/?/, ''),
  ).replace(/^\/+|\/+$/g, '');
  const parts = route.split('/').filter(Boolean);
  const method = req.method || 'GET';
  const body = req.body ?? {};
  if (typeof body !== 'object' || body === null || Array.isArray(body) || Buffer.isBuffer(body))
    return reply(res, 400, { error: 'Ожидается JSON-объект' });

  try {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!['GET', 'HEAD'].includes(method) && !isSameOrigin(req))
      return reply(res, 403, {
        error: 'Запрос с другого сайта отклонён. Откройте форму на сайте автосалона.',
      });
    await enforceRateLimit(req, route, redisCommand);
    if (method === 'GET' && route === 'health') {
      const status = runtimeStatus();
      let storage = hasLocalStore() || status.storage;
      let ownerReady = false;
      if (storage) {
        try {
          const saved = await getStore();
          ownerReady = status.owner && saved.users.some((user) => effectiveRole(user) === 'admin');
        } catch {
          storage = false;
        }
      }
      return reply(res, 200, {
        ready: storage && status.signing && ownerReady,
        catalog: storage || usesSampleCatalog(),
        catalogSource: storage ? 'inventory' : usesSampleCatalog() ? 'sample' : 'unavailable',
        inquiries: storage,
        accounts: storage && status.signing,
        owner: storage && ownerReady,
        passwordReset: storage && status.signing && mailConfigured(),
      });
    }
    if (method === 'POST' && route === 'auth/logout') {
      res.setHeader(
        'Set-Cookie',
        'tfa_token=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' +
          (process.env.NODE_ENV === 'production' ? '; Secure' : ''),
      );
      return reply(res, 200, { ok: true });
    }
    if ((route.startsWith('auth') && route !== 'auth/logout') || route.startsWith('oauth/'))
      requireSigning();
    if (body.password && (typeof body.password !== 'string' || body.password.length > 128))
      return reply(res, 400, { error: 'Пароль должен содержать не более 128 символов' });
    if (method === 'GET' && route === 'cars')
      return await handleCatalog({ req, res, method, body, route, parts });
    const store = await getStore();
    const context = { req, res, method, body, store, route, parts };
    if (route === 'auth' || route.startsWith('auth/') || route === 'me')
      return await handleAuth(context);
    if (['cars', 'admin/cars', 'reviews'].includes(route) || parts[0] === 'cars')
      return await handleCatalog(context);
    if (
      ['orders', 'me/orders', 'admin/orders', 'payments'].includes(route) ||
      parts[0] === 'orders' ||
      (parts[0] === 'admin' && parts[1] === 'orders')
    )
      return await handleOrders(context);
    if (
      ['contact', 'bookings', 'me/bookings', 'admin/bookings'].includes(route) ||
      (parts[0] === 'admin' && parts[1] === 'bookings')
    )
      return await handleInquiries(context);
    if (
      [
        'admin/owner',
        'admin/stats',
        'admin/expenses',
        'admin/coupons',
        'coupons/validate',
      ].includes(route) ||
      (parts[0] === 'admin' && parts[1] === 'coupons')
    )
      return await handleOwner(context);
    const oauthRoute = route.match(/^oauth\/(google|github)(\/callback)?$/);
    if (method === 'GET' && oauthRoute)
      return await handleOAuth(
        req,
        res,
        oauthRoute[1],
        Boolean(oauthRoute[2]),
        Object.fromEntries(url.searchParams),
      );
    return reply(res, 404, { error: 'API endpoint не найден' });
  } catch (error) {
    if (!(error instanceof ServiceError) || error.status >= 500)
      console.error('API error', {
        code: error instanceof ServiceError ? error.code : 'INTERNAL_ERROR',
      });
    return reply(res, error instanceof ServiceError ? error.status : 500, {
      code: error.code || 'INTERNAL_ERROR',
      error:
        error instanceof ServiceError
          ? error.message
          : 'Не удалось выполнить действие. Попробуйте позже или свяжитесь с автосалоном.',
    });
  }
}
