import { expect, test } from '@playwright/test';

import { failWith, fakeApi, USER } from './fake-api';

// Admin → Server settings: values saved in the database instead of .env, no restart.

const ADMIN = () => ({ access_token: 'test', refresh_token: null, expires_in: 900, user: { ...USER, roles: ['user', 'admin'] } });

type S = { key: string; env_name: string; label: string; help: string; unit: string; min: number; max: number;
  value: number; default: number; overridden: boolean; updated_at: string | null };
const setting = (key: string, label: string, value: number, def: number, min: number, max: number, unit: string): S => ({
  key, env_name: key.toUpperCase(), label, help: `${label} help`, unit, min, max, value, default: def,
  overridden: value !== def, updated_at: value !== def ? '2026-12-06T10:00:00Z' : null,
});

function groups(state: Record<string, number>) {
  return [
    { key: 'email', title: 'Email', settings: [setting('gmail_sync_interval_minutes', 'Check mailboxes every', state.mail, 5, 1, 1440, 'minutes')] },
    { key: 'news', title: 'News', settings: [setting('news_refresh_minutes', 'Keep fetched news for', state.news, 10, 1, 120, 'minutes')] },
  ];
}

test('an admin changes a setting, saves it, and can go back to the .env value', async ({ page }) => {
  const state = { mail: 5, news: 30 };
  const api = await fakeApi(page, {
    'POST /api/v1/auth/refresh': ADMIN,
    'GET /api/v1/admin/settings': () => groups(state),
    'PUT /api/v1/admin/settings': (body) => {
      const values = (body as { values: Record<string, number> }).values;
      if (values.gmail_sync_interval_minutes) state.mail = values.gmail_sync_interval_minutes;
      return groups(state);
    },
    'DELETE /api/v1/admin/settings/news_refresh_minutes': () => { state.news = 10; return groups(state); },
  });
  await page.goto('/admin?section=settings');
  await expect(page.getByText('.env NEWS_REFRESH_MINUTES = 10', { exact: false })).toBeVisible();
  await expect(page.getByText('Changed here', { exact: true })).toHaveCount(1);

  const mail = page.getByLabel('Check mailboxes every (minutes)');
  await mail.fill('5000');
  await expect(page.getByText('Choose 1 to 1440 minutes')).toBeVisible();
  await expect(page.getByRole('button', { name: /Save 1 change$/ })).toBeDisabled();
  await mail.fill('15');
  await page.getByRole('button', { name: /Save 1 change$/ }).click();
  await expect(page.getByText(/Settings saved/)).toBeVisible();
  const put = api.calls.find((c) => c.method === 'PUT' && c.path === '/api/v1/admin/settings');
  expect(put?.body).toEqual({ values: { gmail_sync_interval_minutes: 15 } });
  await expect(page.getByText('Changed here', { exact: true })).toHaveCount(2);

  await page.getByRole('button', { name: 'Use the .env value for Keep fetched news for' }).click();
  await expect(page.getByText('Changed here', { exact: true })).toHaveCount(1);
  await expect(page.getByLabel('Keep fetched news for (minutes)')).toHaveValue('10');
});

test('a refused save shows why and keeps what was typed', async ({ page }) => {
  await fakeApi(page, {
    'POST /api/v1/auth/refresh': ADMIN,
    'GET /api/v1/admin/settings': () => groups({ mail: 5, news: 10 }),
    'PUT /api/v1/admin/settings': () => failWith(422, 'Check mailboxes every: choose 1 to 1440 minutes'),
  });
  await page.goto('/admin?section=settings');
  await page.getByLabel('Keep fetched news for (minutes)').fill('20');
  await page.getByRole('button', { name: /Save 1 change$/ }).click();
  await expect(page.getByText('Check mailboxes every: choose 1 to 1440 minutes').first()).toBeVisible();
  await expect(page.getByLabel('Keep fetched news for (minutes)')).toHaveValue('20');
});
