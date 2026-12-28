import { expect, test, type Page } from '@playwright/test';

import { failWith, fakeApi, slowly, sse, USER, type FakeApi } from './fake-api';

// The assistant chat: asking from the top bar opens the panel, answers stream in with cards
// for what was looked up, conversations are kept, and without an AI model the quick look
// stands in.

const TASKS_CARD = { kind: 'tasks', view: 'today', total: 1, items: [{ id: 't', title: 'Call Sam', due: 'Mon 8 Dec 14:00' }] };

function answer(conversationId: string, text: string, withTool = false) {
  return sse([
    { type: 'start', conversation_id: conversationId },
    ...(withTool ? [
      { type: 'tool', id: 'call_1', name: 'get_tasks', status: 'running' },
      { type: 'tool', id: 'call_1', name: 'get_tasks', status: 'done', card: TASKS_CARD },
    ] : []),
    { type: 'text', delta: text.slice(0, 10) },
    { type: 'text', delta: text.slice(10) },
    { type: 'done', message_id: 'm', conversation_id: conversationId },
  ]);
}

async function assistantApi(page: Page): Promise<FakeApi> {
  return fakeApi(page, {
    'POST /api/v1/assistant/chat': (body) => {
      const { conversation_id } = body as { conversation_id: string | null };
      return conversation_id ? answer(conversation_id, 'You said hello earlier.')
        : answer('c1', 'You have one task today: call Sam.', true);
    },
    'GET /api/v1/assistant/conversations': () => [],
  });
}

const chatBodies = (api: FakeApi) => api.calls.filter((c) => c.path === '/api/v1/assistant/chat').map((c) => c.body);

test('a question from the top bar streams into the panel, and the chat continues there', async ({ page }) => {
  const api = await assistantApi(page);
  await page.goto('/weather');
  await page.getByLabel('Ask Personal AI Agent').fill('What’s due today?');
  await page.getByLabel('Ask Personal AI Agent').press('Enter');

  const panel = page.getByRole('dialog', { name: 'Assistant' });
  await expect(panel.getByText('You have one task today: call Sam.')).toBeVisible();
  await expect(panel.getByText('What’s due today?')).toBeVisible();
  await expect(panel.getByRole('link', { name: 'Open Tasks' })).toContainText('Call Sam');

  await panel.getByLabel('Message the assistant').fill('What did I say?');
  await panel.getByLabel('Message the assistant').press('Enter');
  await expect(panel.getByText('You said hello earlier.')).toBeVisible();
  expect(chatBodies(api)).toEqual([
    { message: 'What’s due today?', conversation_id: null, source: 'chat' },
    { message: 'What did I say?', conversation_id: 'c1', source: 'chat' },
  ]);

  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
});

test('the tool card opens its page', async ({ page }) => {
  await assistantApi(page);
  await page.goto('/assistant');
  await page.getByRole('button', { name: 'What’s due today?' }).click();
  await page.getByRole('link', { name: 'Open Tasks' }).click();
  await expect(page).toHaveURL(/\/tasks$/);
});

test('saved conversations can be opened and deleted', async ({ page }) => {
  const api = await assistantApi(page);
  let saved = [{ id: 'c9', title: 'Weekend plans', updated_at: '2026-12-04T10:00:00Z' }];
  api.routes['GET /api/v1/assistant/conversations'] = () => saved;
  api.routes['GET /api/v1/assistant/conversations/c9'] = () => ({
    id: 'c9', title: 'Weekend plans', updated_at: '2026-12-04T10:00:00Z',
    messages: [
      { id: '1', role: 'user', content: 'Will it rain on Saturday?', tool_name: null, card: null },
      { id: '2', role: 'tool', content: '', tool_name: 'get_weather', card: { kind: 'weather', label: 'Home', temperature: 9, summary: 'Light rain', warnings: [] } },
      { id: '3', role: 'assistant', content: 'Yes, light rain on Saturday.', tool_name: null, card: null },
    ],
  });
  api.routes['DELETE /api/v1/assistant/conversations/c9'] = () => {
    saved = [];
    return null;
  };

  await page.goto('/assistant');
  await page.getByRole('button', { name: 'Conversations' }).click();
  await page.getByRole('button', { name: /^Weekend plans/ }).click();
  await expect(page.getByText('Yes, light rain on Saturday.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open Weather' })).toContainText('9° · Light rain');

  await page.getByRole('button', { name: 'Conversations' }).click();
  page.once('dialog', (d) => d.accept());  // it asks first
  await page.getByRole('button', { name: 'Delete “Weekend plans”' }).click();
  await expect(page.getByText('No conversations yet.')).toBeVisible();
});

test('without an AI model, the quick look answers instead', async ({ page }) => {
  const api = await assistantApi(page);
  api.routes['POST /api/v1/assistant/chat'] = () => failWith(503, 'The assistant needs an AI model.');
  api.routes['POST /api/v1/agents/ask'] = () => ({ routed_to: ['weather'], results: [{ agent: 'weather', status: 'ok', summary: 'Home: 9°, light rain' }] });
  await page.goto('/assistant');
  await page.getByLabel('Message the assistant').fill('Will it rain?');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Weather: Home: 9°, light rain')).toBeVisible();
});

test('a failed request says so in the chat', async ({ page }) => {
  const api = await assistantApi(page);
  api.routes['POST /api/v1/assistant/chat'] = () => failWith(429, 'You’ve reached today’s assistant limit.');
  await page.goto('/assistant');
  await page.getByLabel('Message the assistant').fill('Hello');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('You’ve reached today’s assistant limit.')).toBeVisible();
});

test('the corner button opens the chat on top of the page and the top bar', async ({ page }, testInfo) => {
  await assistantApi(page);
  await page.goto('/weather');
  await page.getByRole('button', { name: 'Open the assistant' }).click();
  const panel = page.getByRole('dialog', { name: 'Assistant' });
  await expect(panel.getByText('Ask about your day')).toBeVisible();

  // Nothing else is drawn over the chat: each corner (and the header's buttons) is the chat.
  const box = (await panel.boundingBox())!;
  const points = [[box.x + 12, box.y + 12], [box.x + box.width - 12, box.y + 12],
    [box.x + 12, box.y + box.height - 12], [box.x + box.width - 12, box.y + box.height - 12],
    [box.x + box.width - 60, box.y + 28]];
  for (const [x, y] of points) {
    const onPanel = await page.evaluate(([px, py]) =>
      !!document.elementFromPoint(px, py)?.closest('[role="dialog"]'), [x, y]);
    expect(onPanel, `point ${Math.round(x)},${Math.round(y)} is covered`).toBe(true);
  }
  await page.screenshot({ path: testInfo.outputPath('chat-open.png') });

  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(page.getByRole('button', { name: 'Open the assistant' })).toBeVisible();
});

test('a change shows what was done, with the new total', async ({ page }) => {
  const api = await assistantApi(page);
  api.routes['POST /api/v1/assistant/chat'] = () => sse([
    { type: 'start', conversation_id: 'c2' },
    { type: 'tool', id: 'call_1', name: 'log_health', status: 'running' },
    { type: 'tool', id: 'call_1', name: 'log_health', status: 'done', card: {
      kind: 'health', title: 'Logged', logged: 'Logged 2.0 L water', water_ml: 2000, water_goal_ml: 3000,
      exercise_min: 0, exercise_goal_min: 30 } },
    { type: 'text', delta: 'Logged 2 L. You’re at 2.0 of 3.0 L.' },
    { type: 'done', message_id: 'm', conversation_id: 'c2' },
  ]);
  await page.goto('/assistant');
  await page.getByLabel('Message the assistant').fill('I drank 2L water today, can you update');
  await page.getByRole('button', { name: 'Send' }).click();
  const card = page.getByRole('link', { name: 'Open Today’s health' });
  await expect(card).toContainText('Logged');
  await expect(card).toContainText('Logged 2.0 L water');
  await expect(card).toContainText('Water 2.0 L of 3.0 L');
});

test('admins see the assistant’s model, messages and tokens, without what was said', async ({ page }) => {
  const api = await fakeApi(page, {
    'POST /api/v1/auth/refresh': () => ({ access_token: 'test', refresh_token: null, expires_in: 900, user: { ...USER, roles: ['user', 'admin'] } }),
    'GET /api/v1/admin/usage/assistant': () => ({
      days: 7, model: 'llama3.2:latest', messages: 12, replies: 12, model_calls: 20, errors: 1, conversations: 4,
      active_users: 2, prompt_tokens: 18000, completion_tokens: 1200, tokens_per_message: 1600, avg_call_ms: 21000,
      cost_usd: null,
      by_day: [{ day: '2026-12-04', messages: 5, prompt_tokens: 8000, completion_tokens: 500 },
        { day: '2026-12-05', messages: 7, prompt_tokens: 10000, completion_tokens: 700 }],
      top_users: [{ user_id: 'u1', name: 'Sam', email: 'sam@example.test', messages: 9, prompt_tokens: 15000, completion_tokens: 900 }],
      recent: [{ at: '2026-12-05T20:47:00Z', user: 'Sam', conversation_id: 'c1', step: 'lookup', tools: ['log_health'],
        model: 'llama3.2:latest', prompt_tokens: 1100, completion_tokens: 30, latency_ms: 26000 }],
    }),
  });
  await page.goto('/admin?section=assistant');
  await expect(page.getByText('llama3.2:latest').first()).toBeVisible();
  await expect(page.getByText('Messages sent')).toBeVisible();
  await expect(page.getByText('19k', { exact: true })).toBeVisible();  // tokens used: 18k in + 1.2k out
  await expect(page.getByText('Sam').first()).toBeVisible();
  await expect(page.getByText('Looked up: log_health').first()).toBeVisible();
  expect(api.calls.some((c) => c.path === '/api/v1/admin/usage/assistant?days=7')).toBe(true);
});

test('a question asked while the last conversation is still loading isn’t lost', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'the top bar and panel are the website’s');
  const api = await assistantApi(page);
  api.routes['GET /api/v1/assistant/conversations/c1'] = () => slowly(1500, {
    id: 'c1', title: 'Earlier', updated_at: '2026-12-04T10:00:00Z',
    messages: [{ id: '1', role: 'user', content: 'An earlier question', tool_name: null, card: null }],
  });
  await page.goto('/weather');
  const ask = page.getByLabel('Ask Personal AI Agent');
  await ask.fill('What’s due today?');
  await ask.press('Enter');
  const panel = page.getByRole('dialog', { name: 'Assistant' });
  await expect(panel.getByText('You have one task today: call Sam.')).toBeVisible();
  await page.keyboard.press('Escape');

  // The panel remembers conversation c1 and reloads it (slowly) when it opens again.
  await ask.fill('Will it rain?');
  await ask.press('Enter');
  await expect(panel.getByText('Will it rain?')).toBeVisible();
  await expect(panel.getByText('You said hello earlier.')).toBeVisible();
  await page.waitForTimeout(1800);  // the slow load has landed: still there
  await expect(panel.getByText('Will it rain?')).toBeVisible();
  await expect(panel.getByText('You said hello earlier.')).toBeVisible();
  expect(chatBodies(api).at(-1)).toEqual({ message: 'Will it rain?', conversation_id: 'c1', source: 'chat' });
});

test('deleting the open conversation starts a new one', async ({ page }) => {
  const api = await assistantApi(page);
  let saved = [{ id: 'c9', title: 'Weekend plans', updated_at: '2026-12-04T10:00:00Z' }];
  api.routes['GET /api/v1/assistant/conversations'] = () => saved;
  api.routes['GET /api/v1/assistant/conversations/c9'] = () => ({
    id: 'c9', title: 'Weekend plans', updated_at: '2026-12-04T10:00:00Z',
    messages: [{ id: '3', role: 'assistant', content: 'Yes, light rain on Saturday.', tool_name: null, card: null }],
  });
  api.routes['DELETE /api/v1/assistant/conversations/c9'] = () => {
    saved = [];
    return null;
  };
  await page.goto('/assistant');
  await page.getByRole('button', { name: 'Conversations' }).click();
  await page.getByRole('button', { name: /^Weekend plans/ }).click();
  await expect(page.getByText('Yes, light rain on Saturday.')).toBeVisible();

  await page.getByRole('button', { name: 'Conversations' }).click();
  page.once('dialog', (d) => d.accept());  // it asks first
  await page.getByRole('button', { name: 'Delete “Weekend plans”' }).click();
  await expect(page.getByText('No conversations yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Back to chat' }).click();
  await expect(page.getByText('Yes, light rain on Saturday.')).toHaveCount(0);
  await page.getByLabel('Message the assistant').fill('Hello');
  await page.getByLabel('Message the assistant').press('Enter');
  await expect(page.getByText('You have one task today: call Sam.')).toBeVisible();
  expect(chatBodies(api).at(-1)).toEqual({ message: 'Hello', conversation_id: null, source: 'chat' });
});

// A link like /assistant?q=… can be made by anyone. Sent as-is it would speak, and act, for
// the user, so it is only put in the box for them to read and send.
test('a question in a link is filled in, not sent', async ({ page }) => {
  const api = await assistantApi(page);
  await page.goto('/assistant?q=' + encodeURIComponent('Mark my "pay rent" task done'));
  const box = page.getByLabel('Message the assistant');
  await expect(box).toHaveValue('Mark my "pay rent" task done');
  await page.waitForTimeout(800);
  expect(chatBodies(api)).toEqual([]);

  await box.press('Enter');
  await expect(page.getByText('You have one task today: call Sam.')).toBeVisible();
  expect(chatBodies(api)).toEqual([{ message: 'Mark my "pay rent" task done', conversation_id: null, source: 'chat' }]);
});

test('closing the panel while it answers doesn’t cut the answer off', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'the corner panel is the website’s wide layout');
  await fakeApi(page, {
    'POST /api/v1/assistant/chat': () => slowly(1500, answer('c1', 'You have one task today: call Sam.')),
    'GET /api/v1/assistant/conversations': () => [],
  });
  await page.goto('/weather');
  await page.getByRole('button', { name: 'Open the assistant' }).click();
  const panel = page.getByRole('dialog', { name: 'Assistant' });
  await panel.getByLabel('Message the assistant').fill('What’s due today?');
  await panel.getByLabel('Message the assistant').press('Enter');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await page.waitForTimeout(2000); // the answer arrives while the panel is closed
  await page.getByRole('button', { name: 'Open the assistant' }).click();
  await expect(panel.getByText('You have one task today: call Sam.')).toBeVisible();
});

test('a failed answer can be tried again', async ({ page }) => {
  const api = await assistantApi(page);
  let calls = 0;
  api.routes['POST /api/v1/assistant/chat'] = () => (++calls === 1
    ? failWith(500, 'Something went wrong.') : answer('c1', 'You have one task today: call Sam.', true));
  await page.goto('/assistant');
  await page.getByLabel('Message the assistant').fill('What’s due today?');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Something went wrong.')).toBeVisible();

  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('You have one task today: call Sam.')).toBeVisible();
  await expect(page.getByText('Something went wrong.')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeHidden();
  // The question shows once, not twice.
  await expect(page.getByText('What’s due today?', { exact: true })).toHaveCount(1);
  expect(chatBodies(api)).toHaveLength(2);
});

test('an answer from general knowledge says so; one from the user’s data does not', async ({ page }) => {
  const api = await assistantApi(page);
  const general = 'Cricket is a team sport played with a bat and a ball between two sides of eleven players.';
  api.routes['POST /api/v1/assistant/chat'] = (body) => {
    const { message } = body as { message: string };
    return message.includes('cricket') ? answer('c1', general)
      : answer('c1', 'You have one task today: call Sam, due at two this afternoon.', true);
  };
  await page.goto('/assistant');
  await page.getByLabel('Message the assistant').fill('What is cricket?');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText(general)).toBeVisible();
  await expect(page.getByText('General answer, not from your data or live sources.')).toBeVisible();

  await page.getByLabel('Message the assistant').fill('What’s due today?');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('You have one task today: call Sam, due at two this afternoon.')).toBeVisible();
  // Only the first answer carries the note.
  await expect(page.getByText('General answer, not from your data or live sources.')).toHaveCount(1);
});

test('a follow-up built on an earlier lookup is not called a general answer', async ({ page }) => {
  const api = await assistantApi(page);
  const followUp = 'Just the one, so nothing else is due today besides that call with Sam this afternoon.';
  api.routes['POST /api/v1/assistant/chat'] = (body) => {
    const { conversation_id } = body as { conversation_id: string | null };
    return conversation_id ? answer(conversation_id, followUp) : answer('c1', 'You have one task today: call Sam, due at two.', true);
  };
  await page.goto('/assistant');
  await page.getByLabel('Message the assistant').fill('What’s due today?');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('You have one task today: call Sam, due at two.')).toBeVisible();
  await page.getByLabel('Message the assistant').fill('Anything else?');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText(followUp)).toBeVisible();
  await expect(page.getByText('General answer, not from your data or live sources.')).toHaveCount(0);
});

test('pointing at the robot button makes it say hi', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'hover is a mouse thing');
  await assistantApi(page);
  await page.goto('/weather');
  const button = page.getByRole('button', { name: 'Open the assistant' });
  const hello = page.getByText('I’m your assistant. Ask me anything.');
  const opacity = () => hello.evaluate((el) => Number(getComputedStyle(el.parentElement as Element).opacity));
  await expect.poll(opacity).toBe(0);
  await button.hover();
  await expect.poll(opacity).toBe(1);
  await page.screenshot({ path: testInfo.outputPath('robot-hello.png') });
  await page.mouse.move(300, 300);
  await expect.poll(opacity).toBe(0);
  // Opening the chat hides the greeting for good.
  await button.hover();
  await button.click();
  await page.mouse.move(300, 300);
  await expect.poll(opacity).toBe(0);
});
