const input = process.argv[2];
if (!input) {
  console.error('Использование: npm run check:deployment -- https://ваш-сайт.vercel.app');
  process.exit(1);
}
try {
  const url = new URL('/api/health', input);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
    throw Error('Укажите обычный адрес сайта без паролей и ключей.');
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  const data = await response.json();
  if (!response.ok || !('ready' in data))
    throw Error('Проверка состояния недоступна. Сначала опубликуйте обновлённый код.');
  for (const [key, label] of [
    ['catalog', 'Показ карточек каталога'],
    ['inquiries', 'Сохранение обращений'],
    ['accounts', 'Аккаунты'],
    ['owner', 'Доступ владельца'],
    ['passwordReset', 'Почтовое восстановление'],
  ])
    console.log(`${data[key] ? 'OK' : 'НУЖНА НАСТРОЙКА'}: ${label}`);
  if (data.catalogSource === 'sample')
    console.log('Каталог демонстрационный. Для реального наличия подключите постоянную базу.');
  if (!data.catalog || !data.inquiries)
    console.log('Проверьте TFA_STORE_URL / TFA_STORE_TOKEN и доступность базы.');
  if (!data.accounts) console.log('Проверьте JWT_SECRET: случайная строка длиной от 32 символов.');
  if (!data.owner)
    console.log(
      'Проверьте ADMIN_EMAIL и создайте аккаунт владельца через /owner/setup. Локальный аккаунт сам не переносится на хостинг.',
    );
  if (!data.passwordReset) console.log('Для восстановления пароля настройте SMTP или Resend.');
  process.exitCode = data.ready && data.passwordReset ? 0 : 2;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
