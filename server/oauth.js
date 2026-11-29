import { randomBytes, timingSafeEqual } from 'node:crypto';
import { getStore, saveStore } from './store.js';
import { tokenFor } from './auth.js';
import { reply } from './http.js';
function readCookie(req, name) {
  const prefix = `${name}=`;
  const value = (req.headers.cookie || '')
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix))
    ?.slice(prefix.length);
  try {
    return decodeURIComponent(value || '');
  } catch {
    return '';
  }
}
function oauthRedirect(res, provider, success = false, token = '') {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  const clearState = `tfa_oauth_${provider}=; HttpOnly; SameSite=Lax; Path=/api; Max-Age=0${secure}`;
  const cookies = [clearState];
  if (success)
    cookies.push(
      `tfa_token=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${secure}`,
    );
  res.setHeader('Set-Cookie', cookies);
  res.statusCode = 302;
  res.setHeader('Location', success ? '/?oauth=success' : '/login?oauth_error=1');
  return res.end();
}
function oauthCallbackUrl(req, provider) {
  const configured =
    process.env[provider === 'google' ? 'GOOGLE_OAUTH_CALLBACK_URL' : 'GITHUB_OAUTH_CALLBACK_URL'];
  const callbackPath = `/api/oauth/${provider}/callback`;
  const production = process.env.NODE_ENV === 'production';
  let candidate = configured;
  if (!candidate && process.env.VERCEL_URL)
    candidate = `https://${process.env.VERCEL_URL}${callbackPath}`;
  if (!candidate && !production) {
    const host = String(req.headers.host || 'localhost:5173');
    if (!/^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(host))
      throw new Error('Untrusted development host');
    candidate = `http://${host}${callbackPath}`;
  }
  const url = new URL(candidate);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && local && !production)) ||
    (production && local) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== callbackPath
  )
    throw new Error('Invalid OAuth callback configuration');
  return url.href;
}
export async function handleOAuth(req, res, provider, callback, query) {
  const clientId = process.env[provider === 'google' ? 'GOOGLE_CLIENT_ID' : 'GITHUB_CLIENT_ID'];
  const clientSecret =
    process.env[provider === 'google' ? 'GOOGLE_CLIENT_SECRET' : 'GITHUB_CLIENT_SECRET'];
  if (!clientId || !clientSecret)
    return reply(res, 503, {
      code: 'OAUTH_UNAVAILABLE',
      error: 'Вход через этот сервис пока недоступен. Используйте почту и пароль.',
    });
  const cookieName = `tfa_oauth_${provider}`;
  if (!callback) {
    const state = randomBytes(24).toString('hex');
    const redirectUri = oauthCallbackUrl(req, provider);
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    res.setHeader(
      'Set-Cookie',
      `${cookieName}=${state}; HttpOnly; SameSite=Lax; Path=/api; Max-Age=600${secure}`,
    );
    const params =
      provider === 'google'
        ? new URLSearchParams({
            client_id: clientId,
            redirect_uri: redirectUri,
            response_type: 'code',
            scope: 'openid email profile',
            state,
            prompt: 'select_account',
          })
        : new URLSearchParams({
            client_id: clientId,
            redirect_uri: redirectUri,
            scope: 'read:user user:email',
            state,
          });
    res.statusCode = 302;
    res.setHeader(
      'Location',
      provider === 'google'
        ? `https://accounts.google.com/o/oauth2/v2/auth?${params}`
        : `https://github.com/login/oauth/authorize?${params}`,
    );
    return res.end();
  }

  const stateCookie = readCookie(req, cookieName);
  const expectedState = Buffer.from(stateCookie);
  const suppliedState = Buffer.from(String(query.state || ''));
  if (
    !expectedState.length ||
    expectedState.length !== suppliedState.length ||
    !timingSafeEqual(expectedState, suppliedState)
  )
    return oauthRedirect(res, provider);
  if (query.error || !query.code) return oauthRedirect(res, provider);

  try {
    let profile;
    if (provider === 'google') {
      const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        signal: AbortSignal.timeout(10000),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code: query.code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: oauthCallbackUrl(req, provider),
          grant_type: 'authorization_code',
        }),
      });
      const tokens = await tokenResponse.json();
      if (!tokenResponse.ok || !tokens.access_token)
        throw new Error('Google token exchange failed');
      const userResponse = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        signal: AbortSignal.timeout(10000),
        headers: { Authorization: `Bearer ${tokens.access_token}` },
      });
      profile = await userResponse.json();
      if (!userResponse.ok || profile.email_verified !== true)
        throw new Error('Google email is not verified');
    } else {
      const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        signal: AbortSignal.timeout(10000),
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: query.code,
          client_id: clientId,
          client_secret: clientSecret,
        }),
      });
      const tokens = await tokenResponse.json();
      if (!tokenResponse.ok || !tokens.access_token)
        throw new Error('GitHub token exchange failed');
      const headers = {
        Authorization: `Bearer ${tokens.access_token}`,
        'User-Agent': 'The-Family-Auto',
        Accept: 'application/vnd.github+json',
      };
      const [userResponse, emailResponse] = await Promise.all([
        fetch('https://api.github.com/user', { signal: AbortSignal.timeout(10000), headers }),
        fetch('https://api.github.com/user/emails', {
          signal: AbortSignal.timeout(10000),
          headers,
        }),
      ]);
      const github = await userResponse.json();
      const emails = await emailResponse.json();
      if (!userResponse.ok || !emailResponse.ok || !Array.isArray(emails))
        throw new Error('GitHub profile lookup failed');
      const verifiedEmail = emails.find((item) => item.primary && item.verified)?.email;
      if (!verifiedEmail) throw new Error('GitHub did not return a verified primary email');
      profile = { email: verifiedEmail, name: github.name || github.login };
    }

    const store = await getStore();
    const email = String(profile.email).trim().toLowerCase();
    const existing = store.users.find((item) => item.email === email);
    const user = existing || { email, name: profile.name || email.split('@')[0], role: 'user' };
    if (existing) existing.name = profile.name || existing.name;
    else store.users.push(user);
    await saveStore(store);
    return oauthRedirect(res, provider, true, tokenFor(user));
  } catch {
    console.error('OAuth failed', { provider });
    return oauthRedirect(res, provider);
  }
}
