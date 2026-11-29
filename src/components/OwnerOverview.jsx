import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { money } from '../lib/format.js';

export default function OwnerOverview({ revision, onProfile, demoEarnings }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState('');
  const lock = useRef(false);
  useEffect(() => {
    let active = true;
    api('/api/admin/owner')
      .then((result) => {
        if (active) {
          setData(result);
          setError('');
        }
      })
      .catch((error) => {
        if (active) setError(error.message);
      });
    return () => {
      active = false;
    };
  }, [revision]);
  return (
    <section id="admin-owner" className="owner-overview">
      <div className="owner-section-heading">
        <div>
          <span className="owner-eyebrow">PRIVATE WORKSPACE</span>
          <h3>Кабинет владельца</h3>
        </div>
        <span className="owner-access-badge">Только владелец</span>
      </div>
      {error && (
        <p className="auth-error" role="alert">
          {error}
        </p>
      )}
      {!data ? (
        <p role="status">Загружаем профиль…</p>
      ) : (
        <>
          <div className="owner-profile-grid">
            <div className="owner-identity">
              <div className="owner-avatar" aria-hidden="true">
                {data.profile.name
                  .trim()
                  .split(/\s+/)
                  .map((word) => word[0])
                  .slice(0, 2)
                  .join('')
                  .toUpperCase()}
              </div>
              <h3>{data.profile.name}</h3>
              <p>
                {data.profile.position} · {data.profile.company}
              </p>
              <a href={`mailto:${data.profile.email}`}>{data.profile.email}</a>
              {demoEarnings && (
                <div className="owner-demo-income">
                  <span>Демо · заработок компании за 30 дней</span>
                  <b>{money(demoEarnings.profit)}</b>
                  <small>≈ {money(demoEarnings.dailyProfit)} в день · выдуманный пример</small>
                </div>
              )}
              <details className="owner-profile-edit">
                <summary>Изменить профиль</summary>
                <form
                  onSubmit={async (event) => {
                    event.preventDefault();
                    if (lock.current) return;
                    lock.current = true;
                    setBusy(true);
                    setError('');
                    setNotice('');
                    const body = Object.fromEntries(new FormData(event.currentTarget));
                    try {
                      const result = await api('/api/admin/owner', {
                        method: 'PATCH',
                        body: JSON.stringify(body),
                      });
                      setData(result);
                      onProfile(result.profile);
                      setNotice('Профиль сохранён');
                    } catch (e) {
                      setError(e.message);
                    } finally {
                      setBusy(false);
                      lock.current = false;
                    }
                  }}
                >
                  <fieldset disabled={busy}>
                    <label>
                      Имя
                      <input
                        name="name"
                        required
                        maxLength="100"
                        defaultValue={data.profile.name}
                      />
                    </label>
                    <label>
                      Компания
                      <input name="company" maxLength="120" defaultValue={data.profile.company} />
                    </label>
                    <label>
                      Должность
                      <input name="position" maxLength="80" defaultValue={data.profile.position} />
                    </label>
                    <label>
                      Телефон
                      <input
                        name="phone"
                        type="tel"
                        placeholder="+996700123456"
                        defaultValue={data.profile.phone}
                      />
                    </label>
                    <button className="button button-dark" type="submit">
                      {busy ? 'Сохраняем…' : 'Сохранить профиль'}
                    </button>
                  </fieldset>
                </form>
              </details>
              {notice && <p role="status">{notice}</p>}
            </div>
            <div className="owner-private-grid">
              <div>
                <span>Ждут решения</span>
                <b>{data.private.awaitingApproval}</b>
                <small>Новые заявки и обращения в работе</small>
              </div>
              <div>
                <span>Одобрено / отклонено</span>
                <b>
                  {data.private.approved} / {data.private.rejected}
                </b>
                <small>Решения владельца по обращениям</small>
              </div>
              <div>
                <span>Заказы в работе</span>
                <b>{data.private.pipelineOrders}</b>
                <small>{money(data.private.pipelineValue)} · ещё не входят в продажи</small>
              </div>
              <div>
                <span>Нет закупочной цены</span>
                <b>{data.private.missingCosts}</b>
                <small>Заполните для точного расчёта прибыли</small>
              </div>
            </div>
          </div>
          <div className="owner-service-status">
            <strong>Уведомления владельцу</strong>
            <span>Email: {data.notifications.email ? 'подключён' : 'не настроен'}</span>
            <span>Telegram: {data.notifications.telegram ? 'подключён' : 'не настроен'}</span>
            <small>Все заявки доступны в панели независимо от уведомлений.</small>
          </div>
          <details className="owner-activity">
            <summary>Журнал действий владельца</summary>
            {data.activity.length ? (
              <ol>
                {data.activity.map((item, index) => (
                  <li key={`${item.at}-${index}`}>
                    <time>
                      {new Date(item.at).toLocaleString('ru-RU', { timeZone: 'Asia/Bishkek' })}
                    </time>
                    <div>
                      <b>{item.action}</b>
                      <span>
                        {item.reference}
                        {item.detail ? ' · ' + item.detail : ''}
                      </span>
                      <small>{item.actor}</small>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p>
                Пока нет действий. Здесь появятся решения по заявкам, изменения заказов и расходы.
              </p>
            )}
          </details>
        </>
      )}
    </section>
  );
}
