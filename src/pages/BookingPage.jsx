import PageHeader from '../components/PageHeader.jsx';
import PhoneInput from '../components/PhoneInput.jsx';
import { useState } from 'react';

function BookingForm({
  cars,
  initialCarId,
  submitRequest,
  bookSuccess,
  submitting,
  requestError,
  result,
}) {
  const [carId, setCarId] = useState(String(initialCarId || ''));
  if (result)
    return (
      <section className="booking-page-form">
        <h2>Заявка сохранена</h2>
        <p className="auth-success" role="status">
          {result}
        </p>
        <p>Владелец автосалона свяжется с вами для подтверждения времени.</p>
        <a href="https://api.whatsapp.com/send?phone=996999425453" target="_blank" rel="noreferrer">
          Связаться с нами в WhatsApp
        </a>
      </section>
    );
  return (
    <form
      className="booking-page-form"
      onSubmit={(event) => submitRequest(event, '/api/bookings', bookSuccess)}
    >
      <label>
        Ваше имя
        <input required name="name" autoComplete="name" placeholder="Как к вам обращаться?" />
      </label>
      <label>
        Телефон
        <PhoneInput />
      </label>
      <label>
        Автомобиль
        <select
          required
          name="carId"
          value={carId}
          onChange={(event) => setCarId(event.target.value)}
        >
          <option value="" disabled>
            Выберите автомобиль
          </option>
          {cars.map((car) => (
            <option key={car.id} value={car.id}>
              {car.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Способ бронирования
        <select name="method" defaultValue="personal">
          <option value="personal">Личная встреча</option>
          <option value="test-drive">Записаться на тест-драйв</option>
          <option value="online">Онлайн-консультация</option>
        </select>
      </label>
      <label className="booking-comment">
        Комментарий
        <textarea name="comment" placeholder="Удобное время, вопросы, пожелания…" rows="3" />
      </label>
      {requestError && (
        <p className="auth-error" role="alert">
          {requestError}
        </p>
      )}
      <button className="booking-submit" type="submit" disabled={submitting || !cars.length}>
        {submitting ? 'Сохраняем заявку…' : 'Отправить заявку'}
      </button>
      <small className="booking-consent">
        Заявка сохраняется в автосалоне. Менеджер подтвердит наличие автомобиля и время встречи.
      </small>
    </form>
  );
}

export default function BookingPage({
  navigate,
  cars,
  bookingCarId,
  submitRequest,
  bookSuccess,
  submitting,
  requestError,
  result,
}) {
  return (
    <div className="booking-page">
      <PageHeader navigate={navigate} backLabel="← В каталог" />
      <main className="booking-layout">
        <div className="booking-intro">
          <span className="booking-kicker">ВАШ СЛЕДУЮЩИЙ ШАГ</span>
          <h1>
            Забронируйте <em>автомобиль.</em>
          </h1>
          <p>
            Выберите модель и удобный способ связи. Мы сохраним заявку и свяжемся с вами для
            подтверждения.
          </p>
        </div>
        <BookingForm
          cars={cars}
          initialCarId={bookingCarId}
          submitRequest={submitRequest}
          bookSuccess={bookSuccess}
          submitting={submitting}
          requestError={requestError}
          result={result}
        />
      </main>
    </div>
  );
}
