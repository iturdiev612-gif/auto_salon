import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { approvalLabels, inquiryLabels } from '../data/inquiries.js';
import AnimatedSegments from './AnimatedSegments.jsx';

function BookingCard({ item, onUpdate }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const lock = useRef(false);
  return (
    <article className="lead-card">
      <header>
        <div>
          <span className="owner-eyebrow">{inquiryLabels[item.kind] || item.car}</span>
          <h4>{item.name}</h4>
          <small>
            {item.reference} ·{' '}
            {new Date(item.createdAt).toLocaleString('ru-RU', { timeZone: 'Asia/Bishkek' })}
          </small>
        </div>
        <span className="approval-badge" data-status={item.status}>
          {approvalLabels[item.status] || item.status}
        </span>
      </header>
      <div className="lead-contacts">
        <a href={`tel:${item.phone}`}>{item.phone}</a>
        {item.email && <a href={`mailto:${item.email}`}>{item.email}</a>}
      </div>
      <p>{item.car || 'Подбор автомобиля'}</p>
      {!!Object.keys(item.details || {}).length && (
        <dl className="lead-details">
          {Object.entries(item.details).map(([key, value]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {(item.reason || item.comment) && (
        <p className="lead-comment">{item.reason || item.comment}</p>
      )}
      {(item.date || item.time) && (
        <p>
          Желаемое время: {item.date} {item.time}
        </p>
      )}
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (lock.current) return;
          const form = new FormData(event.currentTarget),
            status = event.nativeEvent.submitter?.value || item.status;
          if (status === 'rejected' && !String(form.get('decisionMessage')).trim()) {
            setError('Укажите причину отклонения для клиента.');
            return;
          }
          lock.current = true;
          setBusy(true);
          setError('');
          try {
            await onUpdate(item.reference, {
              status,
              ownerNote: form.get('ownerNote'),
              decisionMessage: form.get('decisionMessage'),
              expectedUpdatedAt: item.updatedAt,
              expectedRevision: item.revision || 0,
            });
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
            Ответ клиенту
            <textarea
              name="decisionMessage"
              maxLength="1000"
              rows="2"
              defaultValue={item.decisionMessage || ''}
              placeholder="Условия одобрения или причина отклонения"
            />
          </label>
          <label>
            Заметка · только владельцу
            <textarea
              name="ownerNote"
              maxLength="2000"
              rows="2"
              defaultValue={item.ownerNote || ''}
              placeholder="Внутренний комментарий"
            />
          </label>
          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}
          <div className="approval-actions">
            <button type="submit" className="approve-button" value="approved">
              Одобрить
            </button>
            <button type="submit" className="reject-button" value="rejected">
              Отклонить
            </button>
            <button type="submit" value="contacted">
              Связались
            </button>
            <button type="submit" value="closed">
              Закрыть
            </button>
            <button type="submit" value={item.status}>
              Сохранить заметки
            </button>
          </div>
          {busy && <p role="status">Сохраняем решение…</p>}
        </fieldset>
      </form>
      {item.reviewedAt && (
        <small>
          Решение: {new Date(item.reviewedAt).toLocaleString('ru-RU', { timeZone: 'Asia/Bishkek' })}{' '}
          · {item.reviewedBy}
        </small>
      )}
    </article>
  );
}
export default function AdminBookings({ onChanged }) {
  const [items, setItems] = useState([]),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [filter, setFilter] = useState('pending'),
    [kind, setKind] = useState(''),
    [query, setQuery] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setItems(await api('/api/admin/bookings'));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const update = async (reference, body) => {
    const item = await api(`/api/admin/bookings/${encodeURIComponent(reference)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
    setNotice(
      item.decisionNotification
        ? item.decisionNotification.sent
          ? 'Решение сохранено. Клиенту отправлено письмо.'
          : 'Решение сохранено. Письмо не отправлено: нет email или почтовый сервис недоступен. Свяжитесь с клиентом по телефону.'
        : 'Изменения сохранены.',
    );
    setItems((old) => old.map((existing) => (existing.reference === reference ? item : existing)));
    onChanged();
  };
  const visible = items.filter(
    (item) =>
      (filter === 'all' ||
        (filter === 'pending'
          ? ['new', 'contacted'].includes(item.status)
          : item.status === filter)) &&
      (!kind || (item.kind || 'consultation') === kind) &&
      [item.name, item.phone, item.reference, item.car, item.email]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <section id="admin-bookings" className="admin-bookings">
      <div className="admin-inventory-heading">
        <div>
          <span className="owner-eyebrow">OWNER APPROVAL</span>
          <h3>Обращения на одобрение</h3>
          <p>Заявки из аренды, поиска, продажи и раздела автосалонов.</p>
        </div>
        <button
          type="button"
          className="outline-button"
          onClick={async () => {
            await load();
            onChanged();
          }}
          disabled={loading}
        >
          Обновить
        </button>
      </div>
      <AnimatedSegments
        label="Статус обращения"
        className="approval-filters"
        value={filter}
        onChange={setFilter}
        options={[
          {
            value: 'pending',
            label: `Ожидают (${items.filter((item) => ['new', 'contacted'].includes(item.status)).length})`,
          },
          { value: 'approved', label: 'Одобрены' },
          { value: 'rejected', label: 'Отклонены' },
          { value: 'all', label: 'Все' },
        ]}
      />
      <div className="lead-filters">
        <input
          aria-label="Поиск обращения"
          placeholder="Имя, телефон или номер заявки"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          aria-label="Раздел обращения"
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        >
          <option value="">Все разделы</option>
          {Object.entries(inquiryLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {error && (
        <p role="alert" className="auth-error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="form-helper">
          {notice}
        </p>
      )}
      {loading ? (
        <p role="status">Загружаем обращения…</p>
      ) : visible.length ? (
        <div className="lead-list">
          {visible.map((item) => (
            <BookingCard
              key={`${item.reference}-${item.updatedAt}`}
              item={item}
              onUpdate={update}
            />
          ))}
        </div>
      ) : (
        <p>В этом списке пока нет обращений.</p>
      )}
    </section>
  );
}
