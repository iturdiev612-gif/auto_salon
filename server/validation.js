export function normalizePhone(value) {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.startsWith('996')) digits = digits.slice(3);
  if (digits.length > 9 && digits.startsWith('0')) digits = digits.slice(1);
  return digits.length === 9 ? `+996${digits}` : '';
}

// Plain mailbox addresses only: do not let mail-header syntax enter recipient fields.
export function validEmail(value) {
  return (
    typeof value === 'string' &&
    value.length <= 254 &&
    value.split('@')[0].length <= 64 &&
    /^[^\s@()<>,;:\\"[\]]+@(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?$/u.test(
      value,
    )
  );
}

export function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function bishkekDay(now = new Date()) {
  return new Date(now.getTime() + 6 * 3600000).toISOString().slice(0, 10);
}

export function validMoney(value, allowZero = false) {
  const cents = Math.round(value * 100);
  return (
    Number.isFinite(value) &&
    (allowZero ? cents >= 0 : cents > 0) &&
    Number.isSafeInteger(cents) &&
    Math.abs(value * 100 - cents) < 0.000001
  );
}

export function validImage(value) {
  if (typeof value !== 'string' || value.length > 2048) return false;
  if (value.startsWith('/') && !value.startsWith('//') && !value.includes('\\')) return true;
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}
