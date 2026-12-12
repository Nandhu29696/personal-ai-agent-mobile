import { expect, test } from '@playwright/test';

import { failWith, fakeApi, slowly, sse, USER, type FakeApi } from './fake-api';

// Everyday fixes: settings that save on the website, no double adds, errors that don't look
// like an empty page, removing a place asks first, the assistant's changes show up, and the
// narrow website fits its screen.

const PREFS = { topics: ['tech'], keywords: [], muted: [], digest_enabled: false, digest_time: '08:00' };
const TOPICS = [{ key: 'tech', label: 'Tech' }, { key: 'science', label: 'Science' }];

const newsRoutes = (prefs: typeof PREFS) => ({
  'GET /api/v1/news/topics': () => TOPICS,
  'GET /api/v1/news/feed': () => [],
  'GET /api/v1/news/preferences': () => prefs,
  'PUT /api/v1/news/preferences': (body: unknown) => Object.assign(prefs, body as object),
});
const puts = (api: FakeApi) => api.calls.filter((c) => c.method === 'PUT').map((c) => c.body);

test('news keywords save when the field is left, and only if they changed', async ({ page }) => {
  const api = await fakeApi(page, newsRoutes({ ...PREFS }));
  await page.goto('/news');
  await page.getByRole('button', { name: 'Your interests' }).click();
  const keywords = page.getByLabel('Keywords to follow');
  await keywords.fill('Leeds, electric cars');
  await keywords.blur();
  await expect.poll(() => puts(api)).toEqual([{ keywords: ['Leeds', 'electric cars'] }]);

  // Leaving it again without a change saves nothing more.
  await keywords.focus();
  await keywords.blur();
  await page.waitForTimeout(300);
  expect(puts(api)).toHaveLength(1);
});

test('two quick topic taps keep both', async ({ page }) => {
  const prefs = { ...PREFS };
  const api = await fakeApi(page, {
    ...newsRoutes(prefs),
    'PUT /api/v1/news/preferences': (body) => slowly(400, Object.assign(prefs, body as object)),
  });
  await page.goto('/news');
  await page.getByRole('button', { name: 'Your interests' }).click();
  const interests = page.getByLabel('Keywords to follow').locator('xpath=..');
  await interests.getByText('Science', { exact: true }).click();
  await interests.getByText('Tech', { exact: true }).click();
  // The second tap starts from the first one's result, so Science isn't lost.
  await expect.poll(() => puts(api)).toEqual([{ topics: ['tech', 'science'] }, { topics: ['science'] }]);
  await expect.poll(() => prefs.topics).toEqual(['science']);
});

test('pressing Enter twice while adding a task adds it once', async ({ page }) => {
  const api = await fakeApi(page, {
    'GET /api/v1/tasks': () => [],
    'POST /api/v1/tasks': (body) => slowly(800, { id: 't1', status: 'open', priority: 'normal', ...(body as object) }),
  });
  await page.goto('/tasks');
  const title = page.getByLabel('New task title');
  await title.fill('Buy milk');
  await title.press('Enter');
  await title.press('Enter');
  await expect.poll(() => api.calls.filter((c) => c.method === 'POST' && c.path === '/api/v1/tasks').length).toBe(1);
  await page.waitForTimeout(1200);
  expect(api.calls.filter((c) => c.method === 'POST' && c.path === '/api/v1/tasks')).toHaveLength(1);
});

test('places that fail to load say so, instead of offering to set up Home again', async ({ page }) => {
  const api = await fakeApi(page, {
    'GET /api/v1/weather/places': () => failWith(503, 'Weather is resting'),
    'GET /api/v1/weather/climate-watch': () => ({ enabled: true, last_sent_on: null }),
  });
  await page.goto('/weather');
  await expect(page.getByText('Couldn’t load your places')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  expect(api.calls.some((c) => c.method === 'POST' && c.path.startsWith('/api/v1/weather/places'))).toBe(false);
});

test('removing a place asks first', async ({ page }) => {
  const PLACE = {
    id: '00000000-0000-4000-8000-0000000000aa', label: 'Home', name: 'Leeds, England, United Kingdom',
    latitude: 53.8, longitude: -1.55, timezone: 'Europe/London', is_primary: true, alerts_enabled: true,
  };
  const api = await fakeApi(page, {
    'GET /api/v1/weather/places': () => [PLACE],
    'GET /api/v1/weather/forecast': () => failWith(503, 'later'),
    'GET /api/v1/weather/climate-watch': () => ({ enabled: true, last_sent_on: null }),
    [`DELETE /api/v1/weather/places/${PLACE.id}`]: () => null,
  });
  await page.goto('/weather');
  const remove = page.getByText('Remove Home');
  page.once('dialog', (d) => d.dismiss());
  await remove.click();
  await page.waitForTimeout(300);
  expect(api.calls.some((c) => c.method === 'DELETE')).toBe(false);

  page.once('dialog', (d) => d.accept());
  await remove.click();
  await expect.poll(() => api.calls.filter((c) => c.method === 'DELETE').map((c) => c.path))
    .toEqual([`/api/v1/weather/places/${PLACE.id}`]);
});

test('a task the assistant adds shows up in the open task list', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'the top bar is on the wide website');
  const tasks: object[] = [];
  const CALL_SAM = {
    id: 't1', title: 'Call Sam', notes: null, due_at: null, priority: 'normal', status: 'open',
    source_agent: 'assistant', completed_at: null,
  };
  await fakeApi(page, {
    'GET /api/v1/tasks': () => tasks,
    'GET /api/v1/assistant/conversations': () => [],
    'POST /api/v1/assistant/chat': () => {
      tasks.push(CALL_SAM); // what the server's add_task did
      return sse([
        { type: 'start', conversation_id: 'c1' },
        { type: 'tool', id: 'call_1', name: 'add_task', status: 'running' },
        { type: 'tool', id: 'call_1', name: 'add_task', status: 'done' },
        { type: 'text', delta: 'Added it.' },
        { type: 'done', message_id: 'm', conversation_id: 'c1' },
      ]);
    },
  });
  await page.goto('/tasks');
  await expect(page.getByLabel('New task title')).toBeVisible();
  await page.getByLabel('Ask Personal AI Agent').fill('Remind me to call Sam');
  await page.getByLabel('Ask Personal AI Agent').press('Enter');
  const panel = page.getByRole('dialog', { name: 'Assistant' });
  await expect(panel.getByText('Added it.')).toBeVisible();
  await page.keyboard.press('Escape');
  // The list refreshed by itself: no reload, no moving away and back.
  await expect(page.getByText('Call Sam', { exact: true })).toBeVisible();
});

test('the public header fits a narrow phone without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.route('http://api.test/**', (r) => r.fulfill({ status: 401, json: { detail: 'signed out' },
    headers: { 'Access-Control-Allow-Origin': 'http://localhost:8091', 'Access-Control-Allow-Credentials': 'true' } }));
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('on a phone, a toast shows inside the screen', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'phone layout');
  const prefs = { ...PREFS };
  await fakeApi(page, {
    ...newsRoutes(prefs),
    'PUT /api/v1/news/preferences': () => failWith(500, 'Couldn’t save that'),
  });
  await page.goto('/news');
  await page.getByRole('button', { name: 'Your interests' }).click();
  await page.getByLabel('Keywords to follow').fill('Leeds');
  await page.getByLabel('Keywords to follow').blur();
  const toast = page.getByText('Couldn’t save that').last();
  await expect(toast).toBeVisible();
  const box = (await toast.boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
});

test('the desktop task table fits a small window, with or without a task open', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'the table is the wide layout');
  const task = (i: number) => ({
    id: `t${i}`, title: `Task ${i} with a fairly long title`, notes: null, due_at: '2026-12-09T14:00:00Z',
    priority: 'normal', status: 'open', source_agent: 'task', completed_at: null,
  });
  await page.setViewportSize({ width: 900, height: 900 });
  await fakeApi(page, { 'GET /api/v1/tasks': () => [task(1), task(2)] });
  for (const url of ['/tasks', '/tasks?task=t1']) {
    await page.goto(url);
    const done = page.getByRole('button', { name: 'Complete Task 1 with a fairly long title' });
    await expect(done).toBeVisible();
    const box = (await done.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(900);
  }
  const notes = (await page.getByLabel('Task notes').boundingBox())!;
  expect(notes.x + notes.width).toBeLessThanOrEqual(900);
});

test('a news story with no source is left out instead of breaking the page', async ({ page }) => {
  const story = (id: string, title: string, sources: { name: string; url: string }[]) => ({
    id, title, summary: '', summarized_by: 'fallback', topic: 'tech', published_at: new Date().toISOString(),
    sources, reason: null, image_url: null,
  });
  await fakeApi(page, {
    ...newsRoutes({ ...PREFS }),
    'GET /api/v1/news/feed': () => [
      story('s1', 'A story with nowhere to read it', []),
      story('s2', 'Chips get faster', [{ name: 'BBC', url: 'https://www.bbc.co.uk/news/1' }]),
    ],
  });
  await page.goto('/news');
  await expect(page.getByText('Chips get faster')).toBeVisible();
  await expect(page.getByText('A story with nowhere to read it')).toHaveCount(0);
});

test('on a narrow phone, a medicine’s name keeps its room and its buttons sit below', async ({ page }) => {
  await page.setViewportSize({ width: 340, height: 740 });
  const goals = {
    enabled: true, consented_at: '2026-11-01T09:00:00Z', water_goal_ml: 2000, sleep_goal_min: 480, exercise_goal_min: 30,
    include_in_brief: true, ai_tips: false, steps_goal: 8000, sync_source: null, last_synced_at: null, devices: [],
  };
  await fakeApi(page, {
    'GET /api/v1/health/profile': () => goals,
    'GET /api/v1/health/today': () => ({
      date: '2026-12-06', goals, water_ml: 0, exercise_min: 0, sleep_min: null, steps: 0, meals: [], tips: [],
      disclaimer: 'Not medical advice.', appointments: [], refills: [], vitals: {},
      doses: [{ id: 'd1', medication_id: 'm1', name: 'Metformin', dose: '500 mg', scheduled_at: new Date().toISOString(), status: 'pending', taken_at: null }],
    }),
    'GET /api/v1/health/week': () => [],
    'GET /api/v1/health/medications': () => [],
    'GET /api/v1/health/appointments': () => [],
  });
  await page.goto('/health');
  const name = page.getByText('Metformin', { exact: true });
  const taken = page.getByRole('button', { name: 'Mark Metformin taken' });
  await expect(taken).toBeVisible();
  const n = (await name.boundingBox())!;
  const t = (await taken.boundingBox())!;
  expect(n.width).toBeGreaterThan(60); // not squeezed to a sliver
  expect(t.y).toBeGreaterThan(n.y + n.height - 1); // below the name
  expect(t.x + t.width).toBeLessThanOrEqual(340);
});

test('admin search waits for typing to pause', async ({ page }) => {
  const api = await fakeApi(page, {
    'POST /api/v1/auth/refresh': () => ({ access_token: 'test', refresh_token: null, expires_in: 900, user: { ...USER, roles: ['user', 'admin'] } }),
    'GET /api/v1/admin/users': () => ({ total: 0, users: [] }),
  });
  await page.goto('/admin?section=users');
  const searches = () => api.calls.filter((c) => c.path.startsWith('/api/v1/admin/users') && c.path.includes('q=')).map((c) => c.path);
  await page.getByLabel('Search by name or email').pressSequentially('kim@ex', { delay: 40 });
  await expect.poll(() => searches().at(-1) ?? '').toContain('q=kim%40ex');
  await page.waitForTimeout(600);
  // Not one search per letter (6); a slow machine may pause once mid-word, hence "under 3".
  expect(searches().length).toBeLessThan(3);
});

test('alerts history says when, not just a time', async ({ page }) => {
  const sent = (id: string, title: string, minutesAgo: number) => ({
    id, source_agent: 'task', title, body: '', link: null, channels: ['push'], status: 'sent', held_for_quiet_hours: false,
    deliver_after: new Date(Date.now() - minutesAgo * 60_000).toISOString(), results: { push: { ok: true } },
    created_at: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
  });
  await fakeApi(page, {
    'GET /api/v1/notifications': () => [sent('n1', 'Reminder: call Sam', 5), sent('n2', 'Reminder: bins', 60 * 24 * 3)],
  });
  await page.goto('/alerts');
  await expect(page.getByText('Reminder: call Sam')).toBeVisible();
  await expect(page.getByText('5 min ago')).toBeVisible();
  // Three days ago shows its date, so it can't be mistaken for today.
  const day = new Date(Date.now() - 3 * 86_400_000).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  await expect(page.getByText(day, { exact: true })).toBeVisible();
});

test('opening Email checks Gmail itself when it hasn’t been checked lately', async ({ page }) => {
  const overview = (minutesAgo: number) => ({
    status: 'active', counts: { needs_reply: 0, bills: 0, updates: 0, low_priority: 0, other: 0 },
    last_sync_at: new Date(Date.now() - minutesAgo * 60_000).toISOString(), last_error: null, ai_enabled: false,
  });
  let current = overview(3 * 24 * 60); // three days: the worker wasn't running
  const api = await fakeApi(page, {
    'GET /api/v1/email/overview': () => current,
    'GET /api/v1/email/messages': () => [],
    'POST /api/v1/email/sync': () => { current = overview(0); return { new_messages: 0 }; },
  });
  const syncs = () => api.calls.filter((c) => c.method === 'POST' && c.path === '/api/v1/email/sync').length;
  await page.goto('/email');
  await expect.poll(syncs).toBe(1);
  // Now fresh: no more checks, and no "Email checked" toast for one the user didn't ask for.
  await page.waitForTimeout(1500);
  expect(syncs()).toBe(1);
  await expect(page.getByText('Email checked')).toHaveCount(0);
});

test('a freshly checked mailbox isn’t checked again on opening Email', async ({ page }) => {
  const api = await fakeApi(page, {
    'GET /api/v1/email/overview': () => ({
      status: 'active', counts: { needs_reply: 0, bills: 0, updates: 0, low_priority: 0, other: 0 },
      last_sync_at: new Date(Date.now() - 60_000).toISOString(), last_error: null, ai_enabled: false,
    }),
    'GET /api/v1/email/messages': () => [],
  });
  await page.goto('/email');
  await expect.poll(() => api.calls.filter((c) => c.path.startsWith('/api/v1/email/messages')).length).toBeGreaterThan(0);
  await page.waitForTimeout(1500);
  expect(api.calls.some((c) => c.path === '/api/v1/email/sync')).toBe(false);
});

test('Email follows the server’s check interval', async ({ page }) => {
  const overview = (interval: number) => ({
    status: 'active', counts: { needs_reply: 0, bills: 0, updates: 0, low_priority: 0, other: 0 },
    last_sync_at: new Date(Date.now() - 10 * 60_000).toISOString(), last_error: null, ai_enabled: false,
    sync_interval_minutes: interval,
  });
  let current = overview(15); // GMAIL_SYNC_INTERVAL_MINUTES=15: checked 10 minutes ago is fresh
  const api = await fakeApi(page, {
    'GET /api/v1/email/overview': () => current,
    'GET /api/v1/email/messages': () => [],
    'POST /api/v1/email/sync': () => ({ new_messages: 0 }),
  });
  const syncs = () => api.calls.filter((c) => c.path === '/api/v1/email/sync').length;
  await page.goto('/email');
  await expect.poll(() => api.calls.filter((c) => c.path.startsWith('/api/v1/email/messages')).length).toBeGreaterThan(0);
  await page.waitForTimeout(1500);
  expect(syncs()).toBe(0);

  current = overview(5); // with 5, the same mailbox is out of date
  await page.reload();
  await expect.poll(syncs).toBe(1);
});

// ---------- review batch 1 ----------

test('on the website, a server outage on load keeps you signed in', async ({ page }) => {
  await fakeApi(page, { 'POST /api/v1/auth/refresh': () => failWith(503, 'Down for a moment') });
  await page.goto('/tasks');
  await expect(page.getByText('Can’t reach Personal AI Agent')).toBeVisible();
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});

const HEALTH_GOALS = {
  enabled: true, consented_at: '2026-11-01T09:00:00Z', water_goal_ml: 2000, sleep_goal_min: 480, exercise_goal_min: 30,
  include_in_brief: true, ai_tips: false, steps_goal: 8000, sync_source: null, last_synced_at: null, devices: [],
};
const healthRoutes = {
  'GET /api/v1/health/profile': () => HEALTH_GOALS,
  'GET /api/v1/health/today': () => ({
    date: '2026-12-06', goals: HEALTH_GOALS, water_ml: 0, exercise_min: 0, sleep_min: null, steps: 0, meals: [], tips: [],
    disclaimer: 'Not medical advice.', appointments: [], refills: [], vitals: {}, doses: [],
  }),
  'GET /api/v1/health/week': () => [],
  'GET /api/v1/health/medications': () => [],
  'GET /api/v1/health/appointments': () => [],
};

test('turning off the Health agent asks first', async ({ page }) => {
  const api = await fakeApi(page, { ...healthRoutes, 'PUT /api/v1/health/profile': (b) => ({ ...HEALTH_GOALS, ...(b as object) }),
    'PATCH /api/v1/health/profile': (b) => ({ ...HEALTH_GOALS, ...(b as object) }) });
  await page.goto('/health');
  await page.getByRole('tab', { name: 'Documents and settings' }).click();
  await page.getByText('Goals and privacy').click();
  const changes = () => api.calls.filter((c) => c.path === '/api/v1/health/profile' && c.method !== 'GET');
  page.once('dialog', (d) => d.dismiss());
  await page.getByRole('button', { name: 'Turn off the Health agent' }).click();
  await page.waitForTimeout(300);
  expect(changes()).toHaveLength(0);
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Turn off the Health agent' }).click();
  await expect.poll(() => changes().map((c) => c.body)).toEqual([{ enabled: false }]);
});

test('after a failed log, logging again sends only what wasn’t saved', async ({ page }) => {
  let posts = 0;
  const api = await fakeApi(page, {
    ...healthRoutes,
    'POST /api/v1/health/parse': () => ({ used_ai: false, entries: [
      { kind: 'water', amount: 500, unit: 'ml', label: 'Water 500 ml' },
      { kind: 'exercise', amount: 30, unit: 'min', label: 'Exercise 30 min' },
    ] }),
    'POST /api/v1/health/logs': () => (++posts === 2 ? failWith(503, 'Try again') : { id: `l${posts}` }),
  });
  await page.goto('/health');
  await page.getByLabel('What did you do today?').fill('drank 500 ml, walked 30 min');
  await page.getByRole('button', { name: 'Read it' }).click();
  await page.getByRole('button', { name: 'Log 2' }).click();
  // Water was saved before the walk failed: only the walk is left to log.
  await expect(page.getByRole('button', { name: 'Log 1' })).toBeVisible();
  await expect(page.getByText('Water 500 ml')).toHaveCount(0);
  await page.getByRole('button', { name: 'Log 1' }).click();
  await expect.poll(() => api.calls.filter((c) => c.path === '/api/v1/health/logs').map((c) => (c.body as { kind: string }).kind))
    .toEqual(['water', 'exercise', 'exercise']);
});

test('a list longer than five rows shows five at a time with a pager', async ({ page }) => {
  const task = (i: number) => ({
    id: `t${i}`, title: `Paged task ${i}`, notes: null, due_at: null,
    priority: 'normal', status: 'open', source_agent: 'task', completed_at: null,
  });
  await fakeApi(page, {
    'GET /api/v1/tasks': (_body, req) => new URL(req.url()).searchParams.get('view') === 'overdue'
      ? [] : Array.from({ length: 7 }, (_, i) => task(i + 1)),
  });
  await page.goto('/tasks');
  await expect(page.getByText('Paged task 1', { exact: true })).toBeVisible();
  await expect(page.getByText(/1–5 of 7/)).toBeVisible();
  await expect(page.getByText('Paged task 6', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByText('Paged task 6', { exact: true })).toBeVisible();
  await expect(page.getByText(/6–7 of 7/)).toBeVisible();
  await expect(page.getByText('Paged task 1', { exact: true })).toHaveCount(0);
});

test('completing the open task keeps its details on screen', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'the detail panel is the wide layout');
  let done = false;
  const task = () => ({
    id: 't1', title: 'Send the invoice', notes: null, due_at: null, priority: 'normal',
    status: done ? 'done' : 'open', source_agent: 'user', completed_at: null,
  });
  await page.setViewportSize({ width: 1400, height: 900 });
  await fakeApi(page, {
    // Once done it leaves the Today list, as on the real server.
    'GET /api/v1/tasks': () => (done ? [] : [task()]),
    'PATCH /api/v1/tasks/t1': () => { done = true; return task(); },
  });
  await page.goto('/tasks?task=t1');
  await page.getByRole('button', { name: 'Mark as complete' }).click();
  await expect(page.getByRole('button', { name: 'Mark as open' })).toBeVisible();
  await expect(page.getByLabel('Task notes')).toBeVisible();
});

test('the calendar’s month header fits a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await fakeApi(page, {
    'GET /api/v1/calendar': () => ({
      status: 'connected', sync_to_tasks: false, synced_at: null, timezone: 'UTC', events: [], tasks: [],
    }),
  });
  await page.goto('/calendar');
  for (const name of ['Today', 'Previous month', 'Next month']) {
    const box = (await page.getByRole('button', { name, exact: true }).boundingBox())!;
    expect(box.x + box.width, name).toBeLessThanOrEqual(320);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('on a small desktop window, the email reader keeps a usable width', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'the three-pane email layout is the wide one');
  await page.setViewportSize({ width: 960, height: 800 });
  await fakeApi(page, {
    'GET /api/v1/email/overview': () => ({
      status: 'active', counts: { needs_reply: 0, bills: 0, updates: 0, low_priority: 0, other: 0 },
      last_sync_at: new Date().toISOString(), last_error: null, ai_enabled: false, sync_interval_minutes: 5,
    }),
    'GET /api/v1/email/messages': () => [],
  });
  await page.goto('/email');
  const hint = page.getByText(/Its summary, to-dos and a reply draft appear here/);
  await expect(hint).toBeVisible();
  expect((await hint.boundingBox())!.width).toBeGreaterThan(330);
  await expect(page.getByRole('tab', { name: /Bills/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(960);
});
