import { mailConfigured, sendMail } from './mail.js';
import { ORDER_STAGE_LABELS } from '../src/data/orderStages.js';
export async function sendOrderNotification(order, status) {
  const recipient = order.contactEmail || order.email;
  if (!recipient || !mailConfigured()) return { sent: false, reason: 'mail_not_configured' };
  const stageLabel = ORDER_STAGE_LABELS[status] || 'Статус заказа обновлён';
  try {
    await sendMail({
      to: recipient,
      subject: `${stageLabel} · заказ ${order.reference}`,
      text: `Здравствуйте, ${order.name}!\n\n${stageLabel}. Автомобиль: ${order.items.map((item) => item.name).join(', ')}. Заказ: ${order.reference}. Получение автомобиля — в автосалоне, по согласованию с менеджером.\n\nСтатус обновлён автосалоном The Family Auto.`,
    });
    return { sent: true };
  } catch {
    console.error('Order status email failed');
    return { sent: false, reason: 'smtp_delivery_failed' };
  }
}

export async function sendPasswordReset(email, code, lang = 'ru') {
  const messages = {
    ru: [
      'Код сброса пароля The Family Auto',
      `Код для сброса пароля: ${code}. Он действует 15 минут. Если вы не запрашивали сброс, проигнорируйте это письмо.`,
    ],
    kg: [
      'The Family Auto · Сырсөздү жаңылоо коду',
      `Сырсөздү жаңылоо коду: ${code}. Код 15 мүнөт жарактуу. Эгер сиз сурабасаңыз, бул катты этибарга албаңыз.`,
    ],
    en: [
      'The Family Auto password reset code',
      `Your password reset code is ${code}. It expires in 15 minutes. If you did not request this, ignore this email.`,
    ],
  };
  const [subject, text] = messages[lang] || messages.ru;
  await sendMail({ to: email, subject, text });
}

export async function notify(record) {
  const cars =
    record.items
      ?.map((item) => item.name)
      .filter(Boolean)
      .join(', ') ||
    record.car ||
    'Не указан';
  const message = [
    record.items ? '🚘 Новый заказ The Family Auto' : '📅 Новая заявка The Family Auto',
    `Номер: ${record.reference || '—'}`,
    `Клиент: ${record.name || 'Не указано'}`,
    `Телефон: ${record.phone || 'Не указан'}`,
    `Автомобиль: ${cars}`,
    record.total ? `Сумма: $${Number(record.total).toLocaleString('en-US')}` : '',
    record.method ? `Формат: ${record.method}` : '',
    record.email ? `Email: ${record.email}` : '',
    record.kind
      ? `Раздел: ${{ rent: 'Аренда авто', find: 'Ищу авто', showroom: 'Автосалоны', sell: 'Продать', consultation: 'Консультация' }[record.kind] || record.kind}`
      : '',
    record.details
      ? Object.entries(record.details)
          .map(([key, value]) => `${key}: ${value}`)
          .join('\n')
      : '',
    !record.items ? 'Ожидает решения владельца в разделе «Обращения».' : '',
    record.reason || record.comment
      ? `Запрос: ${String(record.reason || record.comment).slice(0, 2000)}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
  const results = [];
  if (process.env.ADMIN_EMAIL && mailConfigured()) {
    try {
      await sendMail({
        to: process.env.ADMIN_EMAIL,
        subject: `${record.items ? 'Новый заказ' : 'Новая заявка'} ${record.reference} · The Family Auto`,
        text: message,
      });
      results.push({ email: 'sent' });
    } catch {
      results.push({ email: 'failed' });
    }
  }
  if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
    try {
      const response = await fetch(
        `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`,
        {
          method: 'POST',
          signal: AbortSignal.timeout(8000),
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT_ID, text: message }),
        },
      );
      results.push({ telegram: response.ok ? 'sent' : 'failed' });
    } catch {
      results.push({ telegram: 'failed' });
    }
  }
  return results;
}
