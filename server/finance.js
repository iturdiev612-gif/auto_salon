const DAY = 86400000;
const dayKey = (value) => {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bishkek',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  return ['year', 'month', 'day']
    .map((type) => parts.find((part) => part.type === type).value)
    .join('-');
};
const keyAt = (time) => new Date(time).toISOString().slice(0, 10);
const total = () => ({
  revenue: 0,
  cost: 0,
  expenses: 0,
  profit: 0,
  orders: 0,
  units: 0,
  unknownCostOrders: 0,
});
const round = (value) => Math.round(value * 100) / 100;

// Calendar periods and showroom handover dates use the showroom's timezone, not the host's.
export function ownerFinance(store, now = new Date()) {
  const today = Date.parse(dayKey(now) + 'T00:00:00Z');
  const completed = store.orders
    .filter((order) => ['completed', 'delivered'].includes(order.status))
    .map((order) => ({
      ...order,
      day: dayKey(order.completedAt || order.deliveredAt || order.updatedAt || order.createdAt),
      cost: (order.items || []).reduce(
        (sum, item) => sum + (Number(item.purchaseCost) > 0 ? Number(item.purchaseCost) : 0),
        0,
      ),
      unknown:
        !(order.items || []).length || order.items.some((item) => !(Number(item.purchaseCost) > 0)),
    }));
  const sumRange = (start, end) => {
    const result = total();
    for (const order of completed)
      if (order.day >= start && order.day <= end) {
        result.revenue += Number(order.total || 0);
        result.cost += order.cost;
        result.orders++;
        result.units += (order.items || []).length;
        if (order.unknown) result.unknownCostOrders++;
      }
    for (const expense of store.expenses)
      if (expense.date >= start && expense.date <= end)
        result.expenses += Number(expense.amount || 0);
    result.profit = result.revenue - result.cost - result.expenses;
    for (const key of ['revenue', 'cost', 'expenses', 'profit']) result[key] = round(result[key]);
    return result;
  };
  const periods = {};
  for (const [id, days] of [
    ['week', 7],
    ['month', 30],
    ['year', 365],
  ]) {
    const start = keyAt(today - (days - 1) * DAY),
      end = keyAt(today);
    const current = sumRange(start, end);
    const previous = sumRange(keyAt(today - (days * 2 - 1) * DAY), keyAt(today - days * DAY));
    const difference = round(current.revenue - previous.revenue);
    const series = [];
    if (id === 'year') {
      let cursor = start;
      while (cursor <= end) {
        const next = new Date(cursor + 'T00:00:00Z');
        next.setUTCMonth(next.getUTCMonth() + 1, 1);
        const until = keyAt(Math.min(today, next.getTime() - DAY));
        series.push({ date: cursor, label: cursor.slice(0, 7), ...sumRange(cursor, until) });
        cursor = keyAt(next.getTime());
      }
    } else
      for (let i = days - 1; i >= 0; i--) {
        const date = keyAt(today - i * DAY);
        series.push({
          date,
          label: date.slice(5).split('-').reverse().join('.'),
          ...sumRange(date, date),
        });
      }
    periods[id] = {
      ...current,
      start,
      end,
      previous,
      difference,
      growth: previous.revenue ? round((difference / previous.revenue) * 100) : null,
      series,
    };
  }
  const monthly = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(today);
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() - (5 - index));
    const start = keyAt(date.getTime());
    date.setUTCMonth(date.getUTCMonth() + 1);
    const result = sumRange(start, keyAt(date.getTime() - DAY));
    return {
      key: start.slice(0, 7),
      month: new Date(start).toLocaleDateString('ru-RU', { month: 'short', timeZone: 'UTC' }),
      ...result,
      inventoryCost: result.cost,
    };
  });
  const all = sumRange('0000-01-01', '9999-12-31');
  return {
    revenue: all.revenue,
    expenses: all.expenses,
    profit: all.profit,
    soldInventoryCost: all.cost,
    completedOrders: all.orders,
    knownCostOrders: all.orders - all.unknownCostOrders,
    periods,
    monthly,
  };
}
