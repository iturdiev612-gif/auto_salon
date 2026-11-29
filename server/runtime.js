import { randomBytes } from 'node:crypto';
import { validEmail } from './validation.js';
const developmentSigningSecret = randomBytes(48).toString('hex');

export function signingSecret() {
  requireSigning();
  return process.env.JWT_SECRET || developmentSigningSecret;
}

export class ServiceError extends Error {
  constructor(code, message, status = 503) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function storeCredentials() {
  const pairs = [
    [process.env.TFA_STORE_URL, process.env.TFA_STORE_TOKEN],
    [process.env.UPSTASH_REDIS_REST_URL, process.env.UPSTASH_REDIS_REST_TOKEN],
    [process.env.KV_REST_API_URL, process.env.KV_REST_API_TOKEN],
  ];
  const [url, token] = pairs.find(([url, token]) => url && token) || [];
  return { url, token };
}

export function runtimeStatus() {
  const production = process.env.NODE_ENV === 'production';
  const credentials = storeCredentials();
  const storage = !production || Boolean(credentials.url && credentials.token);
  const signing =
    !production || Boolean(process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32);
  const owner =
    signing &&
    validEmail(
      String(process.env.ADMIN_EMAIL || '')
        .trim()
        .toLowerCase(),
    );
  return { storage, signing, owner };
}

export function requireSigning() {
  if (!runtimeStatus().signing) {
    throw new ServiceError(
      'ACCOUNT_UNAVAILABLE',
      'Вход и регистрация временно недоступны. Попробуйте позже или свяжитесь с автосалоном.',
    );
  }
}

export function publicCar(car) {
  const fields = [
    'id',
    'name',
    'brand',
    'model',
    'year',
    'price',
    'type',
    'engine',
    'fuel',
    'transmission',
    'color',
    'drive',
    'mileage',
    'image',
    'images',
    'description',
    'badge',
    'rating',
    'reviews',
    'category',
    'isDemo',
    'priceHistory',
  ];
  return Object.fromEntries(
    fields.filter((key) => Object.hasOwn(car, key)).map((key) => [key, car[key]]),
  );
}

export function publicOrder(order) {
  const fields = [
    'id',
    'reference',
    'name',
    'email',
    'contactEmail',
    'phone',
    'subtotal',
    'discount',
    'couponCode',
    'total',
    'payment',
    'status',
    'progress',
    'progressAt',
    'createdAt',
    'updatedAt',
    'completedAt',
  ];
  return {
    ...Object.fromEntries(
      fields.filter((key) => Object.hasOwn(order, key)).map((key) => [key, order[key]]),
    ),
    items: (order.items || []).map(publicCar),
  };
}
