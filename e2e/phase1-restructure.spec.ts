import { expect, test } from '@playwright/test';

import { fakeApi, sse } from './fake-api';

// Phase 1 of the restructure: a change the assistant can't make on its own (a reminder)
// comes back as a card to approve in the chat, and Connected apps lists every app.

const APPROVAL = {
  id: 'ap1', agent: 'task', action_type: 'reminder.create', level: 'L2',
  summary: 'Remind you: Call mum (Mon 29 Dec 18:30)', payload: { title: 'Call mum', remind_at: '2026-12-29T18:30:00Z' },
  payload_hash: 'h1', version: 1, status: 'proposed', expires_at: '2026-12-30T00:00:00Z', created_at: '2026-12-28T10:00:00Z',
};

test('a reminder from the chat waits for approval on its card', async ({ page }) => {
  let pending = [APPROVAL];
  const api = await fakeApi(page, {
    'POST /api/v1/assistant/chat': () => sse([
      { type: 'start', conversation_id: 'c1' },
      { type: 'tool', id: 'call_1', name: 'set_reminder', status: 'running' },
      { type: 'tool', id: 'call_1', name: 'set_reminder', status: 'done', card: { kind: 'approval', approval: APPROVAL } },
      { type: 'text', delta: 'It’s waiting for your OK.' },
      { type: 'done', message_id: 'm', conversation_id: 'c1' },
    ]),
    'GET /api/v1/assistant/conversations': () => [],
    'GET /api/v1/approvals': () => pending,
    'POST /api/v1/approvals/ap1/approve': () => {
      pending = [];
      return { approval: { ...APPROVAL, status: 'executed' }, execution_status: 'succeeded', result: {} };
    },
  });
  await page.goto('/assistant');
  await page.getByLabel('Message the assistant').fill('Remind me to call mum tomorrow at 18:30');
  await page.getByLabel('Message the assistant').press('Enter');

  const card = page.getByLabel('Waiting for your OK');
  await expect(card.getByText('Remind you: Call mum (Mon 29 Dec 18:30)')).toBeVisible();
  await expect(card.getByText('Nothing happens until you approve.')).toBeVisible();
  await card.getByRole('button', { name: 'Approve' }).click();

  await expect(card.getByText('No longer waiting')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Approve' })).toBeHidden();
  const approve = api.calls.find((c) => c.path === '/api/v1/approvals/ap1/approve');
  expect(approve?.body).toEqual({ payload_hash: 'h1' });
});

test('connected apps lists every app with its status', async ({ page }) => {
  await fakeApi(page, {
    'GET /api/v1/connectors': () => [
      { key: 'gmail', name: 'Gmail', category: 'mail', agent: 'email', provider: 'google', status: 'active',
        account: 'me@example.com', can: ['Read and sort your inbox'], actions: ['email.draft.save'] },
      { key: 'outlook', name: 'Outlook', category: 'mail', agent: 'email', provider: 'microsoft', status: 'not_configured',
        account: null, can: ['Read and sort your inbox'], actions: [] },
      { key: 'whatsapp', name: 'WhatsApp', category: 'messaging', agent: 'notification', provider: 'meta', status: 'paused',
        account: '+44 •••• 0123', can: ['Reply STOP or START to turn alerts off or on'], actions: [] },
    ],
  });
  await page.goto('/connected-apps');
  await expect(page.getByText('Gmail', { exact: true })).toBeVisible();
  await expect(page.getByText('Connected', { exact: true })).toBeVisible();
  await expect(page.getByText('Not set up on this server')).toBeVisible();
  await expect(page.getByText('Paused', { exact: true })).toBeVisible();
  await expect(page.getByText('• Reply STOP or START to turn alerts off or on')).toBeVisible();
  // Not set up on the server: nothing to press.
  await expect(page.getByRole('button', { name: /Outlook/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Connect WhatsApp' }).click();
  await expect(page).toHaveURL(/\/alerts$/);
});
