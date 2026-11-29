import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoFinance } from '../src/data/demoFinance.js';

test('fictional finances reconcile totals, costs, profit, sales and expense breakdowns in every period', () => {
  const stats = createDemoFinance(new Date('2026-11-24T06:00:00Z'));
  assert.equal(stats.demo, true);
  for (const period of Object.values(stats.periods)) {
    for (const key of ['revenue', 'cost', 'expenses', 'units', 'orders'])
      assert.equal(
        Math.round(period.series.reduce((sum, item) => sum + item[key], 0) * 100),
        Math.round(period[key] * 100),
        key,
      );
    assert.equal(period.profit, period.revenue - period.cost - period.expenses);
    assert.equal(
      Math.round(period.series.reduce((sum, item) => sum + item.profit, 0) * 100),
      Math.round(period.profit * 100),
    );
    assert.equal(
      period.expenseBreakdown.reduce((sum, item) => sum + item.amount, 0),
      period.expenses,
    );
    assert.equal(period.series.at(0).date, period.start);
    if (period.days === 365)
      assert.equal(period.series.at(-1).date.slice(0, 7), period.end.slice(0, 7));
    else assert.equal(period.series.at(-1).date, period.end);
    assert.ok(
      period.series.every((item) => item.units >= 0 && item.revenue >= 0 && item.cost >= 0),
    );
    assert.ok(period.growth > 0);
  }
  assert.equal(stats.periods.month.profit, 168000);
  assert.equal(stats.periods.month.dailyProfit, 5600);
});

test('demo periods follow Bishkek calendar and remain deterministic through year boundaries', () => {
  const now = new Date('2026-12-31T20:00:00Z');
  const first = createDemoFinance(now),
    second = createDemoFinance(now);
  assert.deepEqual(first, second);
  assert.equal(first.periods.month.end, '2027-01-01');
  assert.equal(first.periods.week.start, '2026-12-26');
  assert.equal(first.periods.month.series.length, 30);
  assert.equal(first.periods.week.series.length, 7);
  assert.ok(first.periods.year.series.length >= 12);
});
