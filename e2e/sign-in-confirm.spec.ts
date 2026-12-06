import { expect, test } from '@playwright/test';

import { USER, failWith, fakeApi, withStatus } from './fake-api';

// The right password on a new browser waits for the emailed link (or its 6-digit code).

const PAIR = { access_token: 'test', refresh_token: null, expires_in: 900, user: USER };
const CHALLENGE = {
  status: 'confirm_email', challenge_id: '00000000-0000-4000-8000-0000000000c1', wait_token: 'wait-token-123456',
  email_hint: 's•••@example.test', expires_in: 900, resend_after: 60,
};

async function signIn(page: import('@playwright/test').Page) {
  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Email' }).fill('sam@example.test');
  await page.getByRole('textbox', { name: 'Password' }).fill('lisbon-trip-2026');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test('a new browser waits for the email link, then signs in by itself', async ({ page }) => {
  let confirmed = false;
  let signedIn = false;
  const api = await fakeApi(page, {
    'POST /api/v1/auth/refresh': () => (signedIn ? PAIR : failWith(401, 'Sign in to continue')),
    'POST /api/v1/auth/login': () => withStatus(202, CHALLENGE),
    'POST /api/v1/auth/login/wait': () => {
      if (!confirmed) return withStatus(202, { status: 'waiting' });
      signedIn = true;
      return PAIR;
    },
  });
  await signIn(page);

  await expect(page.getByRole('heading', { name: 'Check your email' }).or(page.getByText('Check your email'))).toBeVisible();
  await expect(page.getByText('s•••@example.test')).toBeVisible();
  await expect(page.getByText('Waiting for you to confirm…')).toBeVisible();
  await expect(page.getByText(/spam or junk folder/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Send again in \d+s/ })).toBeDisabled();

  const login = api.calls.find((c) => c.path === '/api/v1/auth/login')?.body as Record<string, unknown>;
  expect(login.device_label).toMatch(/ on |Browser|Chrome|Edge/);
  expect(login.device_token).toBeNull(); // the website keeps its device token in a cookie

  confirmed = true; // the link was opened on another device
  await expect(page).not.toHaveURL(/login/, { timeout: 10_000 });
  const waits = api.calls.filter((c) => c.path === '/api/v1/auth/login/wait').map((c) => c.body);
  expect(waits.at(-1)).toEqual({ challenge_id: CHALLENGE.challenge_id, wait_token: CHALLENGE.wait_token });
});

test('the code from the email signs in, and a wrong one says so', async ({ page }) => {
  let signedIn = false;
  await fakeApi(page, {
    'POST /api/v1/auth/refresh': () => (signedIn ? PAIR : failWith(401, 'Sign in to continue')),
    'POST /api/v1/auth/login': () => withStatus(202, CHALLENGE),
    'POST /api/v1/auth/login/wait': () => withStatus(202, { status: 'waiting' }),
    'POST /api/v1/auth/login/code': (body) => {
      if ((body as { code: string }).code !== '482913') return failWith(400, "That code isn't right. 4 tries left.");
      signedIn = true;
      return PAIR;
    },
  });
  await signIn(page);
  const code = page.getByRole('textbox', { name: '6-digit code from the email' });
  await code.fill('111111');
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(page.getByText("That code isn't right. 4 tries left.")).toBeVisible();
  await code.fill('482 913');
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(page).not.toHaveURL(/login/);
});

test('"This wasn\'t me" in the email ends the wait with a warning', async ({ page }) => {
  let denied = false;
  await fakeApi(page, {
    'POST /api/v1/auth/refresh': () => failWith(401, 'Sign in to continue'),
    'POST /api/v1/auth/login': () => withStatus(202, CHALLENGE),
    'POST /api/v1/auth/login/wait': () => (denied
      ? failWith(403, "This sign-in was stopped from the email. If that wasn't you, change your password.")
      : withStatus(202, { status: 'waiting' })),
  });
  await signIn(page);
  await expect(page.getByText('Waiting for you to confirm…')).toBeVisible();
  denied = true;
  await expect(page.getByText(/This sign-in was stopped from the email/)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
});

test('"Use a different account" goes back to the form', async ({ page }) => {
  await fakeApi(page, {
    'POST /api/v1/auth/refresh': () => failWith(401, 'Sign in to continue'),
    'POST /api/v1/auth/login': () => withStatus(202, CHALLENGE),
    'POST /api/v1/auth/login/wait': () => withStatus(202, { status: 'waiting' }),
  });
  await signIn(page);
  await page.getByRole('button', { name: 'Use a different account' }).click();
  await expect(page.getByRole('textbox', { name: 'Email' })).toBeVisible();
});

test('the email link asks first, then confirms', async ({ page }) => {
  const api = await fakeApi(page, {
    'POST /api/v1/auth/refresh': () => failWith(401, 'Sign in to continue'),
    'POST /api/v1/auth/login/link': () => ({ status: 'waiting', device_label: 'Edge on Windows', requested_at: '2026-12-06T09:30:00Z' }),
    'POST /api/v1/auth/login/link/confirm': () => ({ status: 'confirmed', device_label: 'Edge on Windows', requested_at: '2026-12-06T09:30:00Z' }),
  });
  await page.goto('/confirm-sign-in?token=link-token-abcdef');
  await expect(page.getByText('Is this you signing in?')).toBeVisible();
  await expect(page.getByText('Edge on Windows')).toBeVisible();
  // Opening the page confirms nothing by itself.
  expect(api.calls.some((c) => c.path === '/api/v1/auth/login/link/confirm')).toBe(false);
  await page.getByRole('button', { name: 'Yes, sign me in' }).click();
  await expect(page.getByText('Sign-in confirmed')).toBeVisible();
  expect(api.calls.find((c) => c.path === '/api/v1/auth/login/link/confirm')?.body).toEqual({ token: 'link-token-abcdef' });
});

test('the email link can stop a sign-in, and an old link says it expired', async ({ page }) => {
  await fakeApi(page, {
    'POST /api/v1/auth/refresh': () => failWith(401, 'Sign in to continue'),
    'POST /api/v1/auth/login/link': (body) => ((body as { token: string }).token === 'old-link-token'
      ? failWith(410, 'This link has expired or was already used. Sign in again for a new one.')
      : { status: 'waiting', device_label: 'Chrome on Mac', requested_at: '2026-12-06T09:30:00Z' }),
    'POST /api/v1/auth/login/link/deny': () => ({ status: 'denied', device_label: 'Chrome on Mac', requested_at: '2026-12-06T09:30:00Z' }),
  });
  await page.goto('/confirm-sign-in?token=fresh-link-token');
  await page.getByRole('button', { name: 'No, this wasn’t me' }).click();
  await expect(page.getByText('Sign-in stopped')).toBeVisible();
  await expect(page.getByText(/change it now/)).toBeVisible();

  await page.goto('/confirm-sign-in?token=old-link-token');
  await expect(page.getByText('Link not valid')).toBeVisible();
  await expect(page.getByText(/has expired or was already used/)).toBeVisible();
});
