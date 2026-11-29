import { randomBytes } from 'node:crypto';
import { reply } from '../http.js';
import { saveStore } from '../store.js';
import { requireUser, userFromToken } from '../auth.js';
import { runtimeStatus } from '../runtime.js';
import { mailConfigured, sendMail } from '../mail.js';
import { notify } from '../notifications.js';
import { INQUIRY_KINDS, BOOKING_STATUSES, audit, publicBooking } from '../owner.js';
import { validEmail, validDate, normalizePhone } from '../validation.js';

export async function handleInquiries({ req, res, method, body, store, route, parts }) {
  if (method === 'GET' && route === 'me/bookings') {
    const user = requireUser(req, res, false, store);
    if (!user) return;
    return reply(
      res,
      200,
      store.bookings.filter((item) => item.userEmail === user.sub).map(publicBooking),
    );
  }

  if (method === 'GET' && route === 'admin/bookings') {
    if (!requireUser(req, res, true, store)) return;
    return reply(res, 200, store.bookings);
  }
  if (method === 'PATCH' && parts[0] === 'admin' && parts[1] === 'bookings' && parts[2]) {
    const actor = requireUser(req, res, true, store);
    if (!actor) return;
    const booking = store.bookings.find((item) => item.reference === parts[2]);
    if (!booking) return reply(res, 404, { error: 'Обращение не найдено' });
    if (!BOOKING_STATUSES.includes(body.status))
      return reply(res, 400, { error: 'Неизвестный статус обращения' });
    if (
      body.expectedRevision !== undefined &&
      Number(body.expectedRevision) !== Number(booking.revision || 0)
    )
      return reply(res, 409, { error: 'Заявка уже изменена. Обновите список перед решением.' });
    if (body.expectedUpdatedAt && body.expectedUpdatedAt !== booking.updatedAt)
      return reply(res, 409, { error: 'Заявка уже изменена. Обновите список перед решением.' });
    const message = String(body.decisionMessage || '')
      .trim()
      .slice(0, 1000);
    if (body.status === 'rejected' && !message)
      return reply(res, 400, { error: 'Укажите причину отклонения для клиента' });
    const previous = booking.status;
    booking.status = body.status;
    booking.updatedAt = new Date().toISOString();
    booking.revision = Number(booking.revision || 0) + 1;
    booking.ownerNote = String(body.ownerNote ?? booking.ownerNote ?? '')
      .trim()
      .slice(0, 2000);
    booking.decisionMessage = message;
    if (['approved', 'rejected'].includes(body.status)) {
      booking.reviewedAt = booking.updatedAt;
      booking.reviewedBy = actor.sub;
    } else {
      delete booking.reviewedAt;
      delete booking.reviewedBy;
    }
    booking.history = [
      ...(booking.history || []),
      { from: previous, to: body.status, at: booking.updatedAt, actor: actor.sub },
    ].slice(-50);
    audit(
      store,
      actor.sub,
      'Решение по обращению',
      booking.reference,
      `${previous} → ${body.status}`,
    );
    await saveStore(store);
    let decisionNotification;
    const recipient = booking.email || booking.userEmail;
    if (previous !== body.status && ['approved', 'rejected'].includes(body.status)) {
      decisionNotification = {
        sent: false,
        reason: !recipient ? 'no_email' : 'mail_not_configured',
      };
      if (recipient && mailConfigured()) {
        try {
          await sendMail({
            to: recipient,
            subject: `Заявка ${booking.reference}: ${body.status === 'approved' ? 'одобрена' : 'отклонена'}`,
            text: `Здравствуйте, ${booking.name}!\n\nВладелец The Family Auto ${body.status === 'approved' ? 'одобрил' : 'отклонил'} вашу заявку ${booking.reference}.\n${message}\n\nДля уточнения деталей: +996 999 42 54 53.`,
          });
          decisionNotification = { sent: true };
        } catch {
          decisionNotification = { sent: false, reason: 'delivery_failed' };
        }
      }
    }
    return reply(res, 200, { ...booking, decisionNotification });
  }
  if (method === 'POST' && (route === 'contact' || route === 'bookings')) {
    const phone = normalizePhone(body.phone);
    if (!phone) return reply(res, 400, { error: 'Введите 9 цифр телефона после кода +996' });
    const name = String(body.name || '')
      .trim()
      .slice(0, 100);
    if (!name) return reply(res, 400, { error: 'Укажите ваше имя' });
    const car = body.carId
      ? store.cars.find((item) => String(item.id) === String(body.carId))
      : null;
    if (body.carId && !car)
      return reply(res, 400, {
        error: 'Выбранный автомобиль больше недоступен. Обновите каталог.',
      });
    const reason = String(body.reason || body.comment || '')
      .trim()
      .slice(0, 2000);
    const kind = body.kind || 'consultation';
    if (!INQUIRY_KINDS.includes(kind))
      return reply(res, 400, { error: 'Выберите раздел обращения' });
    const email = String(body.email || '')
      .trim()
      .toLowerCase()
      .slice(0, 254);
    if (email && !validEmail(email)) return reply(res, 400, { error: 'Введите действующий email' });
    const allowedDetails = {
      rent: ['Автомобиль', 'С даты', 'По дату'],
      find: ['Марка и модель', 'Бюджет, $'],
      sell: ['Марка и модель', 'Год', 'Цена, $'],
      showroom: ['Название автосалона', 'Город'],
      consultation: [],
    };
    const details = Object.fromEntries(
      allowedDetails[kind]
        .map((key) => [
          key,
          String(body.details?.[key] || '')
            .trim()
            .slice(0, 180),
        ])
        .filter(([, value]) => value),
    );
    if (kind !== 'consultation' && (!reason || allowedDetails[kind].some((key) => !details[key])))
      return reply(res, 400, { error: 'Заполните данные обращения и комментарий' });
    if (
      kind === 'rent' &&
      (!validDate(details['С даты']) ||
        !validDate(details['По дату']) ||
        details['По дату'] < details['С даты'])
    )
      return reply(res, 400, { error: 'Проверьте даты аренды' });
    const amount =
      kind === 'sell' ? details['Цена, $'] : kind === 'find' ? details['Бюджет, $'] : null;
    if (amount !== null && (!Number.isFinite(Number(amount)) || Number(amount) <= 0))
      return reply(res, 400, { error: 'Укажите сумму больше нуля' });
    if (
      kind === 'sell' &&
      (!Number.isInteger(Number(details['Год'])) ||
        Number(details['Год']) < 1886 ||
        Number(details['Год']) > new Date().getFullYear() + 2)
    )
      return reply(res, 400, { error: 'Укажите корректный год автомобиля' });
    const claims = runtimeStatus().signing && userFromToken(req),
      account = claims && store.users.find((item) => item.email === claims.sub);
    const userEmail =
      account && (!account.passwordChangedAt || Number(claims.iat) >= account.passwordChangedAt)
        ? account.email
        : '';
    const createdAt = new Date().toISOString();
    const booking = {
      id: randomBytes(12).toString('hex'),
      reference: `TFA-${randomBytes(6).toString('hex').toUpperCase()}`,
      name,
      phone,
      car: car?.name || String(body.car || 'Подбор автомобиля').slice(0, 180),
      ...(car ? { carId: car.id } : {}),
      reason,
      comment: reason,
      method: ['personal', 'test-drive', 'online', 'consultation'].includes(body.method)
        ? body.method
        : 'consultation',
      format: body.format === 'online' || body.method === 'online' ? 'online' : 'offline',
      date: String(body.date || '').slice(0, 10),
      time: String(body.time || '').slice(0, 5),
      source: route,
      status: 'new',
      createdAt,
      updatedAt: createdAt,
    };
    Object.assign(booking, { kind, email, details, userEmail });
    store.bookings.unshift(booking);
    await saveStore(store);
    return reply(res, 201, {
      ok: true,
      reference: booking.reference,
      notifications: await notify({ ...booking, total: 0 }),
    });
  }

  return reply(res, 404, { error: 'API endpoint не найден' });
}
