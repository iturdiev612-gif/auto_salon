export async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(path, {
      credentials: 'include',
      signal: AbortSignal.timeout(20000),
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
  } catch {
    throw new Error('Не удалось связаться с сервером. Проверьте интернет и повторите попытку.');
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('Сервис временно недоступен. Попробуйте позже или свяжитесь с автосалоном.');
  }
  if (!response.ok) {
    const message =
      response.status >= 500
        ? 'Сервис временно недоступен. Запрос не выполнен. Попробуйте позже или свяжитесь с автосалоном.'
        : data.error || 'Не удалось выполнить запрос';
    const error = new Error(message);
    error.code = data.code;
    error.status = response.status;
    throw error;
  }
  return data;
}
