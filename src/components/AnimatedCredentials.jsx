import { useId, useState } from 'react';
import useManualCredential from '../lib/useManualCredential.js';

const texts = {
  ru: {
    show: 'Показать пароль',
    hide: 'Скрыть пароль',
    levels: ['Введите пароль', 'Слабый', 'Средний', 'Хороший', 'Надёжный'],
    rules: '8+ символов, разные регистры, цифра и знак',
    email: 'Формат email верный',
  },
  kg: {
    show: 'Сырсөздү көрсөтүү',
    hide: 'Сырсөздү жашыруу',
    levels: ['Сырсөз жазыңыз', 'Алсыз', 'Орточо', 'Жакшы', 'Ишенимдүү'],
    rules: '8+ белги, чоң/кичине тамга, сан жана символ',
    email: 'Почтанын форматы туура',
  },
  en: {
    show: 'Show password',
    hide: 'Hide password',
    levels: ['Enter a password', 'Weak', 'Fair', 'Good', 'Strong'],
    rules: '8+ characters, mixed case, number and symbol',
    email: 'Valid email format',
  },
};
function strength(value) {
  if (!value) return 0;
  if (value.length < 8) return 1;
  return (
    1 +
    Number(/\p{Ll}/u.test(value) && /\p{Lu}/u.test(value)) +
    Number(/\d/.test(value)) +
    Number(/[^\p{L}\p{N}\s]/u.test(value))
  );
}
export function AnimatedEmail({
  label,
  lang = 'ru',
  value = '',
  onChange,
  readOnly = false,
  id: suppliedId,
  name = 'email',
  autoComplete = 'off',
  manualEntry = true,
}) {
  const generatedId = useId(),
    id = suppliedId || generatedId,
    t = texts[lang] || texts.ru;
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  const manual = useManualCredential(manualEntry, readOnly, () =>
    onChange?.({ target: { value: '' }, currentTarget: { value: '' } }),
  );
  return (
    <div className="credential-field">
      <label htmlFor={id}>{label}</label>
      <div className={`credential-input ${valid ? 'email-valid' : ''}`}>
        <input
          {...manual}
          id={id}
          name={name}
          type="email"
          required
          maxLength="254"
          defaultValue={value}
          onInput={onChange}
          autoComplete={autoComplete}
          data-lpignore="true"
          data-1p-ignore="true"
          data-bwignore="true"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="name@example.com"
        />
        <span
          className="email-check"
          role={valid ? 'status' : undefined}
          aria-label={valid ? t.email : undefined}
          aria-hidden={!valid}
        >
          ✓
        </span>
      </div>
    </div>
  );
}
// Interactive adaptation of the supplied Password Strength study (no demo typing).
export default function AnimatedPassword({
  label,
  lang = 'ru',
  name = 'password',
  autoComplete = 'off',
  minLength = 8,
  showStrength = true,
  id: suppliedId,
  manualEntry = true,
}) {
  const [value, setValue] = useState(''),
    [shown, setShown] = useState(false);
  const generatedId = useId(),
    id = suppliedId || generatedId,
    t = texts[lang] || texts.ru,
    score = strength(value);
  const manual = useManualCredential(manualEntry, false, () => setValue(''));
  return (
    <div className="credential-field password-widget" data-score={score}>
      <label htmlFor={id}>{label}</label>
      <div className="credential-input">
        <input
          {...manual}
          id={id}
          name={name}
          type={shown ? 'text' : 'password'}
          defaultValue=""
          onInput={(event) => setValue(event.currentTarget.value)}
          required
          minLength={minLength}
          maxLength="128"
          autoComplete={autoComplete}
          data-lpignore="true"
          data-1p-ignore="true"
          data-bwignore="true"
          placeholder="Введите пароль"
          aria-describedby={showStrength ? `${id}-strength` : undefined}
        />
        <button
          className={`password-eye ${shown ? 'is-shown' : ''}`}
          type="button"
          aria-label={shown ? t.hide : t.show}
          aria-pressed={shown}
          onClick={() => setShown(!shown)}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" />
            <circle className="eye-pupil" cx="12" cy="12" r="2.7" />
            <path className="eye-slash" d="m4 4 16 16" />
          </svg>
        </button>
      </div>
      {showStrength && (
        <div id={`${id}-strength`} className="password-strength">
          <div
            className="strength-bars"
            role="meter"
            aria-label={label}
            aria-valuemin="0"
            aria-valuemax="4"
            aria-valuenow={score}
            aria-valuetext={t.levels[score]}
          >
            {[0, 1, 2, 3].map((index) => (
              <i key={index}>
                <b
                  style={{
                    transform: `scaleX(${index < score ? 1 : 0})`,
                    transitionDelay: `${index * 45}ms`,
                  }}
                />
              </i>
            ))}
          </div>
          <div className="strength-caption">
            <span key={score}>{t.levels[score]}</span>
            <small>{t.rules}</small>
          </div>
        </div>
      )}
    </div>
  );
}
