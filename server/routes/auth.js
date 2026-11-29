import { randomBytes, randomInt, createHmac, timingSafeEqual } from 'node:crypto';
import { reply } from '../http.js';
import { saveStore } from '../store.js';
import {
  tokenFor,
  requireUser,
  effectiveRole,
  sendCookie,
  hashPassword,
  verifyPassword,
} from '../auth.js';
import { signingSecret } from '../runtime.js';
import { mailConfigured } from '../mail.js';
import { sendPasswordReset } from '../notifications.js';
import { validEmail, normalizePhone } from '../validation.js';

export async function handleAuth({ req, res, method, body, store, route }) {
  if (method === 'POST' && route === 'auth/reset/request') {
    const email = String(body.email || '')
      .trim()
      .toLowerCase();
    if (!validEmail(email)) return reply(res, 400, { error: 'Введите действующий email' });
    if (!mailConfigured())
      return reply(res, 503, {
        code: 'MAIL_NOT_CONFIGURED',
        error: 'Отправка кодов ещё не подключена. Настройте почтовый сервис автосалона.',
      });
    const user = store.users.find((item) => item.email === email);
    if (user) {
      try {
        const recentReset = store.resetTokens.find(
          (item) => item.email === email && item.sentAt > Date.now() - 60_000,
        );
        if (recentReset)
          return reply(res, 200, {
            ok: true,
            retryAfter: 60,
            expiresIn: 900,
            message: 'Если аккаунт существует, код восстановления отправлен на email.',
          });

        const code = String(randomInt(0, 1000000)).padStart(6, '0');
        const codeHash = createHmac('sha256', signingSecret())
          .update(`${email}:${code}`)
          .digest('hex');
        store.resetTokens = store.resetTokens.filter(
          (item) => item.email !== email && item.expiresAt > Date.now(),
        );
        store.resetTokens.push({
          email,
          codeHash,
          sentAt: Date.now(),
          expiresAt: Date.now() + 15 * 60 * 1000,
        });
        await saveStore(store);
        await sendPasswordReset(email, code, body.lang);
      } catch {
        store.resetTokens = store.resetTokens.filter((item) => item.email !== email);
        try {
          await saveStore(store);
        } catch {
          /* Return failure even if cleanup cannot be persisted. */
        }
        return reply(res, 503, {
          code: 'MAIL_SEND_FAILED',
          error: 'Не удалось отправить письмо. Попробуйте позже или свяжитесь с автосалоном.',
        });
      }
    }
    return reply(res, 200, {
      ok: true,
      retryAfter: 60,
      expiresIn: 900,
      message: 'Если аккаунт существует, код восстановления отправлен на email.',
    });
  }
  if (method === 'POST' && route === 'auth/reset/confirm') {
    const email = String(body.email || '')
      .trim()
      .toLowerCase();
    const code = String(body.code || '').trim();
    const password = String(body.password || '');
    if (password.length < 8 || !/^\d{6}$/.test(code))
      return reply(res, 400, { error: 'Введите шестизначный код и пароль не короче 8 символов' });
    const reset = store.resetTokens.find(
      (item) => item.email === email && item.expiresAt > Date.now(),
    );
    if (!reset)
      return reply(res, 400, {
        code: 'RESET_INVALID',
        error: 'Код неверный или срок его действия истёк',
      });
    reset.attempts = Number(reset.attempts || 0) + 1;
    if (reset.attempts > 5) {
      store.resetTokens = store.resetTokens.filter((item) => item.email !== email);
      await saveStore(store);
      return reply(res, 400, {
        code: 'RESET_BLOCKED',
        error: 'Код заблокирован. Запросите новый.',
      });
    }
    const supplied = createHmac('sha256', signingSecret()).update(`${email}:${code}`).digest();
    const expected = Buffer.from(reset.codeHash || '', 'hex');
    if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
      await saveStore(store);
      return reply(res, 400, {
        code: 'RESET_INVALID',
        error: 'Код неверный или срок его действия истёк',
      });
    }
    const user = store.users.find((item) => item.email === email);
    if (!user) return reply(res, 400, { error: 'Аккаунт не найден' });
    user.salt = randomBytes(16).toString('hex');
    user.passwordHash = await hashPassword(password, user.salt);
    user.passwordChangedAt = Date.now() + 1;
    store.resetTokens = store.resetTokens.filter((item) => item.email !== email);
    await saveStore(store);
    res.setHeader(
      'Set-Cookie',
      'tfa_token=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' +
        (process.env.NODE_ENV === 'production' ? '; Secure' : ''),
    );
    return reply(res, 200, { ok: true });
  }
  if (method === 'POST' && route === 'auth/owner/setup') {
    const email = String(body.email || '')
      .trim()
      .toLowerCase();
    const expected = Buffer.from(String(process.env.ADMIN_BOOTSTRAP_SECRET || ''));
    const supplied = Buffer.from(String(body.adminSecret || ''));
    if (
      !expected.length ||
      supplied.length !== expected.length ||
      !timingSafeEqual(expected, supplied) ||
      email !==
        String(process.env.ADMIN_EMAIL || '')
          .trim()
          .toLowerCase()
    )
      return reply(res, 403, { error: 'Данные настройки неверны' });
    if (store.users.some((user) => user.email === email && user.role === 'admin'))
      return reply(res, 409, {
        error: 'Доступ владельца уже настроен. Используйте страницу входа.',
      });
    if (String(body.password || '').length < 12)
      return reply(res, 400, { error: 'Пароль должен содержать не менее 12 символов' });
    const salt = randomBytes(16).toString('hex');
    const user = {
      email,
      name: String(body.name || 'Владелец')
        .trim()
        .slice(0, 100),
      role: 'admin',
      salt,
      passwordHash: await hashPassword(body.password, salt),
      passwordChangedAt: Date.now(),
    };
    store.users = store.users.filter((item) => item.email !== email);
    store.users.forEach((item) => {
      if (item.role === 'admin') item.role = 'user';
    });
    store.users.push(user);
    await saveStore(store);
    return reply(res, 201, { ok: true });
  }
  if (method === 'POST' && route === 'auth') {
    if (body.ownerLogin === true && body.mode === 'register')
      return reply(res, 400, {
        error: 'Для владельца доступен только вход в существующий аккаунт.',
      });
    if (
      body.ownerLogin === true &&
      !store.users.some((account) => effectiveRole(account) === 'admin')
    )
      return reply(res, 409, {
        code: 'OWNER_NOT_CONFIGURED',
        error: 'В этой установке ещё не настроен владелец. Выполните первую настройку владельца.',
      });
    const email = String(body.email || '')
      .trim()
      .toLowerCase();
    const registering = body.mode === 'register';
    if (!validEmail(email) || typeof body.password !== 'string' || !body.password.length)
      return reply(res, 400, { error: 'Укажите действующий email и пароль своего аккаунта' });
    if (registering && body.password.length < 8)
      return reply(res, 400, { error: 'Для нового аккаунта задайте пароль не короче 8 символов' });
    let user = store.users.find((item) => item.email === email);
    if (registering) {
      if (body.terms !== 'on')
        return reply(res, 400, { error: 'Подтвердите согласие с условиями использования' });
      const phone = normalizePhone(body.phone);
      if (!phone) return reply(res, 400, { error: 'Введите 9 цифр телефона после кода +996' });
      if (user) return reply(res, 409, { error: 'Аккаунт с таким email уже существует' });
      const adminEmail = String(process.env.ADMIN_EMAIL || '')
        .trim()
        .toLowerCase();
      const role = 'user';
      if (adminEmail && email === adminEmail)
        return reply(res, 403, {
          error: 'Этот адрес недоступен для регистрации. Воспользуйтесь входом.',
        });
      const salt = randomBytes(16).toString('hex');
      user = {
        email,
        name:
          String(body.name || email.split('@')[0])
            .trim()
            .slice(0, 100) || email.split('@')[0],
        phone,
        role,
        salt,
        passwordHash: await hashPassword(body.password, salt),
      };
      store.users.push(user);
      await saveStore(store);
    } else if (!user || !user.passwordHash || !(await verifyPassword(body.password, user)))
      return reply(res, 401, { error: 'Неверная почта или пароль' });

    if (body.ownerLogin === true && effectiveRole(user) !== 'admin')
      return reply(res, 403, {
        code: 'OWNER_ACCOUNT_REQUIRED',
        error:
          'Этот аккаунт покупателя. Проверьте написание почты владельца: адрес должен полностью совпадать с выданным логином.',
      });
    if (body.customerLogin === true && effectiveRole(user) === 'admin')
      return reply(res, 403, {
        code: 'CUSTOMER_ACCOUNT_REQUIRED',
        error: 'Это аккаунт владельца. Используйте отдельный закрытый вход.',
      });
    const token = tokenFor(user);
    sendCookie(res, token);
    return reply(res, 200, {
      token,
      user: { name: user.name, email: user.email, role: effectiveRole(user) },
    });
  }
  if (method === 'POST' && route === 'auth/oauth') {
    if (process.env.NODE_ENV === 'production')
      return reply(res, 503, {
        error: 'Демо-вход отключён. Настройте вход Google или GitHub перед публикацией.',
      });
    if (!['google', 'github'].includes(body.provider))
      return reply(res, 400, { error: 'Неизвестный OAuth provider' });
    const user = {
      name: `${body.provider[0].toUpperCase()}${body.provider.slice(1)} Demo`,
      email: `${body.provider}-demo@example.com`,
      role: 'user',
    };
    return reply(res, 200, { token: tokenFor(user), user, demo: true });
  }
  if (method === 'GET' && route === 'me') {
    const user = requireUser(req, res, false, store);
    if (!user) return;
    return reply(res, 200, { name: user.name, email: user.sub, role: user.role });
  }

  return reply(res, 404, { error: 'API endpoint не найден' });
}
