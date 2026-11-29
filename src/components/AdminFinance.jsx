import { useEffect, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import AnimatedSegments from './AnimatedSegments.jsx';

const money = (value) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
function AnimatedMoney({ value }) {
  const node = useRef(null),
    previous = useRef(0);
  useEffect(() => {
    let frame;
    const start = performance.now(),
      to = Number(value || 0);
    const from = Math.sign(previous.current) === Math.sign(to) ? previous.current : 0;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tick = (now) => {
      const progress = reduced ? 1 : Math.min((now - start) / 650, 1);
      const current = from + (to - from) * (1 - (1 - progress) ** 3);
      previous.current = current;
      if (node.current) node.current.textContent = money(current);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <span ref={node}>{money(value)}</span>;
}
function StatCard({ title, value, data, dataKey, tone, caption }) {
  return (
    <article className={`owner-stat-card stat-${tone}`}>
      <span>{title}</span>
      <b>
        <AnimatedMoney value={value} />
      </b>
      <div className="stat-sparkline" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data}>
            <Area
              dataKey={dataKey}
              type="monotone"
              stroke="currentColor"
              fill="currentColor"
              fillOpacity={0.12}
              strokeWidth={2.5}
              animationDuration={650}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <p>{caption}</p>
    </article>
  );
}
export default function AdminFinance({ stats, expenses, onAddExpense, demo = false }) {
  const [period, setPeriod] = useState('month'),
    [busy, setBusy] = useState(false);
  const lock = useRef(false),
    data = stats?.periods?.[period];
  const current = data || {
    revenue: 0,
    cost: 0,
    expenses: 0,
    profit: 0,
    orders: 0,
    units: 0,
    series: [],
    previous: { revenue: 0, units: 0 },
  };
  const change =
    current.growth == null
      ? current.revenue > 0
        ? 'В прошлом периоде продаж не было'
        : 'Нет продаж за оба периода'
      : `${current.growth > 0 ? '+' : ''}${current.growth}% к прошлому периоду`;
  const delta = current.units - current.previous.units;
  return (
    <section className="finance-panel owner-finance" aria-labelledby="finance-title">
      <div className="owner-section-heading">
        <div>
          <span className="owner-eyebrow">SALES & PERFORMANCE</span>
          <h3 id="finance-title">Продажи и финансы</h3>
        </div>
        <AnimatedSegments
          label="Период финансов"
          className="finance-periods"
          value={period}
          onChange={setPeriod}
          options={[
            { value: 'week', label: '7 дней' },
            { value: 'month', label: '30 дней' },
            { value: 'year', label: '365 дней' },
          ]}
        />
      </div>
      <p className="finance-note">
        {current.start} — {current.end} · Бишкек.{' '}
        {demo
          ? 'Демонстрационный пример: суммы, продажи и рост выдуманы.'
          : 'Продажи учитываются по дате выдачи в салоне; заявки и незавершённые заказы не входят в выручку.'}
      </p>
      <div className="owner-stat-grid">
        <StatCard
          title="Выручка"
          value={current.revenue}
          data={current.series}
          dataKey="revenue"
          tone="green"
          caption={change}
        />
        <StatCard
          title="Расходы"
          value={current.expenses + current.cost}
          data={current.series.map((item) => ({ ...item, outflow: item.cost + item.expenses }))}
          dataKey="outflow"
          tone="orange"
          caption={`${money(current.cost)} закупка · ${money(current.expenses)} прочее`}
        />
        <StatCard
          title={
            current.profit < 0 ? 'Убыток' : demo ? 'Заработок компании · демо' : 'Расчётная прибыль'
          }
          value={current.profit}
          data={current.series}
          dataKey="profit"
          tone={current.profit < 0 ? 'red' : 'blue'}
          caption={
            current.unknownCostOrders
              ? `Неизвестна себестоимость: ${current.unknownCostOrders} заказ(а)`
              : 'Выручка минус закупка и записанные расходы'
          }
        />
      </div>
      {demo && (
        <div className="demo-earnings">
          <div>
            <span>В среднем за день</span>
            <b>
              <AnimatedMoney value={current.dailyProfit} />
            </b>
          </div>
          <div>
            <span>Заработок с одного авто</span>
            <b>
              <AnimatedMoney value={current.profitPerCar} />
            </b>
          </div>
          <p>Выдуманная прибыль компании после закупки автомобилей и операционных расходов.</p>
        </div>
      )}
      <div className="sales-comparison">
        <div>
          <span>Продано автомобилей</span>
          <b key={period}>{current.units}</b>
        </div>
        <p>
          <strong className={delta < 0 ? 'text-loss' : 'text-gain'}>
            {delta > 0 ? '+' : ''}
            {delta} авто
          </strong>{' '}
          к предыдущим {period === 'week' ? '7' : period === 'month' ? '30' : '365'} дням ·{' '}
          {current.orders} завершённых заказов
        </p>
        <span className="approval-badge" data-status={current.profit < 0 ? 'rejected' : 'approved'}>
          {current.revenue
            ? `Маржа ${((current.profit / current.revenue) * 100).toFixed(1)}%`
            : 'Маржа —'}
        </span>
      </div>
      <div
        className="finance-chart"
        role="img"
        aria-label="График выручки, закупочной стоимости, расходов и прибыли за выбранный период"
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={current.series} margin={{ top: 12, right: 14, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
            <XAxis dataKey="label" minTickGap={24} tick={{ fill: 'var(--muted)', fontSize: 12 }} />
            <YAxis
              width={65}
              tick={{ fill: 'var(--muted)', fontSize: 12 }}
              tickFormatter={(value) => `$${Math.round(value / 1000)}k`}
            />
            <Tooltip
              formatter={(value) => money(value)}
              contentStyle={{
                background: 'var(--surface)',
                borderColor: 'var(--line)',
                borderRadius: 12,
                color: 'var(--ink)',
              }}
            />
            <Legend wrapperStyle={{ fontSize: 14 }} />
            <Area
              type="monotone"
              dataKey="revenue"
              name="Выручка"
              stroke="#34b67a"
              fill="#34b67a"
              fillOpacity={0.1}
            />
            <Line type="monotone" dataKey="cost" name="Закупка" stroke="#dca34c" dot={false} />
            <Line
              type="monotone"
              dataKey="expenses"
              name="Прочие расходы"
              stroke="#eb737b"
              dot={false}
            />
            <Line
              type="monotone"
              dataKey="profit"
              name="Прибыль / убыток"
              stroke="#648ff0"
              strokeWidth={2.5}
              dot={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <details className="finance-data-table">
        <summary>Числа на графике</summary>
        <div className="finance-table-scroll">
          <table>
            <thead>
              <tr>
                <th>Дата</th>
                <th>Выручка</th>
                <th>Закупка</th>
                <th>Расходы</th>
                <th>Прибыль</th>
              </tr>
            </thead>
            <tbody>
              {current.series.map((item) => (
                <tr key={item.date}>
                  <td>{item.label}</td>
                  <td>{money(item.revenue)}</td>
                  <td>{money(item.cost)}</td>
                  <td>{money(item.expenses)}</td>
                  <td>{money(item.profit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <p className="finance-note">
        {demo
          ? 'Демонстрационная стоимость автомобилей на складе: '
          : 'Стоимость автомобилей на складе: '}
        <strong>{money(stats?.inventoryCost)}</strong>.{' '}
        {demo
          ? 'Все показатели этого режима приведены для примера.'
          : 'Это отдельный показатель. Оплата подтверждается вне сайта; прибыль здесь рассчитывается по выданным в салоне автомобилям.'}
      </p>
      {demo ? (
        <section className="demo-expense-breakdown" aria-label="Выдуманные расходы">
          <h4>На что уходят деньги · демо</h4>
          <dl>
            {current.expenseBreakdown?.map((item) => (
              <div key={item.name}>
                <dt>{item.name}</dt>
                <dd>{money(item.amount)}</dd>
              </div>
            ))}
          </dl>
          <p className="form-helper">
            Чтобы вести свои расходы, переключитесь на «Реальные данные».
          </p>
        </section>
      ) : (
        <>
          <form
            className="expense-form"
            onSubmit={async (event) => {
              event.preventDefault();
              if (lock.current) return;
              lock.current = true;
              setBusy(true);
              try {
                await onAddExpense(event);
              } finally {
                lock.current = false;
                setBusy(false);
              }
            }}
          >
            <strong>Добавить расход</strong>
            <input
              name="description"
              aria-label="Описание расхода"
              required
              maxLength="120"
              placeholder="Например, аренда помещения"
              disabled={busy}
            />
            <select
              name="category"
              aria-label="Категория расхода"
              defaultValue="operating"
              disabled={busy}
            >
              <option value="operating">Операционный</option>
              <option value="marketing">Реклама</option>
              <option value="service">Обслуживание</option>
              <option value="other">Другое</option>
            </select>
            <input
              name="date"
              aria-label="Дата расхода"
              type="date"
              required
              defaultValue={new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bishkek' }).format(
                new Date(),
              )}
              disabled={busy}
            />
            <input
              name="amount"
              aria-label="Сумма расхода в долларах"
              type="number"
              min="0.01"
              step="0.01"
              required
              placeholder="Сумма, $"
              disabled={busy}
            />
            <button className="button button-dark" type="submit" disabled={busy}>
              {busy ? 'Сохраняем…' : 'Сохранить расход'}
            </button>
          </form>
          <details className="expense-history">
            <summary>Записанные расходы ({expenses.length})</summary>
            <div>
              {expenses.length ? (
                expenses.slice(0, 20).map((item) => (
                  <p key={item.id}>
                    <span>
                      {item.date} · {item.description}
                    </span>
                    <b>{money(item.amount)}</b>
                  </p>
                ))
              ) : (
                <p>Расходы пока не добавлены.</p>
              )}
            </div>
          </details>
          {stats?.knownCostOrders < stats?.completedOrders && (
            <p className="finance-note text-loss">
              В {stats.completedOrders - stats.knownCostOrders} заказах закупочная стоимость
              заполнена не полностью. Прибыль предварительная.
            </p>
          )}
        </>
      )}
    </section>
  );
}
