import { randomBytes } from 'node:crypto';
import { reply } from '../http.js';
import { getCatalog, saveStore, usesSampleCatalog } from '../store.js';
import { requireUser } from '../auth.js';
import { publicCar } from '../runtime.js';
import { validMoney, validImage } from '../validation.js';
import { editableCarFields } from '../inventory.js';

export async function handleCatalog({ req, res, method, body, store, route, parts }) {
  if (method === 'GET' && route === 'cars') {
    const cars = await getCatalog();
    res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=300');
    res.setHeader('X-Catalog-Source', usesSampleCatalog() ? 'sample' : 'inventory');
    return reply(res, 200, cars.map(publicCar));
  }
  if (method === 'GET' && route === 'admin/cars') {
    if (!requireUser(req, res, true, store)) return;
    return reply(res, 200, store.cars);
  }
  if (method === 'GET' && route === 'reviews') return reply(res, 200, store.reviews);

  if (method === 'POST' && route === 'cars') {
    if (!requireUser(req, res, true, store)) return;
    const brand = String(body.brand || '')
      .trim()
      .slice(0, 80);
    const model = String(body.model || '')
      .trim()
      .slice(0, 100);
    const price = Number(body.price);
    const year = Number(body.year);
    const purchaseCost = Number(body.purchaseCost);
    if (
      !brand ||
      !model ||
      !validMoney(price) ||
      !Number.isInteger(year) ||
      year < 1886 ||
      year > new Date().getFullYear() + 2 ||
      !validMoney(purchaseCost, true)
    )
      return reply(res, 400, {
        error: 'Укажите марку, модель, корректный год, цену и закупочную стоимость автомобиля',
      });
    if (
      (body.image && !validImage(body.image)) ||
      (body.images !== undefined &&
        (!Array.isArray(body.images) || body.images.length > 20 || !body.images.every(validImage)))
    )
      return reply(res, 400, {
        error: 'Укажите корректные HTTP(S)-ссылки или локальные пути к фото',
      });
    const car = {
      ...editableCarFields(body),
      brand,
      model,
      year,
      price,
      purchaseCost,
      priceHistory: [],
      id: store.cars.reduce(
        (latest, item) => Math.max(latest, Number(item.id) + 1 || 0),
        Date.now(),
      ),
      name: `${brand} ${model}`,
      rating: 5,
      reviews: 0,
      badge: String(body.badge || 'Новинка').slice(0, 80),
      description: String(body.description || 'Новый автомобиль в каталоге The Family Auto.').slice(
        0,
        4000,
      ),
    };
    store.cars.unshift(car);
    await saveStore(store);
    return reply(res, 201, car);
  }
  if ((method === 'PUT' || method === 'DELETE') && parts[0] === 'cars' && parts[1]) {
    if (!requireUser(req, res, true, store)) return;
    const index = store.cars.findIndex((car) => String(car.id) === parts[1]);
    if (index < 0) return reply(res, 404, { error: 'Автомобиль не найден' });
    if (method === 'DELETE') {
      store.cars.splice(index, 1);
      await saveStore(store);
      return reply(res, 200, { ok: true });
    }
    const previous = store.cars[index];
    const updated = {
      ...previous,
      ...editableCarFields(body),
      purchaseCost: Math.max(0, Number(body.purchaseCost ?? previous.purchaseCost) || 0),
      id: previous.id,
      name: `${body.brand || previous.brand} ${body.model || previous.model}`,
    };
    const price = Number(updated.price),
      year = Number(updated.year),
      cost = Number(body.purchaseCost ?? previous.purchaseCost ?? 0);
    if (
      !String(updated.brand || '').trim() ||
      !String(updated.model || '').trim() ||
      !validMoney(price) ||
      !Number.isInteger(year) ||
      year < 1886 ||
      year > new Date().getFullYear() + 2 ||
      !validMoney(cost, true)
    )
      return reply(res, 400, {
        error: 'Проверьте марку, модель, год, цену и закупочную стоимость автомобиля',
      });
    if (
      (body.image && !validImage(body.image)) ||
      (body.images !== undefined &&
        (!Array.isArray(body.images) || body.images.length > 20 || !body.images.every(validImage)))
    )
      return reply(res, 400, {
        error: 'Укажите корректные HTTP(S)-ссылки или локальные пути к фото',
      });
    Object.assign(updated, {
      brand: String(updated.brand).trim().slice(0, 80),
      model: String(updated.model).trim().slice(0, 100),
      price,
      year,
      purchaseCost: cost,
    });
    updated.name = `${updated.brand} ${updated.model}`;
    if (Number(updated.price) !== Number(previous.price))
      updated.priceHistory = [
        ...(previous.priceHistory || []),
        { price: Number(previous.price), date: new Date().toISOString().slice(0, 10) },
      ].slice(-12);
    store.cars[index] = updated;
    await saveStore(store);
    return reply(res, 200, store.cars[index]);
  }
  if (method === 'POST' && route === 'reviews') {
    if (!String(body.name || '').trim() || !String(body.text || '').trim())
      return reply(res, 400, { error: 'Укажите имя и текст отзыва' });
    const review = {
      name: String(body.name).trim().slice(0, 100),
      text: String(body.text).trim().slice(0, 3000),
      id: randomBytes(12).toString('hex'),
      rating: Math.max(1, Math.min(5, Math.round(Number(body.rating) || 5))),
      createdAt: new Date().toISOString(),
    };
    store.reviews.unshift(review);
    await saveStore(store);
    return reply(res, 201, review);
  }

  return reply(res, 404, { error: 'API endpoint не найден' });
}
