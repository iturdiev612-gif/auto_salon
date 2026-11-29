import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import React, { act } from 'react';

const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'http://localhost/login',
});
for (const key of [
  'window',
  'document',
  'HTMLElement',
  'HTMLInputElement',
  'Event',
  'MouseEvent',
  'FormData',
  'location',
])
  globalThis[key] = dom.window[key];
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = await import('react-dom/client');
const vite = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
  configFile: false,
  plugins: [react()],
  appType: 'custom',
  server: { middlewareMode: true, ws: false, watch: null },
  cacheDir: '.vite-cache-tests',
});
const { default: AuthPage } = await vite.ssrLoadModule('/src/pages/AuthPage.jsx');
const { default: PhoneInput } = await vite.ssrLoadModule('/src/components/PhoneInput.jsx');
const { default: OwnerEntry } = await vite.ssrLoadModule('/src/components/OwnerEntry.jsx');
const { default: OwnerAccessPage } = await vite.ssrLoadModule('/src/pages/OwnerAccessPage.jsx');
const { default: OwnerSetupPage } = await vite.ssrLoadModule('/src/pages/OwnerSetupPage.jsx');
const { default: MarketplaceHeader } = await vite.ssrLoadModule(
  '/src/components/MarketplaceHeader.jsx',
);
const { renderToStaticMarkup } = await import('react-dom/server');
const originalFetch = globalThis.fetch;
after(async () => {
  globalThis.fetch = originalFetch;
  await vite.close();
  dom.window.close();
});

async function mount(element) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(element));
  return {
    container,
    async close() {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}
function fillWithoutEvents(input, value) {
  // Emulate a password manager: change the native DOM property without React events.
  Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(
    input,
    value,
  );
}

test('autofilled credentials survive a password visibility change and reach the API exactly', async () => {
  const requests = [];
  let signed;
  const user = { email: 'owner@example.test', name: 'Owner', role: 'admin' };
  globalThis.fetch = async (url, options) => {
    if (options.body) requests.push(JSON.parse(options.body));
    return { ok: true, json: async () => (url === '/api/me' ? user : { user }) };
  };
  const page = await mount(
    React.createElement(AuthPage, {
      ownerOnly: true,
      onAuth: (result) => {
        signed = result;
      },
    }),
  );
  try {
    const email = page.container.querySelector('[type=email]'),
      password = page.container.querySelector('.password-widget input');
    await act(async () => email.focus());
    await act(async () => password.focus());
    fillWithoutEvents(email, 'OWNER@EXAMPLE.TEST');
    fillWithoutEvents(password, 'Saved-autofill-password!');
    await act(async () => page.container.querySelector('.password-eye').click());
    assert.equal(password.value, 'Saved-autofill-password!');
    assert.equal(email.value, 'OWNER@EXAMPLE.TEST');
    await act(async () => page.container.querySelector('form').requestSubmit());
    assert.equal(requests[0].email, user.email);
    assert.equal(requests[0].password, password.value);
    assert.equal(requests[0].ownerLogin, true);
    assert.equal(signed.user.role, 'admin');
  } finally {
    await page.close();
  }
});

test('password recovery uses the autofilled email and a blocked session gives an actionable error', async () => {
  let body;
  globalThis.fetch = async (url, options) => {
    if (options.body) body = JSON.parse(options.body);
    return { ok: true, json: async () => ({ retryAfter: 60 }) };
  };
  let page = await mount(React.createElement(AuthPage, {}));
  try {
    await act(async () => page.container.querySelector('[type=email]').focus());
    fillWithoutEvents(page.container.querySelector('[type=email]'), 'autofill@example.test');
    await act(async () =>
      [...page.container.querySelectorAll('button')]
        .find((button) => button.textContent === 'Забыли пароль?')
        .click(),
    );
    await act(async () => page.container.querySelector('form').requestSubmit());
    assert.equal(body.email, 'autofill@example.test');
  } finally {
    await page.close();
  }
  let signed = false;
  globalThis.fetch = async (url) => ({
    ok: url !== '/api/me',
    status: url === '/api/me' ? 401 : 200,
    json: async () => ({ error: 'Нужно войти', user: {} }),
  });
  page = await mount(
    React.createElement(AuthPage, {
      onAuth: () => {
        signed = true;
      },
    }),
  );
  try {
    await act(async () => page.container.querySelector('[type=email]').focus());
    await act(async () => page.container.querySelector('.password-widget input').focus());
    fillWithoutEvents(page.container.querySelector('[type=email]'), 'user@example.test');
    fillWithoutEvents(page.container.querySelector('.password-widget input'), 'Valid-password!');
    await act(async () => page.container.querySelector('form').requestSubmit());
    assert.equal(signed, false);
    assert.match(page.container.querySelector('[role=alert]').textContent, /cookie/);
  } finally {
    await page.close();
  }
});

test('an autofilled phone is submitted from the visible input and native form reset clears it', async () => {
  const page = await mount(React.createElement('form', null, React.createElement(PhoneInput)));
  try {
    const input = page.container.querySelector('input');
    fillWithoutEvents(input, '+996700123456');
    assert.equal(input.checkValidity(), true);
    assert.equal(new FormData(page.container.querySelector('form')).get('phone'), '+996700123456');
    page.container.querySelector('form').reset();
    assert.equal(input.value, '');
  } finally {
    await page.close();
  }
});

test('customer registration opens empty without a public admin link or clear button', async () => {
  const page = await mount(React.createElement(AuthPage, { mode: 'register' }));
  try {
    const email = page.container.querySelector('[type=email]'),
      password = page.container.querySelector('.password-widget input');
    assert.equal(email.value, '');
    assert.equal(password.value, '');
    assert.equal(email.readOnly, true);
    assert.equal(password.readOnly, true);
    assert.equal(page.container.querySelector('form').getAttribute('autocomplete'), 'off');
    assert.equal(page.container.querySelector('a[href="/admin"]'), null);
    assert.equal(page.container.querySelector('.auth-clear'), null);
    assert.equal(page.container.querySelector('.owner-login-link'), null);
  } finally {
    await page.close();
  }
});

test('a late automatic fill is cleared before interaction; user-entered values remain', async () => {
  const page = await mount(React.createElement(AuthPage, { ownerOnly: true }));
  try {
    const email = page.container.querySelector('[type=email]'),
      password = page.container.querySelector('.password-widget input');
    fillWithoutEvents(email, 'saved-wrong@example.test');
    fillWithoutEvents(password, 'Wrong-saved-password!');
    await act(async () => new Promise((resolve) => setTimeout(resolve, 230)));
    assert.equal(email.value, '');
    assert.equal(password.value, '');
    await act(async () => email.focus());
    fillWithoutEvents(email, 'owner@example.test');
    await act(async () => password.focus());
    fillWithoutEvents(password, 'Owner-entered-password!');
    await act(async () => new Promise((resolve) => setTimeout(resolve, 550)));
    assert.equal(email.value, 'owner@example.test');
    assert.equal(password.value, 'Owner-entered-password!');
    assert.equal(email.name, 'owner-access-address');
  } finally {
    await page.close();
  }
});

test('the footer logo opens owner access only after five deliberate clicks', async () => {
  let opened = 0;
  const page = await mount(React.createElement(OwnerEntry, { onOpen: () => opened++ }));
  try {
    const button = page.container.querySelector('button');
    for (let index = 0; index < 4; index++) await act(async () => button.click());
    assert.equal(opened, 0);
    await act(async () => button.click());
    assert.equal(opened, 1);
    assert.doesNotMatch(button.textContent, /админ|владелец/i);
  } finally {
    await page.close();
  }
});

test('the visitor menu has no admin entry', () => {
  const html = renderToStaticMarkup(
    React.createElement(MarketplaceHeader, {
      lang: 'ru',
      menu: true,
      t: {},
      favorites: 0,
      cart: 0,
    }),
  );
  assert.doesNotMatch(html, /market-owner-entry|href="\/admin"|Админ-панель/);
});

test('the private portal offers setup only before an owner account exists', async () => {
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ owner: false }) });
  let page = await mount(React.createElement(OwnerAccessPage, {}));
  try {
    assert.equal(
      page.container.querySelector('.owner-login-link').getAttribute('href'),
      '/owner/access/setup',
    );
  } finally {
    await page.close();
  }
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ owner: true }) });
  page = await mount(React.createElement(OwnerAccessPage, {}));
  try {
    assert.equal(page.container.querySelector('.owner-login-link'), null);
  } finally {
    await page.close();
  }
});

test('first owner setup sends its private code and returns to the separate owner login', async () => {
  let sent, navigated;
  globalThis.fetch = async (url, options) => {
    sent = JSON.parse(options.body);
    return { ok: true, json: async () => ({ ok: true }) };
  };
  const page = await mount(
    React.createElement(OwnerSetupPage, {
      navigate: (value) => {
        navigated = value;
      },
    }),
  );
  try {
    fillWithoutEvents(page.container.querySelector('[name="owner-display-name"]'), 'New owner');
    for (const [name, value] of [
      ['setup-address', 'new-owner@example.test'],
      ['setup-key', 'private-first-setup'],
      ['setup-passphrase', 'Owner-first-password!23'],
    ]) {
      const input = page.container.querySelector(`[name="${name}"]`);
      await act(async () => input.focus());
      fillWithoutEvents(input, value);
    }
    await act(async () => page.container.querySelector('form').requestSubmit());
    assert.equal(sent.email, 'new-owner@example.test');
    assert.equal(sent.adminSecret, 'private-first-setup');
    assert.equal(sent.password, 'Owner-first-password!23');
    await act(async () =>
      [...page.container.querySelectorAll('button')]
        .find((button) => button.textContent === 'Войти в кабинет владельца')
        .click(),
    );
    assert.equal(navigated, '/owner/access');
  } finally {
    await page.close();
  }
});
