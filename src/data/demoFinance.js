// Fictional presentation data. These figures never create orders or expenses.
const DAY = 86400000;
const dayKey = (value) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bishkek',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value);
  return ['year', 'month', 'day']
    .map((type) => parts.find((part) => part.type === type).value)
    .join('-');
};
const iso = (time) => new Date(time).toISOString().slice(0, 10);
const round = (value) => Math.round(value * 100) / 100;
function allocate(amount, weights, unit = 0.01) {
  const count = Math.round(amount / unit),
    sum = weights.reduce((a, b) => a + b, 0);
  const fractions = weights.map((weight) => (count * weight) / sum);
  const result = fractions.map(Math.floor);
  const remainder = count - result.reduce((a, b) => a + b, 0);
  const order = fractions
    .map((value, index) => ({ index, fraction: value - result[index] }))
    .sort((a, b) => b.fraction - a.fraction);
  for (let i = 0; i < remainder; i++) result[order[i].index]++;
  return result.map((value) => round(value * unit));
}
const presets = {
  week: {
    days: 7,
    revenue: 186500,
    cost: 132700,
    expenses: 9800,
    units: 6,
    previous: { revenue: 152000, cost: 111000, expenses: 8500, units: 5 },
  },
  month: {
    days: 30,
    revenue: 824000,
    cost: 612000,
    expenses: 44000,
    units: 24,
    previous: { revenue: 652000, cost: 496000, expenses: 41000, units: 19 },
  },
  year: {
    days: 365,
    revenue: 9864000,
    cost: 7512000,
    expenses: 612000,
    units: 286,
    previous: { revenue: 8240000, cost: 6420000, expenses: 565000, units: 248 },
  },
};
const monthWeights = [
  0, 0.8, 1.1, 0, 0.65, 0.9, 1.3, 0, 0.7, 0, 1.4, 1.1, 0.9, 0, 0, 0.8, 1.2, 1.5, 0, 0.6, 0.9, 0,
  1.6, 1.3, 0.8, 0, 1.1, 0, 1.4, 1.8,
];

export function createDemoFinance(now = new Date()) {
  const today = Date.parse(dayKey(now) + 'T00:00:00Z');
  const periods = {};
  for (const [id, preset] of Object.entries(presets)) {
    const start = today - (preset.days - 1) * DAY;
    const dates = [];
    if (id === 'year') {
      let cursor = start;
      while (cursor <= today) {
        dates.push(iso(cursor));
        const next = new Date(cursor);
        next.setUTCMonth(next.getUTCMonth() + 1, 1);
        cursor = next.getTime();
      }
    } else for (let i = 0; i < preset.days; i++) dates.push(iso(start + i * DAY));
    const weights =
      id === 'week'
        ? [0.8, 1.2, 0, 1.5, 0.9, 0, 1.6]
        : id === 'month'
          ? monthWeights
          : dates.map((_, i) => 0.7 + i * 0.04 + Math.sin(i * 1.2) * 0.18);
    const revenues = allocate(preset.revenue, weights);
    const costs = allocate(preset.cost, weights);
    const operating = allocate(
      preset.expenses,
      dates.map((_, i) => 1 + (i % 5) * 0.15),
    );
    const units = allocate(preset.units - weights.filter(Boolean).length, weights, 1).map(
      (value, i) => value + Number(weights[i] > 0),
    );
    const previous = {
      ...preset.previous,
      orders: preset.previous.units,
      profit: preset.previous.revenue - preset.previous.cost - preset.previous.expenses,
    };
    const profit = preset.revenue - preset.cost - preset.expenses;
    const series = dates.map((date, i) => ({
      date,
      label: id === 'year' ? date.slice(0, 7) : date.slice(5).split('-').reverse().join('.'),
      revenue: revenues[i],
      cost: costs[i],
      expenses: operating[i],
      profit: round(revenues[i] - costs[i] - operating[i]),
      units: units[i],
      orders: units[i],
      unknownCostOrders: 0,
    }));
    const breakdownAmounts = allocate(preset.expenses, [0.4, 0.32, 0.18, 0.1]);
    periods[id] = {
      ...preset,
      orders: preset.units,
      profit,
      unknownCostOrders: 0,
      start: iso(start),
      end: iso(today),
      previous,
      series,
      difference: preset.revenue - previous.revenue,
      growth: round(((preset.revenue - previous.revenue) / previous.revenue) * 100),
      dailyProfit: round(profit / preset.days),
      profitPerCar: round(profit / preset.units),
      expenseBreakdown: [
        'Аренда и содержание салона',
        'Зарплаты команды',
        'Реклама и продвижение',
        'Подготовка и обслуживание',
      ].map((name, i) => ({ name, amount: breakdownAmounts[i] })),
    };
  }
  return {
    demo: true,
    cars: 28,
    users: 1480,
    orders: 286,
    completedOrders: 286,
    knownCostOrders: 286,
    inventoryCost: 1840000,
    revenue: periods.year.revenue,
    expenses: periods.year.expenses,
    profit: periods.year.profit,
    periods,
  };
}
