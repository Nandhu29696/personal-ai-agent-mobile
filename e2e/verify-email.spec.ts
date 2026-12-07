import { expect, test } from '@playwright/test';

import { USER, failWith, fakeApi } from './fake-api';

// A new password account confirms its email with a 6-digit code. Nothing else waits for it,
// so the person can skip it, and a banner reminds them until it's done.

const UNCONFIRMED = { ...USER, email_verified: false };

test('after sign-up, the code confirms the email and then signs in', async ({ page }) => {
  let confirmed = false;
  const api = await fakeApi(page, {
    'POST /api/v1/auth/refresh': () => (confirmed
      ? { access_token: 'test', refresh_token: null, expires_in: 900, user: USER }
      : failWith(401, 'Sign in to continue')),
    'POST /api/v1/auth/register': () => ({ status: 'verify_email', email: 'sam@example.test', retry_after: 60, mail_sent: true }),
    'POST /api/v1/auth/email/confirm': (body) => {
      if ((body as { code: string }).code !== '482913') return failWith(400, "That code isn't right. 4 tries left.");
      confirmed = true;
      return { ok: true };
    },
    'POST /api/v1/auth/login': () => ({ access_token: 'test', refresh_token: null, expires_in: 900, user: USER }),
  });
  await page.goto('/login?mode=register');
  await page.getByRole('textbox', { name: 'Your name' }).fill('Sam');
  await page.getByRole('textbox', { name: 'Email' }).fill('sam@example.test');
  await page.getByRole('textbox', { name: 'Password' }).fill('lisbon-trip-2026');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();

  await expect(page.getByText(/We sent a 6-digit code to/)).toBeVisible();
  // The sign-up already sent one, so resending waits.
  await expect(page.getByRole('button', { name: /Send again in \d+s/ })).toBeDisabled();

  const code = page.getByRole('textbox', { name: '6-digit code from the email' });
  await code.fill('111111');
  await expect(page.getByText("That code isn't right. 4 tries left.")).toBeVisible();
  await code.fill('482 913');
  await expect(page).not.toHaveURL(/login/);
  const calls = api.calls.filter((c) => c.path === '/api/v1/auth/email/confirm').map((c) => c.body);
  expect(calls).toEqual([
    { email: 'sam@example.test', code: '111111' },
    { email: 'sam@example.test', code: '482913' },
  ]);
});

test('an unconfirmed account sees a reminder, and the resend wait comes from the server', async ({ page }) => {
  // Say a code went out a few seconds ago, on another device: the server says how long to wait.
  const api = await fakeApi(page, {
    'POST /api/v1/auth/refresh': () => ({ access_token: 'test', refresh_token: null, expires_in: 900, user: UNCONFIRMED }),
    'POST /api/v1/auth/email/code': () =>
      failWith(429, 'A code was sent recently. Try again shortly.', { 'Retry-After': '42' }),
  });
  await page.goto('/settings');
  await expect(page.getByText('Email alerts and emailed exports start once you enter the code we sent.')).toBeVisible();
  await page.getByRole('button', { name: 'Confirm email' }).click();

  await expect(page.getByText(/We’ll send a 6-digit code to/)).toBeVisible();
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByRole('button', { name: /Send again in 4[0-2]s/ })).toBeDisabled();
  // A wait isn't an error.
  await expect(page.getByText('A code was sent recently. Try again shortly.')).toHaveCount(0);
  expect(api.calls.filter((c) => c.path === '/api/v1/auth/email/code')).toHaveLength(1);
});

test('a code sent from the reminder starts the countdown', async ({ page }) => {
  await fakeApi(page, {
    'POST /api/v1/auth/refresh': () => ({ access_token: 'test', refresh_token: null, expires_in: 900, user: UNCONFIRMED }),
    'POST /api/v1/auth/email/code': () => ({ status: 'sent', retry_after: 60 }),
  });
  await page.goto('/verify-email');
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByText(/We sent a 6-digit code to/)).toBeVisible();
  await expect(page.getByText('New code sent. Check your inbox and spam folder.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Send again in (60|59|58)s/ })).toBeDisabled();
});

test('a confirmed account sees no reminder', async ({ page }) => {
  await fakeApi(page, {});
  await page.goto('/settings');
  await expect(page.getByText('Connections').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirm email' })).toHaveCount(0);
});
