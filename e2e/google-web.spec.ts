import { expect, test } from '@playwright/test';

import { USER, failWith, fakeApi } from './fake-api';

// On the website, "Continue with Google" is Google's own button. Google's script is stood in
// for here: it draws a button and, when pressed, hands the page an ID token, as the real one does.

const FAKE_GSI = `
window.google = { accounts: { id: {
  initialize(o) { window.__gsi = o; },
  renderButton(el) {
    const b = document.createElement('button');
    b.textContent = 'Continue with Google';
    b.onclick = () => window.__gsi.callback({ credential: 'google-id-token' });
    el.appendChild(b);
  },
} } };`;

test('the website signs in with Google’s button', async ({ page }) => {
  let signedIn = false;
  await page.route('https://accounts.google.com/gsi/client', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: FAKE_GSI }));
  const api = await fakeApi(page, {
    'POST /api/v1/auth/refresh': () => (signedIn
      ? { access_token: 'test', refresh_token: null, expires_in: 900, user: USER }
      : failWith(401, 'Sign in to continue')),
    'POST /api/v1/auth/google': () => {
      signedIn = true;
      return { access_token: 'test', refresh_token: null, expires_in: 900, user: USER };
    },
  });
  await page.goto('/login');
  await expect(page.getByText('Google sign-in is available in the iOS and Android apps', { exact: false })).toHaveCount(0);
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page).not.toHaveURL(/login/);
  const sent = api.calls.filter((c) => c.path === '/api/v1/auth/google').map((c) => c.body);
  expect(sent).toEqual([{ id_token: 'google-id-token', device_label: expect.any(String) }]);
});

test('if Google’s script can’t load, the page says so and email sign-in still works', async ({ page }) => {
  await page.route('https://accounts.google.com/gsi/client', (route) => route.abort());
  await fakeApi(page, { 'POST /api/v1/auth/refresh': () => failWith(401, 'Sign in to continue') });
  await page.goto('/login');
  await expect(page.getByText('Couldn’t load Google sign-in')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
});
