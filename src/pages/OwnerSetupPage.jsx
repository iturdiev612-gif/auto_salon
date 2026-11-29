import { useState } from 'react';
import { api } from '../lib/api.js';
import PageHeader from '../components/PageHeader.jsx';
import AnimatedPassword, { AnimatedEmail } from '../components/AnimatedCredentials.jsx';
export default function OwnerSetupPage({ navigate }) {
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  return (
    <main className="auth-page">
      <PageHeader navigate={navigate} backLabel="На главную" />
      <section className="auth-panel">
        <div className="auth-box">
          <h1>Настройка владельца</h1>
          {done ? (
            <>
              <p role="status">Доступ владельца создан. Войдите с указанной почтой и паролем.</p>
              <button className="button button-lime" onClick={() => navigate('/owner/access')}>
                Войти в кабинет владельца
              </button>
            </>
          ) : (
            <>
              <p>
                Первый запуск по закрытому коду, переданному владельцу отдельно. Укажите личную
                почту и придумайте пароль владельца.
              </p>
              <form
                className="auth-form"
                autoComplete="off"
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (busy) return;
                  const form = new FormData(event.currentTarget);
                  const body = {
                    name: form.get('owner-display-name'),
                    email: String(form.get('setup-address') || '')
                      .trim()
                      .toLowerCase(),
                    adminSecret: form.get('setup-key'),
                    password: form.get('setup-passphrase'),
                  };
                  setBusy(true);
                  setError('');
                  try {
                    await api('/api/auth/owner/setup', {
                      method: 'POST',
                      body: JSON.stringify(body),
                    });
                    setDone(true);
                  } catch (error) {
                    setError(error.message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <fieldset disabled={busy}>
                  <label>
                    Имя владельца
                    <input name="owner-display-name" autoComplete="off" required maxLength="100" />
                  </label>
                  <AnimatedEmail
                    id="first-owner-address"
                    name="setup-address"
                    label="Почта владельца"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                  <AnimatedPassword
                    id="first-owner-key"
                    name="setup-key"
                    label="Закрытый код настройки"
                    minLength={1}
                    showStrength={false}
                  />
                  <AnimatedPassword
                    id="first-owner-passphrase"
                    name="setup-passphrase"
                    label="Придумайте пароль владельца"
                    autoComplete="new-password"
                    minLength={12}
                  />
                  {error && (
                    <p className="auth-error" role="alert">
                      {error}
                    </p>
                  )}
                  <button className="button button-lime" disabled={busy}>
                    {busy ? 'Сохраняем…' : 'Создать доступ владельца'}
                  </button>
                </fieldset>
              </form>
              <button
                type="button"
                className="auth-switch"
                onClick={() => navigate('/owner/access')}
              >
                Уже настроено? Войти
              </button>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
