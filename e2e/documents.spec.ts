import { expect, test } from '@playwright/test';

import { fakeApi } from './fake-api';

declare const Buffer: { from(text: string): never };

// Documents: adding a report, choosing what the assistant may read, and deleting.

type Doc = {
  id: string; title: string; filename: string; category: string; mime: string; size_bytes: number;
  status: string; error: string | null; pages: number | null; created_at: string;
};

test('a report is added from the Health page, shown, and can be deleted', async ({ page }) => {
  const docs: Doc[] = [];
  const api = await fakeApi(page, {
    'GET /api/v1/documents': () => docs,
    'POST /api/v1/documents': () => {
      const d: Doc = { id: 'd1', title: 'Blood test', filename: 'blood.txt', category: 'health', mime: 'text/plain',
        size_bytes: 12, status: 'ready', error: null, pages: 1, created_at: '2026-12-09T09:00:00Z' };
      docs.push(d);
      return d;
    },
    'DELETE /api/v1/documents/d1': () => { docs.length = 0; return null; },
  });
  await page.goto('/documents?category=health&add=1');
  const dialog = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Add a medical document' }) });
  await expect(dialog).toBeVisible();

  const chooser = page.waitForEvent('filechooser');
  await dialog.getByRole('button', { name: 'Choose a file' }).click();
  (await chooser).setFiles({ name: 'blood.txt', mimeType: 'text/plain', buffer: Buffer.from('Hemoglobin 14') });
  await dialog.getByRole('textbox', { name: 'Title (optional)' }).fill('Blood test');
  await dialog.getByRole('button', { name: 'Upload' }).click();

  await expect(page.getByText('Blood test').first()).toBeVisible();
  await expect(page.getByText('Searchable')).toBeVisible();
  expect(api.calls.some((c) => c.method === 'POST' && c.path === '/api/v1/documents')).toBe(true);

  page.on('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Delete Blood test' }).click();
  await expect(page.getByText('Searchable')).toHaveCount(0);
});

test('health papers stay private until the switch is turned on', async ({ page }) => {
  const saved: object[] = [];
  await fakeApi(page, {
    'PUT /api/v1/documents/settings': (b) => { saved.push(b as object); return b; },
  });
  await page.goto('/documents');
  const sw = page.getByRole('switch', { name: 'Let the assistant read my health documents' });
  await expect(sw).not.toBeChecked();
  await sw.click();
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0]).toMatchObject({ health: true, travel: true });
});

const doc = (id: string, title: string, category: string): Doc => ({
  id, title, filename: `${id}.pdf`, category, mime: 'application/pdf', size_bytes: 2048, status: 'ready',
  error: null, pages: 1, created_at: '2026-12-09T09:00:00Z',
});

test('the Travel tab lists only travel documents, and a booking is filed as a flight', async ({ page }) => {
  const api = await fakeApi(page, {
    'GET /api/v1/travel/trips': () => [],
    'GET /api/v1/travel/suggestions': () => [],
    'GET /api/v1/documents': () => [doc('a', 'Flight – Lisbon booking', 'travel'), doc('b', 'Blood test', 'health'), doc('c', 'Passport', 'personal')],
    'POST /api/v1/documents': () => doc('d', 'Hotel – Lisbon', 'travel'),
  });
  await page.goto('/travel');
  await expect(page.getByText('Travel documents').first()).toBeVisible();
  await expect(page.getByText('Flight – Lisbon booking')).toBeVisible();
  await expect(page.getByText('Blood test')).toHaveCount(0);
  await expect(page.getByText('Passport')).toHaveCount(0);

  await page.getByRole('button', { name: 'Add to Travel documents' }).click();
  const dialog = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Add a travel document' }) });
  // The kind of document is chosen here, and it can't be switched to another category.
  await expect(dialog.getByRole('radio', { name: 'Medical' })).toHaveCount(0);
  const chooser = page.waitForEvent('filechooser');
  await dialog.getByRole('button', { name: 'Choose a file' }).click();
  (await chooser).setFiles({ name: 'hotel.txt', mimeType: 'text/plain', buffer: Buffer.from('Hotel Lisbon') });
  await dialog.getByRole('radio', { name: 'Hotel' }).click();
  await dialog.getByRole('button', { name: 'Upload' }).click();
  await expect.poll(() => api.calls.filter((c) => c.method === 'POST' && c.path === '/api/v1/documents').length).toBe(1);
  const body = String(api.calls.find((c) => c.method === 'POST' && c.path === '/api/v1/documents')?.body);
  expect(body).toContain('Hotel – hotel');
  expect(body).toContain('travel');
});
