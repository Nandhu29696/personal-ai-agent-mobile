import { expect, test } from '@playwright/test';

import { fakeApi } from './fake-api';

// Outlook next to Gmail: connecting it, one inbox for both, and drafts saved to the mailbox the
// thread came from.

const COUNTS = { needs_reply: 1, bills: 0, updates: 1, low_priority: 0, other: 0 };
const now = () => new Date().toISOString();

const integration = (service: string, status: string) => ({
  provider: service === 'outlook' ? 'microsoft' : 'google', service, status,
  granted_scopes: [], connected_at: null, last_used_at: null, last_error: null, connected_email: null,
});

test('with no mailbox yet, Email offers Gmail and Outlook, and Outlook connects', async ({ page }) => {
  let connected = false;
  const api = await fakeApi(page, {
    'GET /api/v1/email/overview': () => (connected
      ? { status: 'active', counts: COUNTS, last_sync_at: now(), last_error: null, ai_enabled: false, mailboxes: [] }
      : { status: 'not_connected', counts: COUNTS, last_sync_at: null, last_error: null, ai_enabled: false, mailboxes: [] }),
    'GET /api/v1/email/messages': () => [],
    'GET /api/v1/integrations': () => [integration('calendar', 'not_connected'), integration('gmail', 'not_connected'),
      integration('outlook', connected ? 'active' : 'not_connected')],
    // The web app goes to Microsoft and comes back to /integrations with a one-time code.
    'POST /api/v1/integrations/microsoft/outlook/connect': () => ({
      authorization_url: new URL('/integrations?status=confirm&finish=one-time-code-456&service=outlook', page.url()).toString(),
    }),
    'POST /api/v1/integrations/microsoft/finish': () => { connected = true; return { status: 'connected', reason: null, service: 'outlook' }; },
    'POST /api/v1/email/sync': () => ({ listed: 2, status: 'active', last_error: null }),
  });
  await page.goto('/email');
  await expect(page.getByText('Connect your email')).toBeVisible();
  await expect(page.getByRole('button', { name: /Connect Gmail$/ })).toBeVisible();
  await page.getByRole('button', { name: /Connect Outlook$/ }).click();

  await expect(page.getByText('Outlook connected. Found 2 recent emails.')).toBeVisible();
  const start = api.calls.find((c) => c.path === '/api/v1/integrations/microsoft/outlook/connect');
  expect((start?.body as { return_to: string }).return_to).toMatch(/\/integrations$/);
  const finish = api.calls.find((c) => c.path === '/api/v1/integrations/microsoft/finish');
  expect(finish?.body).toEqual({ finish: 'one-time-code-456' });
  expect(api.calls.some((c) => c.path.startsWith('/api/v1/integrations/google/'))).toBe(false);
});

test('Gmail and Outlook share one inbox; an Outlook reply is saved to Outlook drafts', async ({ page }) => {
  const thread = 'QUFRa0FEQXdBVE0wTURBQU1TMSsvYWI9PT0';
  const api = await fakeApi(page, {
    'GET /api/v1/email/overview': () => ({
      status: 'active', counts: COUNTS, last_sync_at: now(), last_error: null, ai_enabled: false, sync_interval_minutes: 5,
      mailboxes: [
        { service: 'gmail', name: 'Gmail', status: 'active', email: 'sam@example.test', last_sync_at: now(), last_error: null },
        { service: 'outlook', name: 'Outlook', status: 'active', email: 'sam@contoso.example', last_sync_at: now(), last_error: null },
      ],
    }),
    'GET /api/v1/integrations': () => [integration('calendar', 'not_connected'), integration('gmail', 'active'), integration('outlook', 'active')],
    'GET /api/v1/email/messages': () => [
      { gmail_id: 'o1', thread_id: thread, source: 'outlook', from_name: 'Priya Shah', from_addr: 'priya@contoso.example',
        subject: 'Budget review', snippet: 'Could you check the Q3 numbers?', received_at: now(), category: 'needs_reply', is_unread: true },
    ],
    [`GET /api/v1/email/threads/${thread}/summary`]: () => ({
      thread_id: thread, message_count: 1, summary: ['Priya Shah: Could you check the Q3 numbers?'], action_items: [],
      needs_reply: true, generated_by: 'fallback',
    }),
    [`POST /api/v1/email/threads/${thread}/draft`]: () => ({
      thread_id: thread, to: 'priya@contoso.example', subject: 'Re: Budget review', body: 'Hi Priya,\n\nWill do.\n\nSam',
      in_reply_to: null, generated_by: 'fallback',
    }),
    [`POST /api/v1/email/threads/${thread}/draft/save`]: () => ({
      id: 'a1', agent: 'email', action_type: 'email.draft.save', level: 'L2', status: 'pending',
      summary: 'Save a reply to priya@contoso.example in your Outlook drafts', payload: {}, payload_hash: 'h',
      created_at: now(), expires_at: now(), decided_at: null, execution_status: null, execution_result: null,
    }),
  });
  await page.goto('/email');
  await expect(page.getByText(/^Gmail · Outlook · checked/)).toBeVisible();
  await expect(page.getByText(/^Outlook · /).first()).toBeVisible();
  // Both mailboxes work: nothing to add or reconnect.
  await expect(page.getByRole('button', { name: /(Add|Reconnect) (Gmail|Outlook)$/ })).toHaveCount(0);

  await page.getByText('Budget review').first().click();
  await expect(page.getByText(/Could you check the Q3 numbers\?$/).last()).toBeVisible();
  await page.getByRole('button', { name: /Draft reply$/ }).click();
  await page.getByRole('button', { name: /Save to Outlook drafts$/ }).click();
  await expect(page.getByText(/Once approved it’s saved in Outlook Drafts/)).toBeVisible();
  const saved = api.calls.find((c) => c.path === `/api/v1/email/threads/${thread}/draft/save`);
  expect((saved?.body as { to: string }).to).toBe('priya@contoso.example');
});

test('when Outlook needs reconnecting, Gmail keeps working and Email says so', async ({ page }) => {
  await fakeApi(page, {
    'GET /api/v1/email/overview': () => ({
      status: 'active', counts: COUNTS, last_sync_at: now(), last_error: null, ai_enabled: false,
      mailboxes: [
        { service: 'gmail', name: 'Gmail', status: 'active', email: 'sam@example.test', last_sync_at: now(), last_error: null },
        { service: 'outlook', name: 'Outlook', status: 'needs_reauth', email: 'sam@contoso.example', last_sync_at: now(), last_error: null },
      ],
    }),
    'GET /api/v1/integrations': () => [integration('calendar', 'not_connected'), integration('gmail', 'active'), integration('outlook', 'needs_reauth')],
    'GET /api/v1/email/messages': () => [],
  });
  await page.goto('/email');
  await expect(page.getByText(/^Gmail · checked/)).toBeVisible();
  await expect(page.getByText(/Outlook needs reconnecting/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Reconnect Outlook$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Gmail$/ })).toHaveCount(0);
});

test('Settings lists Outlook as a Microsoft connection', async ({ page }) => {
  await fakeApi(page, {
    'GET /api/v1/integrations': () => [integration('calendar', 'not_connected'), integration('gmail', 'not_connected'),
      integration('outlook', 'not_connected')],
  });
  await page.goto('/settings?section=connections');
  await expect(page.getByText('Outlook', { exact: true })).toBeVisible();
  await expect(page.getByText('Microsoft account')).toBeVisible();
  await expect(page.getByRole('button', { name: /Connect Microsoft$/ })).toBeVisible();
});

test('a thread summary that repeats a line or a to-do still shows, with no duplicate-key error', async ({ page }) => {
  const thread = 'dGhyZWFkLXJlcGVhdA';
  const problems: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(e.message));
  await fakeApi(page, {
    'GET /api/v1/email/overview': () => ({
      status: 'active', counts: COUNTS, last_sync_at: now(), last_error: null, ai_enabled: true, sync_interval_minutes: 5,
      mailboxes: [{ service: 'gmail', name: 'Gmail', status: 'active', email: 'sam@example.test', last_sync_at: now(), last_error: null }],
    }),
    'GET /api/v1/integrations': () => [integration('calendar', 'not_connected'), integration('gmail', 'active'), integration('outlook', 'not_connected')],
    'GET /api/v1/email/messages': () => [
      { gmail_id: 'g1', thread_id: thread, source: 'gmail', from_name: 'Priya Shah', from_addr: 'priya@example.test',
        subject: 'Repeats', snippet: 'Please send it', received_at: now(), category: 'needs_reply', is_unread: true },
    ],
    [`GET /api/v1/email/threads/${thread}/summary`]: () => ({
      thread_id: thread, message_count: 2,
      summary: ['Priya asks for the report.', 'Priya asks for the report.'],
      action_items: [{ title: 'Send the report', due_hint: null }, { title: 'Send the report', due_hint: null }],
      needs_reply: true, generated_by: 'llm',
    }),
  });
  await page.goto('/email');
  await page.getByText('Repeats').first().click();
  await expect(page.getByText('•  Priya asks for the report.')).toHaveCount(2);
  await expect(page.getByText('☐  Send the report')).toHaveCount(2);
  expect(problems.filter((p) => /same key|unique "key"/i.test(p))).toEqual([]);
});
