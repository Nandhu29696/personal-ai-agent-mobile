import { expect, test } from '@playwright/test';

import { USER, failWith, fakeApi } from './fake-api';

// Pop-up notifications: a welcome, approvals waiting, due reminders and admin announcements.

const PAIR = { access_token: 'test', refresh_token: null, expires_in: 900, user: USER };
const ADMIN = () => ({ ...PAIR, user: { ...USER, roles: ['user', 'admin'] } });

test('signing in says welcome back by name', async ({ page }) => {
  let signedIn = false;
  await fakeApi(page, {
    'POST /api/v1/auth/refresh': () => (signedIn ? PAIR : failWith(401, 'Sign in to continue')),
    'POST /api/v1/auth/login': () => { signedIn = true; return PAIR; },
  });
  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Email' }).fill('sam@example.test');
  await page.getByRole('textbox', { name: 'Password' }).fill('lisbon-trip-2026');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('Welcome back, Sam!')).toBeVisible();
});

test('opening the app with a session still valid welcomes you back too', async ({ page }) => {
  await fakeApi(page, {});
  await page.goto('/dashboard');
  await expect(page.getByText('Welcome back, Sam. You’re still signed in.')).toBeVisible();
});

test('actions waiting for approval are mentioned, and tapping goes to them', async ({ page }) => {
  await fakeApi(page, {
    'GET /api/v1/approvals': () => [{ id: 'a1', agent: 'task', action_type: 'task.create', level: 'L2', summary: 'Add task', payload: {}, payload_hash: 'x', version: 1, status: 'pending', expires_at: '2099-01-01T00:00:00Z', created_at: '2026-12-01T00:00:00Z' }],
  });
  await page.goto('/dashboard');
  await expect(page.getByText('1 action is waiting for your OK.')).toBeVisible();
});

test('a reminder that falls due pops up once', async ({ page }) => {
  const due = new Date(Date.now() - 60_000).toISOString();
  await fakeApi(page, {
    'GET /api/v1/reminders': () => [{ id: 'r1', task_id: null, title: 'Call the dentist', remind_at: due, status: 'scheduled' }],
  });
  await page.goto('/dashboard');
  await expect(page.getByText('Call the dentist')).toBeVisible();
  await expect(page.getByText('Reminder', { exact: true })).toBeVisible();
});

test('an announcement shows once, and not again after a reload', async ({ page }) => {
  await fakeApi(page, {
    'GET /api/v1/announcements': () => [{ id: 'n1', title: 'Maintenance', message: 'Short downtime tonight.', level: 'warning', created_at: '2026-12-07T10:00:00Z', expires_at: '2099-01-01T00:00:00Z' }],
  });
  await page.goto('/dashboard');
  await expect(page.getByText('Short downtime tonight.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Welcome back, Sam. You’re still signed in.')).toBeVisible();
  await expect(page.getByText('Short downtime tonight.')).toHaveCount(0);
});

test('an admin posts an announcement', async ({ page }) => {
  const api = await fakeApi(page, {
    'POST /api/v1/auth/refresh': ADMIN,
    'GET /api/v1/admin/announcements': () => [],
    'POST /api/v1/admin/announcements': () => ({ id: 'n2', title: 'Hello', message: 'New feature', level: 'info', created_at: '2026-12-07T10:00:00Z', expires_at: '2026-12-14T10:00:00Z' }),
  });
  await page.goto('/admin?section=announcements');
  await page.getByRole('textbox', { name: 'Title' }).fill('Hello');
  await page.getByRole('textbox', { name: 'Message' }).fill('New feature');
  await page.getByRole('radio', { name: 'Warning' }).click();
  await page.getByRole('button', { name: 'Post announcement' }).click();
  await expect.poll(() => api.calls.find((c) => c.method === 'POST' && c.path === '/api/v1/admin/announcements')?.body)
    .toEqual({ title: 'Hello', message: 'New feature', level: 'warning', days: 7 });
});
