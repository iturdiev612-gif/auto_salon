import { bishkekDay } from './validation.js';
export function quoteCoupon(store, code, subtotal) {
  const coupon = store.coupons.find(
    (item) =>
      item.code ===
      String(code || '')
        .trim()
        .toUpperCase(),
  );
  if (!coupon || !coupon.active) return { error: 'Купон не найден или отключён' };
  const today = bishkekDay();
  if (coupon.startsAt && today < coupon.startsAt)
    return { error: 'Срок действия купона ещё не начался' };
  if (coupon.expiresAt && today > coupon.expiresAt) return { error: 'Срок действия купона истёк' };
  if (coupon.usageLimit && coupon.uses >= coupon.usageLimit)
    return { error: 'Купон уже использован максимальное число раз' };
  const discount = Math.min(
    subtotal,
    coupon.type === 'percent' ? (subtotal * coupon.value) / 100 : coupon.value,
  );
  return { coupon, discount: Math.round(discount * 100) / 100 };
}
