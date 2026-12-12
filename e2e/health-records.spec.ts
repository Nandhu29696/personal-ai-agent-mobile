import { expect, test } from '@playwright/test';

import { fakeApi } from './fake-api';

// Health records (vitals and medical info), medicine and appointment details, private
// health alerts, and how many days of mail to keep.

const GOALS = {
  enabled: true, consented_at: '2026-11-01T09:00:00Z', water_goal_ml: 2000, sleep_goal_min: 480, exercise_goal_min: 30,
  include_in_brief: true, alert_details: false, ai_tips: false, steps_goal: 8000, sync_source: null, last_synced_at: null, devices: [],
};
const health = {
  'GET /api/v1/health/profile': () => GOALS,
  'GET /api/v1/health/today': () => ({
    date: '2026-12-06', goals: GOALS, water_ml: 0, exercise_min: 0, sleep_min: null, steps: 0, meals: [], tips: [],
    disclaimer: 'Not medical advice.', appointments: [], refills: [], vitals: {}, doses: [],
  }),
  'GET /api/v1/health/week': () => [],
  'GET /api/v1/health/medications': () => [],
  'GET /api/v1/health/appointments': () => [],
};
const EMPTY_MEDICAL = { height_cm: null, birth_date: null, blood_group: null, allergies: [], conditions: [], emergency_contact: null, updated_at: null };

test('a blood pressure reading is saved and shown as typed', async ({ page }) => {
  const logs: object[] = [];
  const api = await fakeApi(page, {
    ...health,
    'GET /api/v1/health/medical': () => EMPTY_MEDICAL,
    'GET /api/v1/health/logs': () => logs,
    'POST /api/v1/health/logs': (b) => {
      const body = b as { systolic: number; diastolic: number };
      const row = { id: `l${logs.length}`, kind: 'blood_pressure', logged_at: new Date().toISOString(), amount: body.systolic,
        meal_slot: null, note: null, data: { systolic: body.systolic, diastolic: body.diastolic } };
      logs.unshift(row);
      return row;
    },
  });
  await page.goto('/health/records');
  await expect(page.getByText('No readings yet').first()).toBeVisible();
  await page.getByRole('textbox', { name: 'Systolic (top)' }).fill('128');
  await page.getByRole('textbox', { name: 'Diastolic (bottom)' }).fill('84');
  await page.getByRole('button', { name: 'Save reading' }).click();
  await expect(page.getByText('128/84 mmHg').first()).toBeVisible();
  expect(api.calls.find((c) => c.method === 'POST' && c.path === '/api/v1/health/logs')?.body).toEqual({ kind: 'blood_pressure', systolic: 128, diastolic: 84 });
  // The list asks only for vitals, all four kinds.
  const get = api.calls.find((c) => c.method === 'GET' && c.path.startsWith('/api/v1/health/logs'))!;
  expect(new URL(`http://x${get.path}`).searchParams.getAll('kind')).toEqual(['blood_pressure', 'pulse', 'blood_sugar', 'temperature']);
});

test('blood sugar in mmol/L keeps its unit and when it was taken', async ({ page }) => {
  const api = await fakeApi(page, {
    ...health,
    'GET /api/v1/health/medical': () => EMPTY_MEDICAL,
    'GET /api/v1/health/logs': () => [],
    'POST /api/v1/health/logs': () => ({ id: 'l1' }),
  });
  await page.goto('/health/records');
  await page.getByRole('tab', { name: 'Blood sugar' }).click();
  await page.getByRole('radio', { name: 'mmol/L' }).click();
  await page.getByRole('textbox', { name: 'Reading (mmol/L)' }).fill('5,4');
  await page.getByRole('radio', { name: 'Fasting' }).click();
  await page.getByRole('button', { name: 'Save reading' }).click();
  await expect.poll(() => api.calls.find((c) => c.method === 'POST' && c.path === '/api/v1/health/logs')?.body)
    .toEqual({ kind: 'blood_sugar', amount: 5.4, unit: 'mmol/L', context: 'fasting' });
});

test('medical info is added and shown back', async ({ page }) => {
  let saved = EMPTY_MEDICAL as Record<string, unknown>;
  const api = await fakeApi(page, {
    ...health,
    'GET /api/v1/health/logs': () => [],
    'GET /api/v1/health/medical': () => saved,
    'PUT /api/v1/health/medical': (b) => (saved = { ...(b as object), updated_at: '2026-12-06T10:00:00Z' }),
  });
  await page.goto('/health/records');
  await page.getByRole('button', { name: /^\W*Add$/ }).click();
  await page.getByRole('radio', { name: 'O+' }).click();
  await page.getByRole('textbox', { name: 'Add to allergies' }).fill('Penicillin');
  await page.getByRole('textbox', { name: 'Add to allergies' }).press('Enter');
  await page.getByRole('textbox', { name: 'Name' }).fill('Priya');
  await page.getByRole('textbox', { name: 'Phone' }).fill('+44 7700 900123');
  await page.getByRole('button', { name: /^\W*Save$/ }).click();
  await expect(page.getByText('Penicillin')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Call Priya' })).toBeVisible();
  expect(api.calls.find((c) => c.method === 'PUT')?.body).toEqual({
    height_cm: null, birth_date: null, blood_group: 'O+', allergies: ['Penicillin'], conditions: [],
    emergency_contact: { name: 'Priya', phone: '+44 7700 900123', relation: null },
  });
});

test('health alerts stay private unless details are switched on', async ({ page }) => {
  const api = await fakeApi(page, { ...health, 'PUT /api/v1/health/profile': (b) => ({ ...GOALS, ...(b as object) }) });
  await page.goto('/health');
  await page.getByRole('tab', { name: 'Documents and settings' }).click();
  await page.getByText('Goals and privacy').click();
  const details = page.getByRole('switch', { name: 'Show details in alerts' });
  await expect(details).not.toBeChecked();
  await details.click();
  await page.getByRole('button', { name: /^\W*Save$/ }).click();
  await expect.poll(() => (api.calls.find((c) => c.method === 'PUT')?.body as { alert_details?: boolean })?.alert_details).toBe(true);
});

test('a medicine and an appointment keep their details', async ({ page }) => {
  const api = await fakeApi(page, {
    ...health,
    'POST /api/v1/health/medications': () => ({ id: 'm1' }),
    'POST /api/v1/health/appointments': () => ({ id: 'a1' }),
  });
  await page.goto('/health/medicines');
  await page.getByRole('button', { name: 'Add a medicine' }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Metformin');
  await page.getByRole('textbox', { name: 'What it’s for (optional)' }).fill('Blood sugar');
  await page.getByRole('textbox', { name: 'How to take it (optional)' }).fill('With breakfast');
  await page.getByRole('textbox', { name: 'Prescribed by (optional)' }).fill('Dr Rao');
  await page.getByRole('button', { name: 'Save medicine' }).click();
  await expect.poll(() => api.calls.find((c) => c.path === '/api/v1/health/medications' && c.method === 'POST')?.body)
    .toMatchObject({ name: 'Metformin', purpose: 'Blood sugar', instructions: 'With breakfast', prescribed_by: 'Dr Rao' });

  // Saving closes the popup.
  await expect(page.getByRole('button', { name: 'Save medicine' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Add an appointment' }).click();
  await page.getByRole('textbox', { name: 'What', exact: true }).fill('Check-up');
  await page.getByRole('radio', { name: 'Dental' }).click();
  await page.getByRole('textbox', { name: 'Doctor or clinic (optional)' }).fill('Smile Clinic');
  await page.getByRole('textbox', { name: 'Phone (optional)' }).fill('020 7946 0000');
  await page.getByRole('textbox', { name: 'Date (YYYY-MM-DD)' }).fill('2026-12-20');
  await page.getByRole('textbox', { name: 'Time (HH:MM)' }).fill('10:30');
  await page.getByRole('button', { name: 'Save appointment' }).click();
  await expect.poll(() => api.calls.find((c) => c.path === '/api/v1/health/appointments' && c.method === 'POST')?.body)
    .toMatchObject({ title: 'Check-up', kind: 'dental', doctor: 'Smile Clinic', phone: '020 7946 0000' });
});

test('how many days of mail to keep is a choice on the Email page', async ({ page }) => {
  let days = 14;
  const overview = () => ({
    status: 'active', counts: { needs_reply: 0, bills: 0, updates: 0, low_priority: 0, other: 0 },
    last_sync_at: new Date().toISOString(), last_error: null, ai_enabled: false, sync_interval_minutes: 5, sync_days: days,
  });
  const api = await fakeApi(page, {
    'GET /api/v1/email/overview': overview,
    'GET /api/v1/email/messages': () => [],
    'PUT /api/v1/email/settings': (b) => {
      days = (b as { sync_days: number }).sync_days;
      return overview();
    },
  });
  await page.goto('/email');
  await expect(page.getByRole('radio', { name: '14 days' })).toBeChecked();
  await page.getByRole('radio', { name: '30 days' }).click();
  await expect(page.getByRole('radio', { name: '30 days' })).toBeChecked();
  // The choice shows at once; the save follows, so wait for it instead of reading the log now.
  await expect.poll(() => api.calls.filter((c) => c.method === 'PUT').map((c) => c.body)).toEqual([{ sync_days: 30 }]);
});
