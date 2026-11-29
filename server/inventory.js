import { ServiceError } from './runtime.js';

const textFields = {
  brand: 80,
  model: 100,
  type: 60,
  engine: 120,
  fuel: 40,
  transmission: 40,
  color: 60,
  drive: 40,
  badge: 80,
  description: 4000,
  image: 2048,
};
export function editableCarFields(body) {
  const fields = {};
  for (const [key, limit] of Object.entries(textFields))
    if (Object.hasOwn(body, key)) {
      if (typeof body[key] !== 'string')
        throw new ServiceError(
          'INVALID_VEHICLE',
          'Характеристики автомобиля должны быть текстом',
          400,
        );
      fields[key] = body[key].trim().slice(0, limit);
    }
  for (const key of ['year', 'price', 'purchaseCost', 'images'])
    if (Object.hasOwn(body, key)) fields[key] = body[key];
  if (Object.hasOwn(body, 'category')) {
    if (!['passenger', 'commercial', 'moto'].includes(body.category))
      throw new ServiceError('INVALID_VEHICLE', 'Выберите раздел каталога', 400);
    fields.category = body.category;
  }
  if (Object.hasOwn(body, 'isDemo')) {
    if (typeof body.isDemo !== 'boolean')
      throw new ServiceError('INVALID_VEHICLE', 'Укажите тип карточки автомобиля', 400);
    fields.isDemo = body.isDemo;
  }
  if (Object.hasOwn(body, 'mileage')) {
    const mileage = Number(body.mileage);
    if (!Number.isSafeInteger(mileage) || mileage < 0)
      throw new ServiceError('INVALID_VEHICLE', 'Укажите неотрицательный целый пробег', 400);
    fields.mileage = mileage;
  }
  return fields;
}
