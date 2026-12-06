import { expect, test } from '@playwright/test';

import { failWith, fakeApi } from './fake-api';

// News isn't stored: the page shows what the feeds have now, and a PDF of it can be
// downloaded through a short-lived link the browser opens.

const PREFS = { topics: ['technology'], keywords: [], muted: [], digest_enabled: false, digest_time: '07:00:00' };
const TOPICS = [{ key: 'top', label: 'Top stories' }, { key: 'technology', label: 'Technology' }];

const routes = {
  'GET /api/v1/news/topics': () => TOPICS,
  'GET /api/v1/news/preferences': () => PREFS,
  'GET /api/v1/news/feed': () => [],
};

test('Download opens the PDF of your news in a new tab', async ({ page, context }) => {
  const api = await fakeApi(page, {
    ...routes,
    'POST /api/v1/news/download-link': () => ({ url: '/api/v1/news/download?token=abc', expires_at: new Date().toISOString() }),
  });
  // The PDF itself, opened by the browser without the app's sign-in.
  await context.route('http://api.test/api/v1/news/download**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/pdf', body: '%PDF-1.4\n%%EOF\n' }));
  await page.goto('/news');
  const opened = context.waitForEvent('page');
  await page.getByRole('button', { name: 'Download your news as a PDF' }).click();
  const tab = await opened;
  await expect.poll(() => tab.url()).toBe('http://api.test/api/v1/news/download?token=abc');
  const asked = api.calls.find((c) => c.path === '/api/v1/news/download-link');
  expect(asked?.body).toEqual({ topic: null });
});

test('a topic’s PDF asks for that topic, and a failure is shown without a stray tab', async ({ page, context }) => {
  const api = await fakeApi(page, {
    ...routes,
    'POST /api/v1/news/download-link': () => failWith(429, 'Too many downloads. Try again in a few minutes.'),
  });
  await page.goto('/news');
  await page.getByText('Top stories', { exact: true }).first().click();
  await page.getByRole('button', { name: 'Download these stories as a PDF' }).click();
  await expect(page.getByText(/Couldn’t make the PDF: Too many downloads/)).toBeVisible();
  const asked = api.calls.find((c) => c.path === '/api/v1/news/download-link');
  expect(asked?.body).toEqual({ topic: 'top' });
  await expect.poll(() => context.pages().length).toBe(1);  // the blank tab was closed
});
