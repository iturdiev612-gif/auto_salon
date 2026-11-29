import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { approvalLabels, inquiryLabels } from '../data/inquiries.js';

export default function CustomerInquiries() {
  const [items, setItems] = useState([]),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    const load = () =>
      api('/api/me/bookings')
        .then((data) => {
          if (active) {
            setItems(data);
            setError('');
          }
        })
        .catch((e) => {
          if (active) setError(e.message);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    load();
    const timer = setInterval(load, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  return (
    <section className="customer-inquiries">
      <h3>Мои обращения</h3>
      {error && (
        <p className="auth-error" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status">Загружаем…</p>
      ) : items.length ? (
        items.map((item) => (
          <article key={item.reference}>
            <div>
              <b>{inquiryLabels[item.kind] || item.car}</b>
              <span className="approval-badge" data-status={item.status}>
                {approvalLabels[item.status] || item.status}
              </span>
            </div>
            <small>
              {item.reference} ·{' '}
              {new Date(item.createdAt).toLocaleDateString('ru-RU', { timeZone: 'Asia/Bishkek' })}
            </small>
            {item.decisionMessage && <p>{item.decisionMessage}</p>}
          </article>
        ))
      ) : (
        <p className="form-helper">Здесь появятся обращения, отправленные после входа в аккаунт.</p>
      )}
    </section>
  );
}
