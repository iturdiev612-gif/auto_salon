import { seedCars, repairSeedCars, addCatalogSamples } from '../src/data.js';
import { ServiceError, storeCredentials } from './runtime.js';
const STORE_KEY = 'the-family-auto-store-v1';
let memoryStore;
let localStoreAdapter;
export function setLocalStoreAdapter(adapter) {
  localStoreAdapter = adapter;
}
export function hasLocalStore() {
  return Boolean(localStoreAdapter);
}
// Only an unconfigured installation may show samples. A failed configured store
// must stay unavailable rather than replacing the owner's inventory with demos.
export function usesSampleCatalog() {
  return (
    process.env.NODE_ENV === 'production' &&
    !hasLocalStore() &&
    ![
      'TFA_STORE_URL',
      'TFA_STORE_TOKEN',
      'UPSTASH_REDIS_REST_URL',
      'UPSTASH_REDIS_REST_TOKEN',
      'KV_REST_API_URL',
      'KV_REST_API_TOKEN',
    ].some((key) => process.env[key])
  );
}
export async function getCatalog() {
  if (usesSampleCatalog()) return structuredClone(seedCars);
  return (await getStore()).cars;
}
function freshStore() {
  return {
    cars: structuredClone(seedCars),
    reviews: [],
    orders: [],
    bookings: [],
    users: [],
    expenses: [],
    coupons: [],
    resetTokens: [],
    ownerActivity: [],
    _catalogAdditionsVersion: 3,
    _revision: 0,
  };
}
function normalizeStore(store) {
  const cars = repairSeedCars(
    Number(store?._catalogAdditionsVersion || 0) < 3
      ? addCatalogSamples(store?.cars || seedCars)
      : store?.cars || seedCars,
  ).map((car) => {
    if (typeof car.isDemo === 'boolean') return car;
    const sample = seedCars.find(
      (item) => item.id === car.id && item.name === car.name && item.image === car.image,
    );
    return sample ? { ...car, isDemo: true } : car;
  });
  return {
    cars,
    _catalogAdditionsVersion: 3,
    reviews: store?.reviews || [],
    orders: store?.orders || [],
    bookings: store?.bookings || [],
    users: store?.users || [],
    expenses: store?.expenses || [],
    coupons: store?.coupons || [],
    resetTokens: store?.resetTokens || [],
    ownerActivity: store?.ownerActivity || [],
    _revision: Number(store?._revision || 0),
  };
}
export async function redisCommand(command) {
  const { url, token } = storeCredentials();
  if (!url || !token) return null;
  const response = await fetch(url, {
    method: 'POST',
    signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
  });
  if (!response.ok) throw new Error(`Хранилище данных ответило HTTP ${response.status}`);
  const result = await response.json();
  if (result.error) throw new Error('Хранилище отклонило операцию');
  return result.result;
}
export async function getStore() {
  if (localStoreAdapter) return normalizeStore(await localStoreAdapter.read());
  if (storeCredentials().url && storeCredentials().token) {
    try {
      const saved = await redisCommand(['GET', STORE_KEY]);
      if (saved) return normalizeStore(JSON.parse(saved));
      const initial = freshStore();
      const created = await redisCommand(['SET', STORE_KEY, JSON.stringify(initial), 'NX']);
      if (created) return initial;
      return normalizeStore(JSON.parse(await redisCommand(['GET', STORE_KEY])));
    } catch (error) {
      console.error('Persistent store unavailable:', error.message);
      throw new ServiceError(
        'STORAGE_UNAVAILABLE',
        'Сервис временно недоступен. Ваш запрос не сохранён. Попробуйте позже или свяжитесь с автосалоном.',
      );
    }
  }
  if (process.env.NODE_ENV === 'production')
    throw new ServiceError(
      'STORAGE_UNAVAILABLE',
      'Сервис временно недоступен. Ваш запрос не сохранён. Попробуйте позже или свяжитесь с автосалоном.',
    );
  memoryStore ||= freshStore();
  memoryStore.expenses ||= [];
  return memoryStore;
}
export async function saveStore(store) {
  if (localStoreAdapter) return localStoreAdapter.write(store);
  if (storeCredentials().url && storeCredentials().token) {
    try {
      const expectedRevision = Number(store._revision || 0);
      const next = { ...store, _revision: expectedRevision + 1 };
      const script =
        "local raw=redis.call('GET',KEYS[1]); if not raw then return -1 end; local current=cjson.decode(raw); if tonumber(current._revision or 0)~=tonumber(ARGV[1]) then return 0 end; redis.call('SET',KEYS[1],ARGV[2]); return 1";
      const saved = await redisCommand([
        'EVAL',
        script,
        '1',
        STORE_KEY,
        String(expectedRevision),
        JSON.stringify(next),
      ]);
      if (Number(saved) !== 1)
        throw new ServiceError(
          'WRITE_CONFLICT',
          'Данные изменились. Обновите страницу и повторите действие.',
          409,
        );
      store._revision = next._revision;
    } catch (error) {
      console.error('Persistent store write failed:', error.message);
      if (error instanceof ServiceError) throw error;
      throw new ServiceError(
        'STORAGE_UNAVAILABLE',
        'Не удалось сохранить запрос. Попробуйте позже или свяжитесь с автосалоном.',
      );
    }
    return;
  }
  memoryStore = store;
}
