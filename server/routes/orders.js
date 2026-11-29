import { randomBytes } from 'node:crypto';
import { reply } from '../http.js';
import { saveStore } from '../store.js';
import { requireUser } from '../auth.js';
import { publicOrder } from '../runtime.js';
import { sendOrderNotification, notify } from '../notifications.js';
import { audit } from '../owner.js';
import { validEmail, validMoney, normalizePhone } from '../validation.js';
import { quoteCoupon } from '../coupons.js';
import { ORDER_STAGE_PROGRESS } from '../../src/data/orderStages.js';

function orderReceipt(order) {
  return {
    ok: true,
    reference: order.reference,
    total: order.total,
    payment: { provider: 'manager', mode: 'offline', status: 'pending' },
  };
}
export async function handleOrders({ req, res, method, body, store, route, parts }) {
  if (method === 'GET' && route === 'me/orders') {
    const user = requireUser(req, res, false, store);
    if (!user) return;
    return reply(
      res,
      200,
      store.orders.filter((order) => order.email === user.sub).map(publicOrder),
    );
  }

  if (method === 'PATCH' && parts[0] === 'admin' && parts[1] === 'orders' && parts[2]) {
    const actor = requireUser(req, res, true, store);
    if (!actor) return;
    const order = store.orders.find((item) => item.reference === parts[2]);
    if (!order) return reply(res, 404, { error: 'Заказ не найден' });
    if (!Object.hasOwn(ORDER_STAGE_PROGRESS, body.status))
      return reply(res, 400, { error: 'Неизвестный этап заказа' });
    const statusChanged = order.status !== body.status;
    const updatedAt = new Date().toISOString();
    Object.assign(order, {
      status: body.status,
      progress: ORDER_STAGE_PROGRESS[body.status],
      progressAt: updatedAt,
      updatedAt,
    });
    if (body.status === 'completed' && !order.completedAt) order.completedAt = updatedAt;
    if (statusChanged) audit(store, actor.sub, 'Изменён этап заказа', order.reference, body.status);
    await saveStore(store);
    const orderNotification = statusChanged
      ? await sendOrderNotification(order, body.status)
      : undefined;
    return reply(res, 200, { ...order, orderNotification });
  }
  if (method === 'GET' && parts[0] === 'orders' && parts[1]) {
    const user = requireUser(req, res, false, store);
    if (!user) return;
    const order = store.orders.find(
      (item) => item.reference === parts[1] && (user.role === 'admin' || item.email === user.sub),
    );
    return order
      ? reply(res, 200, user.role === 'admin' ? order : publicOrder(order))
      : reply(res, 404, { error: 'Заказ не найден' });
  }
  if (method === 'GET' && route === 'admin/orders') {
    if (!requireUser(req, res, true, store)) return;
    return reply(res, 200, store.orders);
  }

  if (method === 'POST' && route === 'orders') {
    const user = requireUser(req, res, false, store);
    if (!user) return;
    const idempotencyKey = String(req.headers['idempotency-key'] || '');
    if (idempotencyKey && !/^[A-Za-z0-9-]{16,80}$/.test(idempotencyKey))
      return reply(res, 400, { error: 'Обновите страницу заказа и повторите отправку' });
    const existing =
      idempotencyKey &&
      store.orders.find(
        (order) => order.email === user.sub && order.idempotencyKey === idempotencyKey,
      );
    if (existing) return reply(res, 200, orderReceipt(existing));
    if (body.payment && !['cash', 'manager'].includes(body.payment))
      return reply(res, 400, {
        error: 'Способ оплаты согласуется с менеджером. Онлайн-оплата не подключена.',
      });
    const phone = normalizePhone(body.phone);
    if (!phone) return reply(res, 400, { error: 'Введите 9 цифр телефона после кода +996' });
    const contactEmail = String(body.email || user.sub)
      .trim()
      .toLowerCase();
    if (!validEmail(contactEmail))
      return reply(res, 400, { error: 'Укажите действующий email для связи по заказу' });
    const ids = Array.isArray(body.items) ? body.items.map(Number) : [];
    const items = store.cars.filter((car) => ids.includes(Number(car.id)));
    if (!items.length || items.length !== new Set(ids).size)
      return reply(res, 400, { error: 'Проверьте корзину: один из автомобилей уже недоступен' });
    const reference = `TFA-${randomBytes(6).toString('hex').toUpperCase()}`;
    const createdAt = new Date().toISOString();
    const subtotal = Math.round(items.reduce((sum, car) => sum + Number(car.price), 0) * 100) / 100;
    if (!validMoney(subtotal))
      return reply(res, 400, { error: 'Не удалось рассчитать стоимость. Свяжитесь с менеджером.' });
    let discount = 0;
    let couponCode = '';
    if (body.couponCode) {
      const quote = quoteCoupon(store, body.couponCode, subtotal);
      if (quote.error) return reply(res, 400, { error: quote.error });
      discount = quote.discount;
      couponCode = quote.coupon.code;
      quote.coupon.uses += 1;
    }
    const order = {
      id: randomBytes(12).toString('hex'),
      reference,
      ...(idempotencyKey ? { idempotencyKey } : {}),
      name: String(body.name || user.name)
        .trim()
        .slice(0, 100),
      email: user.sub,
      contactEmail,
      phone,
      items: items.map((car) => ({
        id: car.id,
        name: car.name,
        price: car.price,
        purchaseCost: Number(car.purchaseCost || 0),
      })),
      subtotal,
      discount,
      couponCode,
      total: subtotal - discount,
      payment: body.payment || 'manager',
      fulfillment: 'showroom',
      status: 'confirmed',
      progress: 0,
      progressAt: createdAt,
      createdAt,
      updatedAt: createdAt,
    };
    store.orders.unshift(order);
    await saveStore(store);
    const notifications = await notify(order);
    return reply(res, 201, { ...orderReceipt(order), notifications });
  }
  if (method === 'POST' && route === 'payments') {
    if (!requireUser(req, res, false, store)) return;
    return reply(res, 503, {
      code: 'PAYMENTS_UNAVAILABLE',
      error: 'Онлайн-оплата не подключена. Способ оплаты согласуйте с менеджером.',
    });
  }

  return reply(res, 404, { error: 'API endpoint не найден' });
}
