import React, { useEffect, useState } from 'react';
import BrandMark from '../components/BrandMark.jsx';
import PhoneInput from '../components/PhoneInput.jsx';
import LanguageSwitch from '../components/LanguageSwitch.jsx';
import { api } from '../lib/api.js';
import AnimatedPassword, { AnimatedEmail } from '../components/AnimatedCredentials.jsx';

const authText = {
  ru: {
    login: 'Вход в THE FAMILY AUTO',
    register: 'Создать аккаунт',
    intro: 'Сохраняйте автомобили, бронируйте просмотр и оформляйте заказы.',
    name: 'Ваше имя',
    phone: 'Номер телефона',
    email: 'Электронная почта',
    password: 'Пароль',
    submitLogin: 'Войти',
    submitRegister: 'Зарегистрироваться',
    switchLogin: 'Уже есть аккаунт? Войти',
    switchRegister: 'Нет аккаунта? Зарегистрироваться',
    error: 'Не удалось выполнить вход',
    back: '← Вернуться в автосалон',
    social: 'Или войдите через',
    terms: 'Я принимаю условия использования и политику конфиденциальности',
    note: 'Вход по SMS и Telegram ещё не подключён. Номер сохранится для связи по заказу. Google/GitHub требуют настройки ключей.',
  },
  kg: {
    login: 'THE FAMILY AUTO аккаунты',
    register: 'Аккаунт түзүү',
    intro: 'Унааларды сактап, көрүүгө жазылып, буйрутма бериңиз.',
    name: 'Атыңыз',
    phone: 'Телефон номери',
    email: 'Электрондук почта',
    password: 'Сырсөз',
    submitLogin: 'Кирүү',
    submitRegister: 'Катталуу',
    switchLogin: 'Аккаунтуңуз барбы? Кириңиз',
    switchRegister: 'Аккаунт жокпу? Катталыңыз',
    error: 'Кирүү ишке ашкан жок',
    back: '← Автосалонго кайтуу',
    social: 'Же бул аркылуу кириңиз',
    terms: 'Колдонуу шарттарын жана купуялык саясатын кабыл алам',
    note: 'SMS жана Telegram аркылуу кирүү азырынча туташтырыла элек. Телефон буйрутма боюнча байланыш үчүн сакталат.',
  },
  en: {
    login: 'Sign in to THE FAMILY AUTO',
    register: 'Create an account',
    intro: 'Save cars, book a viewing and place orders.',
    name: 'Your name',
    phone: 'Phone number',
    email: 'Email address',
    password: 'Password',
    submitLogin: 'Sign in',
    submitRegister: 'Create account',
    switchLogin: 'Already registered? Sign in',
    switchRegister: 'New here? Create an account',
    error: 'Could not sign in',
    back: '← Back to the showroom',
    social: 'Or continue with',
    terms: 'I accept the terms of use and privacy policy',
    note: 'SMS and Telegram sign-in are not connected yet. Your phone number is saved for order contact.',
  },
};

const resetText = {
  ru: {
    title: 'Восстановление пароля',
    intro:
      'Укажите почту вашего аккаунта. Мы отправим шестизначный код для создания нового пароля.',
    step1: 'Шаг 1 из 2 · Электронная почта',
    step2: 'Шаг 2 из 2 · Проверка кода',
    code: 'Код из письма',
    password: 'Новый пароль',
    confirm: 'Повторите новый пароль',
    send: 'Отправить код',
    save: 'Сохранить пароль',
    resend: 'Отправить код ещё раз',
    change: 'Изменить email',
    wait: 'Повторная отправка через',
    seconds: 'с',
    hint: 'Код действует 15 минут. Проверьте также папку «Спам».',
    sent: 'Если аккаунт с такой почтой существует, код отправлен. Введите его ниже.',
    success: 'Пароль изменён. Войдите с новым паролем.',
    forgot: 'Забыли пароль?',
    help: 'Помощь со входом',
    mismatch: 'Пароли не совпадают.',
    notConfigured:
      'Восстановление по почте пока недоступно. Попробуйте позже или обратитесь за помощью.',
    invalid: 'Код неверный или срок его действия истёк. Проверьте код или запросите новый.',
    blocked: 'Слишком много попыток. Запросите новый код.',
    sendError: 'Не удалось отправить письмо. Попробуйте ещё раз позже.',
  },
  kg: {
    title: 'Сырсөздү калыбына келтирүү',
    intro: 'Аккаунтуңуздун почтасын жазыңыз. Жаңы сырсөз түзүү үчүн алты орундуу код жөнөтөбүз.',
    step1: '1-кадам · Электрондук почта',
    step2: '2-кадам · Кодду текшерүү',
    code: 'Каттагы код',
    password: 'Жаңы сырсөз',
    confirm: 'Жаңы сырсөздү кайталаңыз',
    send: 'Код жөнөтүү',
    save: 'Сырсөздү сактоо',
    resend: 'Кодду кайра жөнөтүү',
    change: 'Почтаны өзгөртүү',
    wait: 'Кайра жөнөтүүгө чейин',
    seconds: 'сек',
    hint: 'Код 15 мүнөт жарактуу. «Спам» папкасын да текшериңиз.',
    sent: 'Ушул почта менен аккаунт бар болсо, код жөнөтүлдү. Төмөндө кодду жазыңыз.',
    success: 'Сырсөз өзгөртүлдү. Жаңы сырсөз менен кириңиз.',
    forgot: 'Сырсөздү унуттуңузбу?',
    help: 'Кирүү боюнча жардам',
    mismatch: 'Сырсөздөр дал келбейт.',
    notConfigured:
      'Почта аркылуу калыбына келтирүү азырынча жеткиликсиз. Кийинчерээк аракет кылыңыз же жардам сураңыз.',
    invalid: 'Код туура эмес же мөөнөтү бүттү. Кодду текшериңиз же жаңысын сураңыз.',
    blocked: 'Аракеттер өтө көп. Жаңы код сураңыз.',
    sendError: 'Кат жөнөтүлгөн жок. Кийинчерээк кайра аракет кылыңыз.',
  },
  en: {
    title: 'Reset your password',
    intro: 'Enter your account email. We will send a six-digit code to create a new password.',
    step1: 'Step 1 of 2 · Email',
    step2: 'Step 2 of 2 · Verify code',
    code: 'Email verification code',
    password: 'New password',
    confirm: 'Confirm new password',
    send: 'Send code',
    save: 'Save password',
    resend: 'Resend code',
    change: 'Change email',
    wait: 'Resend available in',
    seconds: 's',
    hint: 'Your code expires in 15 minutes. Please also check your spam folder.',
    sent: 'If an account exists with this email, a code has been sent. Enter it below.',
    success: 'Your password has been changed. Sign in with your new password.',
    forgot: 'Forgot password?',
    help: 'Help signing in',
    mismatch: 'Passwords do not match.',
    notConfigured:
      'Email recovery is not available yet. Please try again later or contact us for help.',
    invalid: 'The code is incorrect or expired. Check it or request a new one.',
    blocked: 'Too many attempts. Request a new code.',
    sendError: 'The email could not be sent. Please try again later.',
  },
};

const ownerText = {
  ru: {
    title: 'Вход в админ-панель',
    intro: 'Войдите аккаунтом владельца, чтобы управлять заявками, автомобилями и финансами.',
    badge: 'Владелец компании',
    submit: 'Войти в админ-панель',
    entry: 'Вход в админ-панель',
    customer: 'Вход покупателя',
  },
  kg: {
    title: 'Башкаруу панелине кирүү',
    intro: 'Өтүнмөлөрдү, унааларды жана каржыны башкаруу үчүн ээсинин аккаунту менен кириңиз.',
    badge: 'Компаниянын ээси',
    submit: 'Башкаруу панелине кирүү',
    entry: 'Башкаруу панелине кирүү',
    customer: 'Кардар катары кирүү',
  },
  en: {
    title: 'Admin sign in',
    intro: 'Sign in with the owner account to manage enquiries, vehicles and finances.',
    badge: 'Company owner',
    submit: 'Open admin panel',
    entry: 'Admin sign in',
    customer: 'Customer sign in',
  },
};

const loginHelp = {
  ru: {
    customer:
      'Входите с любой почтой и паролем, с которыми вы зарегистрировались на этом сайте. Для новой почты сначала создайте аккаунт.',
    owner:
      'Введите выданный логин точно: пропущенная буква означает другой аккаунт. Пароль можно вставить из сохранённой записи.',
    ownerRequired:
      'Этот аккаунт покупателя. Проверьте написание почты владельца: адрес должен полностью совпадать с выданным логином.',
  },
  kg: {
    customer:
      'Бул сайтта катталган почтаңыз жана сырсөзүңүз менен кириңиз. Жаңы почта үчүн адегенде аккаунт түзүңүз.',
    owner:
      'Берилген логинди так жазыңыз: бир тамга түшүп калса, башка аккаунт болот. Сакталган сырсөздү көчүрүп койсоңуз болот.',
    ownerRequired:
      'Бул кардардын аккаунту. Ээсинин почтасын текшериңиз: дарек берилген логинге толук дал келиши керек.',
  },
  en: {
    customer:
      'Sign in with any email and password you registered on this site. Create an account first if your email is new here.',
    owner:
      'Enter the supplied login exactly: a missing letter identifies a different account. You can paste your saved password.',
    ownerRequired:
      'This is a customer account. Check the owner email: it must exactly match the supplied login.',
  },
};
const autofillText = {
  ru: {
    manual: 'Введите свою почту и пароль.',
    cookies: 'Браузер не сохранил вход. Разрешите cookie для этого сайта и повторите вход.',
  },
  kg: {
    manual: 'Өз почтаңызды жана сырсөзүңүздү жазыңыз.',
    cookies:
      'Браузер кирүүнү сактаган жок. Бул сайт үчүн cookie файлдарына уруксат берип, кайра кириңиз.',
  },
  en: {
    manual: 'Enter your own email and password.',
    cookies:
      'Your browser did not save the session. Allow cookies for this site and sign in again.',
  },
};

export default function AuthPage({
  mode = 'login',
  lang = 'ru',
  onLanguageChange,
  onAuth,
  onNavigate,
  ownerOnly = false,
  setupPath,
}) {
  const [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false),
    [sent, setSent] = useState(false),
    [email, setEmail] = useState(''),
    [code, setCode] = useState('');
  const [until, setUntil] = useState(0),
    [remaining, setRemaining] = useState(0);
  const t = authText[lang] || authText.ru,
    r = resetText[lang] || resetText.ru,
    o = ownerText[lang] || ownerText.ru,
    isRegister = !ownerOnly && mode === 'register';
  const h = loginHelp[lang] || loginHelp.ru;
  const a = autofillText[lang] || autofillText.ru,
    scope = ownerOnly ? 'owner-access' : isRegister ? 'customer-signup' : 'customer-signin';
  const emailName = `${scope}-address`,
    passwordName = `${scope}-secret`;
  const providers = ['google', 'github'].filter(
    (provider) =>
      (provider === 'google'
        ? import.meta.env.VITE_GOOGLE_OAUTH_ENABLED
        : import.meta.env.VITE_GITHUB_OAUTH_ENABLED) === 'true',
  );
  useEffect(() => {
    if (!until) {
      setRemaining(0);
      return;
    }
    const tick = () => setRemaining(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [until]);
  const resetError = (result) =>
    ({
      MAIL_NOT_CONFIGURED: 'notConfigured',
      RESET_INVALID: 'invalid',
      RESET_BLOCKED: 'blocked',
      MAIL_SEND_FAILED: 'sendError',
    })[result.code] || 'sendError';
  const sendCode = async (requestedEmail) => {
    const address = String(requestedEmail ?? email)
      .trim()
      .toLowerCase();
    const result = await api('/api/auth/reset/request', {
      method: 'POST',
      body: JSON.stringify({ email: address, lang }),
    }).catch((error) => {
      error.resetKey = resetError(error);
      throw error;
    });
    setEmail(address);
    setSent(true);
    setCode('');
    setNotice('sent');
    setUntil(Date.now() + (result.retryAfter || 60) * 1000);
  };
  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setError('');
    setNotice('');
    const requiredFields =
      forgot && !sent
        ? [emailName]
        : forgot && sent
          ? [passwordName, 'confirmPassword']
          : [emailName, passwordName];
    const missing = requiredFields
      .map((name) => event.currentTarget.elements.namedItem(name))
      .find((input) => input && (input.readOnly || !input.value));
    if (missing) {
      missing.focus();
      setError(a.manual);
      return;
    }
    const form = new FormData(event.currentTarget);
    if (forgot && sent && form.get(passwordName) !== form.get('confirmPassword')) {
      setError('mismatch');
      return;
    }
    setBusy(true);
    try {
      if (forgot) {
        if (!sent) {
          await sendCode(form.get(emailName));
          return;
        }
        await api('/api/auth/reset/confirm', {
          method: 'POST',
          body: JSON.stringify({ email, code, password: form.get(passwordName) }),
        }).catch((error) => {
          error.resetKey =
            error.code === 'RESET_BLOCKED'
              ? 'blocked'
              : error.status === 400
                ? 'invalid'
                : 'sendError';
          throw error;
        });
        setForgot(false);
        setSent(false);
        setCode('');
        setUntil(0);
        setNotice('success');
        return;
      }
      // Password managers can update DOM values without dispatching React input events.
      const payload = {
        name: form.get('name') || '',
        phone: form.get('phone') || '',
        password: form.get(passwordName),
        email: String(form.get(emailName) || '')
          .trim()
          .toLowerCase(),
        mode: isRegister ? 'register' : 'login',
        terms: form.get('terms') || '',
        ownerLogin: ownerOnly,
        customerLogin: !ownerOnly,
      };
      const result = await api('/api/auth', { method: 'POST', body: JSON.stringify(payload) });
      const session = await api('/api/me').catch((error) => {
        if (error.status === 401) throw new Error(a.cookies);
        throw error;
      });
      onAuth({ ...result, user: session });
    } catch (e) {
      setError(
        e.code === 'OWNER_ACCOUNT_REQUIRED' ? h.ownerRequired : e.resetKey || e.message || t.error,
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="auth-page">
      <div className="auth-toolbar">
        <a
          className="auth-back"
          href="/"
          onClick={(event) => {
            event.preventDefault();
            onNavigate('/');
          }}
        >
          {t.back}
        </a>
        <LanguageSwitch lang={lang} onChange={onLanguageChange} />
      </div>
      <section className="auth-panel">
        <div className="auth-box">
          <a
            className="auth-brand"
            href="/"
            onClick={(event) => {
              event.preventDefault();
              onNavigate('/');
            }}
          >
            <BrandMark />
            <span>
              THE FAMILY <b>AUTO</b>
              <small>PREMIUM AUTOMOBILES · BISHKEK</small>
            </span>
          </a>
          {forgot && <span className="reset-step">{sent ? r.step2 : r.step1}</span>}
          {ownerOnly && !forgot && <span className="owner-login-badge">{o.badge}</span>}
          <h1>{forgot ? r.title : ownerOnly ? o.title : isRegister ? t.register : t.login}</h1>
          <p className="reset-intro">{forgot ? r.intro : ownerOnly ? o.intro : t.intro}</p>
          {!forgot && !ownerOnly && providers.length > 0 && (
            <>
              <div className="auth-providers">
                {providers.map((provider) => (
                  <button
                    key={provider}
                    type="button"
                    onClick={() => {
                      location.href = '/api/oauth/' + provider;
                    }}
                    disabled={busy}
                  >
                    {provider === 'google' ? 'Google' : 'GitHub'}
                  </button>
                ))}
              </div>
              <div className="auth-divider">
                <span />
                {t.social}
                <span />
              </div>
            </>
          )}
          <form
            id={`${scope}-auth-form`}
            className="auth-form"
            autoComplete="off"
            onSubmit={submit}
          >
            <fieldset disabled={busy}>
              {!forgot && isRegister && (
                <label>
                  {t.name}
                  <input name="name" maxLength="100" required autoComplete="name" />
                </label>
              )}
              {!forgot && isRegister && (
                <label>
                  {t.phone}
                  <PhoneInput />
                </label>
              )}
              <AnimatedEmail
                id={`${scope}-address`}
                name={emailName}
                label={t.email}
                lang={lang}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                readOnly={forgot && sent}
              />
              {forgot && sent && (
                <>
                  <label>
                    {r.code}
                    <input
                      className="reset-code"
                      name="code"
                      value={code}
                      onChange={(event) =>
                        setCode(event.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      minLength="6"
                      maxLength="6"
                      required
                      autoComplete="one-time-code"
                      autoFocus
                      placeholder="000000"
                    />
                  </label>
                  <p className="reset-hint">{r.hint}</p>
                </>
              )}
              {(!forgot || sent) && (
                <AnimatedPassword
                  key={forgot ? 'reset-password' : mode}
                  id={`${scope}-${forgot ? 'new-password' : 'secret'}`}
                  name={passwordName}
                  label={forgot ? r.password : t.password}
                  lang={lang}
                  minLength={isRegister || forgot ? 8 : 1}
                  showStrength={isRegister || forgot}
                  autoComplete={isRegister || forgot ? 'new-password' : 'off'}
                />
              )}
              {forgot && sent && (
                <AnimatedPassword
                  name="confirmPassword"
                  label={r.confirm}
                  lang={lang}
                  autoComplete="new-password"
                  showStrength={false}
                />
              )}
              {!forgot && isRegister && (
                <label className="auth-terms">
                  <input name="terms" type="checkbox" required value="on" />
                  <span>
                    {t.terms}{' '}
                    <a href="/terms" target="_blank" rel="noreferrer">
                      {lang === 'en' ? 'Terms' : lang === 'kg' ? 'Шарттар' : 'Условия'}
                    </a>{' '}
                    ·{' '}
                    <a href="/privacy" target="_blank" rel="noreferrer">
                      {lang === 'en'
                        ? 'Privacy'
                        : lang === 'kg'
                          ? 'Купуялык'
                          : 'Конфиденциальность'}
                    </a>
                  </span>
                </label>
              )}
              {error && (
                <div className="auth-error" role="alert">
                  {r[error] || error}
                </div>
              )}
              {notice && (
                <div className="auth-success" role="status">
                  {r[notice]}
                </div>
              )}
              <button className="button button-lime auth-submit" type="submit" disabled={busy}>
                {busy
                  ? '…'
                  : forgot
                    ? sent
                      ? r.save
                      : r.send
                    : isRegister
                      ? t.submitRegister
                      : ownerOnly
                        ? o.submit
                        : t.submitLogin}
              </button>
              {forgot && sent && (
                <div className="reset-actions">
                  <button
                    type="button"
                    disabled={remaining > 0 || busy}
                    onClick={async () => {
                      if (busy || remaining > 0) return;
                      setBusy(true);
                      setError('');
                      try {
                        await sendCode();
                      } catch (e) {
                        setError(e.resetKey || 'sendError');
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {remaining > 0 ? r.wait + ' ' + remaining + ' ' + r.seconds : r.resend}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSent(false);
                      setNotice('');
                      setError('');
                      setCode('');
                    }}
                  >
                    {r.change}
                  </button>
                </div>
              )}
            </fieldset>
          </form>
          {!forgot && (
            <button
              type="button"
              className="auth-switch"
              onClick={() => {
                setForgot(true);
                setError('');
                setNotice('');
              }}
            >
              {r.forgot}
            </button>
          )}
          {forgot && (
            <button
              type="button"
              className="auth-switch"
              onClick={() => {
                setForgot(false);
                setSent(false);
                setError('');
                setNotice('');
              }}
            >
              ← {t.submitLogin}
            </button>
          )}
          {!forgot && !ownerOnly && (
            <button
              type="button"
              className="auth-switch"
              onClick={() => onNavigate((isRegister ? '/login' : '/register') + location.search)}
            >
              {isRegister ? t.switchLogin : t.switchRegister}
            </button>
          )}
          {!forgot && ownerOnly && setupPath && (
            <a
              className="owner-login-link"
              href={setupPath}
              onClick={(event) => {
                event.preventDefault();
                onNavigate(setupPath);
              }}
            >
              Первая настройка владельца
            </a>
          )}
          {forgot && (
            <a
              className="auth-help"
              href="https://api.whatsapp.com/send?phone=996999425453"
              target="_blank"
              rel="noreferrer"
            >
              {r.help}
            </a>
          )}
        </div>
      </section>
    </main>
  );
}
