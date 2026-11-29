import { randomBytes } from 'node:crypto';
import { reply } from '../http.js';
import { saveStore } from '../store.js';
import { requireUser } from '../auth.js';
import { mailConfigured } from '../mail.js';
import { audit, ownerProfile } from '../owner.js';
import { validDate, validMoney, normalizePhone } from '../validation.js';
import { ownerFinance } from '../finance.js';
import { quoteCoupon } from '../coupons.js';

export async function handleOwner({ req, res, method, body, store, route, parts }) {
  if (route === 'admin/owner' && ['GET', 'PATCH'].includes(method)) {
    const actor = requireUser(req, res, true, store);
    if (!actor) return;
    const owner = store.users.find((item) => item.email === actor.sub);
    if (method === 'PATCH') {
      const name = String(body.name || '')
        .trim()
        .slice(0, 100);
      const phone = body.phone ? normalizePhone(body.phone) : '';
      if (!name || (body.phone && !phone))
        return reply(res, 400, { error: 'Укажите имя и корректный телефон владельца' });
      Object.assign(owner, {
        name,
        phone,
        company: String(body.company || '')
          .trim()
          .slice(0, 120),
        position: String(body.position || '')
          .trim()
          .slice(0, 80),
      });
      audit(store, actor.sub, 'Обновлён профиль владельца', 'profile');
      await saveStore(store);
    }
    const pending = store.orders.filter(
      (item) => !['completed', 'delivered'].includes(item.status),
    );
    return reply(res, 200, {
      profile: ownerProfile(owner),
      activity: store.ownerActivity.slice(0, 20),
      private: {
        awaitingApproval: store.bookings.filter((item) =>
          ['new', 'contacted'].includes(item.status),
        ).length,
        approved: store.bookings.filter((item) => item.status === 'approved').length,
        rejected: store.bookings.filter((item) => item.status === 'rejected').length,
        pipelineOrders: pending.length,
        pipelineValue: pending.reduce((sum, item) => sum + Number(item.total || 0), 0),
        missingCosts: store.cars.filter((item) => !(Number(item.purchaseCost) > 0)).length,
      },
      notifications: {
        email: mailConfigured(),
        telegram: Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID),
      },
    });
  }
  if (method === 'GET' && route === 'admin/stats') {
    if (!requireUser(req, res, true, store)) return;
    const byBrand = [
      ...new Set(store.cars.map((car) => String(car.brand || '').trim()).filter(Boolean)),
    ]
      .sort((a, b) => a.localeCompare(b))
      .map((brand) => ({ brand, total: store.cars.filter((car) => car.brand === brand).length }));
    return reply(res, 200, {
      cars: store.cars.length,
      users: store.users.length,
      orders: store.orders.length,
      inventoryCost: store.cars.reduce((sum, car) => sum + Number(car.purchaseCost || 0), 0),
      byBrand,
      ...ownerFinance(store),
    });
  }
  if (method === 'GET' && route === 'admin/expenses') {
    if (!requireUser(req, res, true, store)) return;
    return reply(
      res,
      200,
      store.expenses.slice().sort((a, b) => b.date.localeCompare(a.date)),
    );
  }
  if (method === 'POST' && route === 'admin/expenses') {
    const actor = requireUser(req, res, true, store);
    if (!actor) return;
    const amount = Number(body.amount);
    const date = String(body.date || '').slice(0, 10);
    if (!validMoney(amount) || !validDate(date) || !String(body.description || '').trim())
      return reply(res, 400, {
        error: 'Укажите описание, действительную дату и сумму расхода больше нуля',
      });
    const expense = {
      id: randomBytes(8).toString('hex'),
      description: String(body.description).trim().slice(0, 120),
      category: String(body.category || 'other').slice(0, 40),
      date,
      amount: Math.round(amount * 100) / 100,
      createdAt: new Date().toISOString(),
    };
    store.expenses.push(expense);
    audit(
      store,
      actor.sub,
      'Добавлен расход',
      expense.id,
      `${expense.description} · $${expense.amount}`,
    );
    await saveStore(store);
    return reply(res, 201, expense);
  }
  if (method === 'GET' && route === 'admin/coupons') {
    if (!requireUser(req, res, true, store)) return;
    return reply(
      res,
      200,
      store.coupons.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    );
  }
  if (method === 'POST' && route === 'admin/coupons') {
    if (!requireUser(req, res, true, store)) return;
    const code = String(body.code || '')
      .trim()
      .toUpperCase();
    const type = body.type === 'fixed' ? 'fixed' : 'percent';
    const value = Number(body.value);
    const usageLimit = body.usageLimit ? Number(body.usageLimit) : null;
    if (!/^[A-Z0-9-]{3,24}$/.test(code) || store.coupons.some((item) => item.code === code))
      return reply(res, 400, {
        error: 'Введите уникальный код из 3–24 латинских букв, цифр или дефисов',
      });
    if (!validMoney(value) || (type === 'percent' && value > 90))
      return reply(res, 400, {
        error: 'Скидка должна быть положительной; процент не может превышать 90%',
      });
    if (usageLimit !== null && (!Number.isSafeInteger(usageLimit) || usageLimit < 1))
      return reply(res, 400, { error: 'Лимит использований должен быть целым числом больше нуля' });
    if (
      (body.startsAt && !validDate(body.startsAt)) ||
      (body.expiresAt && !validDate(body.expiresAt)) ||
      (body.startsAt && body.expiresAt && body.startsAt > body.expiresAt)
    )
      return reply(res, 400, { error: 'Проверьте даты действия купона' });
    const coupon = {
      id: randomBytes(8).toString('hex'),
      code,
      type,
      value: Math.round(value * 100) / 100,
      usageLimit,
      uses: 0,
      startsAt: String(body.startsAt || '').slice(0, 10),
      expiresAt: String(body.expiresAt || '').slice(0, 10),
      active: true,
      createdAt: new Date().toISOString(),
    };
    store.coupons.push(coupon);
    await saveStore(store);
    return reply(res, 201, coupon);
  }
  if (method === 'PATCH' && parts[0] === 'admin' && parts[1] === 'coupons' && parts[2]) {
    if (!requireUser(req, res, true, store)) return;
    const coupon = store.coupons.find(
      (item) => item.code === decodeURIComponent(parts[2]).toUpperCase(),
    );
    if (!coupon) return reply(res, 404, { error: 'Купон не найден' });
    coupon.active = Boolean(body.active);
    await saveStore(store);
    return reply(res, 200, coupon);
  }
  if (method === 'POST' && route === 'coupons/validate') {
    const ids = Array.isArray(body.items) ? body.items.map(Number) : [];
    const items = store.cars.filter((car) => ids.includes(Number(car.id)));
    if (!items.length) return reply(res, 400, { error: 'Корзина пуста' });
    const subtotal =
      Math.round(items.reduce((sum, car) => sum + Number(car.price || 0), 0) * 100) / 100;
    if (!validMoney(subtotal))
      return reply(res, 400, { error: 'Не удалось рассчитать стоимость. Свяжитесь с менеджером.' });
    const result = quoteCoupon(store, body.code, subtotal);
    if (result.error) return reply(res, 400, { error: result.error });
    return reply(res, 200, {
      code: result.coupon.code,
      discount: result.discount,
      total: subtotal - result.discount,
    });
  }

  return reply(res, 404, { error: 'API endpoint не найден' });
}
