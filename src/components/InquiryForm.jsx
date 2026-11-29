import { useRef, useState } from 'react';
import PhoneInput from './PhoneInput.jsx';
import { api } from '../lib/api.js';

const fields = {
  rent: [
    ['Автомобиль', 'Car', 'Унаа', 'text'],
    ['С даты', 'From', 'Башталышы', 'date'],
    ['По дату', 'Until', 'Аягы', 'date'],
  ],
  find: [
    ['Марка и модель', 'Make and model', 'Марка жана модель', 'text'],
    ['Бюджет, $', 'Budget, $', 'Бюджет, $', 'number'],
  ],
  sell: [
    ['Марка и модель', 'Make and model', 'Марка жана модель', 'text'],
    ['Год', 'Year', 'Жылы', 'number'],
    ['Цена, $', 'Price, $', 'Баасы, $', 'number'],
  ],
  showroom: [
    ['Название автосалона', 'Showroom name', 'Автосалондун аталышы', 'text'],
    ['Город', 'City', 'Шаар', 'text'],
  ],
};
export default function InquiryForm({ title, kind = 'consultation', lang, user, onShowMap }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [reference, setReference] = useState('');
  const [start, setStart] = useState('');
  const lock = useRef(false);
  const text =
    lang === 'en'
      ? {
          intro:
            'Your request goes to the company owner for review. Approval does not charge you or publish a listing.',
          name: 'Name',
          message: 'Details and wishes',
          send: 'Send for approval',
          success: 'Saved. Awaiting the owner’s decision.',
          email: 'Email for a reply (optional)',
          account: 'If you are signed in, the decision appears in your account.',
          phone: 'Phone',
        }
      : lang === 'kg'
        ? {
            intro:
              'Өтүнмө компаниянын ээсине кароого жөнөтүлөт. Макулдук төлөм албайт жана жарыя чыгарбайт.',
            name: 'Атыңыз',
            message: 'Маалымат жана каалоолор',
            send: 'Макулдукка жөнөтүү',
            success: 'Сакталды. Ээсинин чечимин күтүңүз.',
            email: 'Жооп үчүн почта (милдеттүү эмес)',
            account: 'Аккаунтка кирсеңиз, чечим жеке кабинетиңизде көрүнөт.',
            phone: 'Телефон',
          }
        : {
            intro:
              'Заявка поступит владельцу компании на рассмотрение. Одобрение заявки не списывает деньги и не публикует объявление.',
            name: 'Ваше имя',
            message: 'Подробности и пожелания',
            send: 'Отправить на одобрение',
            success: 'Заявка сохранена. Ожидает решения владельца.',
            email: 'Email для ответа (необязательно)',
            account: 'Если вы вошли в аккаунт, решение появится в личном кабинете.',
            phone: 'Телефон',
          };
  return (
    <>
      <span className="owner-eyebrow">
        THE FAMILY AUTO · {lang === 'en' ? 'REQUEST' : 'ЗАЯВКА'}
      </span>
      <h2>{title}</h2>
      <p className="inquiry-intro">{text.intro}</p>
      {reference ? (
        <div className="inquiry-confirmation" role="status">
          <span className="approval-badge" data-status="new">
            {lang === 'en' ? 'Awaiting review' : lang === 'kg' ? 'Кароодо' : 'На рассмотрении'}
          </span>
          <h3>{text.success}</h3>
          <p>№ {reference}</p>
          <p>{text.account}</p>
        </div>
      ) : (
        <form
          className="modal-form inquiry-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (lock.current) return;
            lock.current = true;
            setBusy(true);
            setError('');
            const form = new FormData(event.currentTarget),
              payload = Object.fromEntries(form);
            const details = Object.fromEntries(
              (fields[kind] || []).map(([key]) => [key, form.get(`detail:${key}`)]),
            );
            try {
              const result = await api('/api/bookings', {
                method: 'POST',
                body: JSON.stringify({
                  name: payload.name,
                  phone: payload.phone,
                  email: payload.email,
                  kind,
                  details,
                  car: title,
                  method: 'consultation',
                  reason: payload.comment,
                }),
              });
              setReference(result.reference);
            } catch (e) {
              setError(e.message);
            } finally {
              lock.current = false;
              setBusy(false);
            }
          }}
        >
          <fieldset disabled={busy}>
            <label>
              {text.name}
              <input
                name="name"
                required
                maxLength="100"
                defaultValue={user?.name || ''}
                autoComplete="name"
              />
            </label>
            <label>
              {text.phone}
              <PhoneInput />
            </label>
            <label>
              {text.email}
              <input
                name="email"
                type="email"
                maxLength="254"
                defaultValue={user?.email || ''}
                autoComplete="email"
              />
            </label>
            <div className="inquiry-details">
              {(fields[kind] || []).map(([key, en, kg, type]) => (
                <label key={key}>
                  {lang === 'en' ? en : lang === 'kg' ? kg : key}
                  <input
                    name={`detail:${key}`}
                    type={type}
                    required
                    maxLength="180"
                    min={
                      type === 'number'
                        ? key === 'Год'
                          ? 1886
                          : 1
                        : key === 'По дату'
                          ? start || undefined
                          : undefined
                    }
                    max={key === 'Год' ? new Date().getFullYear() + 2 : undefined}
                    step={key === 'Год' ? 1 : type === 'number' ? '0.01' : undefined}
                    onChange={
                      key === 'С даты' ? (event) => setStart(event.target.value) : undefined
                    }
                  />
                </label>
              ))}
            </div>
            <label>
              {text.message}
              <textarea name="comment" required rows="4" maxLength="2000" />
            </label>
            <p className="form-helper">{text.account}</p>
            {error && (
              <div className="auth-error" role="alert">
                {error}
              </div>
            )}
            <button className="button button-lime" type="submit" disabled={busy}>
              {busy ? '…' : text.send}
            </button>
          </fieldset>
        </form>
      )}
      {kind === 'showroom' && (
        <a
          className="showroom-location-link"
          href="#locations"
          onClick={(event) => {
            if (onShowMap) {
              event.preventDefault();
              onShowMap();
            }
          }}
        >
          {lang === 'en'
            ? 'View showroom locations on the map'
            : lang === 'kg'
              ? 'Автосалондордун картасы'
              : 'Расположение автосалонов на карте'}
        </a>
      )}
    </>
  );
}
