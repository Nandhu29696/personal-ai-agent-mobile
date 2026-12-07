import { expect, test, type Page } from '@playwright/test';

import { failWith, fakeApi, USER, type FakeApi } from './fake-api';

// The Weather page's climate parts: the air-quality and UV card, climate warnings, and the
// "Climate news alerts" switch, which saves to the account and survives a reload.

const PLACE = {
  id: '00000000-0000-4000-8000-0000000000aa', label: 'Home', name: 'Leeds, England, United Kingdom',
  latitude: 53.8, longitude: -1.55, timezone: 'Europe/London', is_primary: true, alerts_enabled: true,
};

function forecast() {
  const day = (i: number) => new Date(Date.UTC(2026, 6, 1 + i)).toISOString().slice(0, 10);
  return {
    place: { id: PLACE.id, label: PLACE.label, name: PLACE.name },
    timezone: 'Europe/London',
    utc_offset_seconds: 3600,
    current: {
      temperature: 31, feels_like: 34, wind_speed: 9, precipitation: 0, summary: 'Clear sky', weather_code: 0,
      rain_probability: 5, is_day: true, local_time: `${day(0)}T13:00`, sunrise: `${day(0)}T04:40`,
      sunset: `${day(0)}T21:40`, uv_max: 9,
    },
    air: { us_aqi: 164, pm2_5: 61, peak_aqi: 215, peak_time: `${day(0)}T20:00`, label: 'Unhealthy' },
    climate: [{ kind: 'heatwave', title: 'Heatwave: up to 34°C for 3 days', start: day(0), end: day(2), urgent: false }],
    warnings: [],
    hourly: [],
    daily: [0, 1, 2, 3, 4].map((i) => ({
      date: day(i), temp_min: 17, temp_max: 31 - i, precipitation_probability: 5, weather_code: 0, summary: 'Clear sky',
    })),
  };
}

/** The API for the page; the climate-watch setting lives here like on the server. */
async function weatherApi(page: Page): Promise<FakeApi> {
  const watch = { enabled: true, last_sent_on: null as string | null };
  return fakeApi(page, {
    'GET /api/v1/weather/places': () => [PLACE],
    'GET /api/v1/weather/forecast': () => forecast(),
    'GET /api/v1/weather/climate-watch': () => watch,
    'PUT /api/v1/weather/climate-watch': (body) => Object.assign(watch, body as { enabled: boolean }),
  });
}

test('shows air quality, UV and the climate warning', async ({ page }) => {
  const api = await weatherApi(page);
  await page.goto('/weather');
  await expect(page.getByText('Air 164')).toBeVisible();
  await expect(page.getByText('Unhealthy · up to 215 later')).toBeVisible();
  await expect(page.getByText('UV 9')).toBeVisible();
  await expect(page.getByText('Very high today')).toBeVisible();
  await expect(page.getByText('Heatwave: up to 34°C for 3 days')).toBeVisible();
  expect(api.unexpected).toEqual([]);
});

test('climate news alerts can be turned off, and stay off after a reload', async ({ page }) => {
  const api = await weatherApi(page);
  await page.goto('/weather');
  const alerts = page.getByRole('switch', { name: 'Climate news alerts' });
  await expect(alerts).toBeChecked();

  await alerts.click();
  await expect(alerts).not.toBeChecked();
  await expect.poll(() => api.calls.filter((c) => c.method === 'PUT').map((c) => c.body)).toEqual([{ enabled: false }]);

  await page.reload();
  await expect(page.getByText('Air 164')).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Climate news alerts' })).not.toBeChecked();

  await page.getByRole('switch', { name: 'Climate news alerts' }).click();
  await expect(page.getByRole('switch', { name: 'Climate news alerts' })).toBeChecked();
  // The switch flips at once; the request follows, so wait for it.
  await expect.poll(() => api.calls.filter((c) => c.method === 'PUT').map((c) => c.body)).toEqual([{ enabled: false }, { enabled: true }]);
  expect(api.unexpected).toEqual([]);
});

test('no air or UV card when the forecast has neither', async ({ page }) => {
  const api = await weatherApi(page);
  api.routes['GET /api/v1/weather/forecast'] = () => ({
    ...forecast(), air: null, climate: [], current: { ...forecast().current, uv_max: null, sunrise: null },
  });
  await page.goto('/weather');
  await expect(page.getByText('Climate news alerts')).toBeVisible();
  await expect(page.getByText(/^Air \d+/)).toHaveCount(0);
  await expect(page.getByText(/^UV \d+/)).toHaveCount(0);
  await expect(page.getByText('Heatwave: up to 34°C for 3 days')).toHaveCount(0);
});

// "Use my location": a first visit sets weather up from where the user is, only with their OK.

const LOCATED = { name: 'Leeds, England, United Kingdom', latitude: 53.8008, longitude: -1.5491, timezone: 'Europe/London', country_code: null };

/** A user with no places yet; saving one makes it show up like on the server. */
async function emptyWeatherApi(page: Page): Promise<FakeApi> {
  const places: (typeof PLACE)[] = [];
  return fakeApi(page, {
    'GET /api/v1/weather/places': () => places,
    'GET /api/v1/weather/locate': () => LOCATED,
    'POST /api/v1/weather/places': (body) => {
      const saved = { ...PLACE, ...(body as object), is_primary: true, alerts_enabled: true };
      places.push(saved);
      return saved;
    },
    'GET /api/v1/weather/forecast': () => forecast(),
    'GET /api/v1/weather/climate-watch': () => ({ enabled: true, last_sent_on: null }),
  });
}

test('a first visit finds the user’s town on arrival once the browser allows it', async ({ page, context }) => {
  await context.setGeolocation({ latitude: 53.80081234, longitude: -1.54912345 });
  await context.grantPermissions(['geolocation']);
  const api = await emptyWeatherApi(page);
  // Nothing to tap: once the browser allows it, the town is found on arrival.
  await page.goto('/weather');
  await expect(page.getByRole('button', { name: 'Home · Leeds' })).toBeVisible();
  await expect(page.getByText('31°').first()).toBeVisible();

  const locate = api.calls.find((c) => c.path.startsWith('/api/v1/weather/locate'))!;
  expect(locate.path).toContain('latitude=53.8008');
  const saved = api.calls.find((c) => c.method === 'POST' && c.path === '/api/v1/weather/places')!;
  expect(saved.body).toMatchObject({ label: 'Home', name: LOCATED.name, timezone: 'Europe/London' });
  expect(api.unexpected).toEqual([]);
});

test('if location was already allowed, weather sets itself up', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 53.8, longitude: -1.55 });
  const api = await emptyWeatherApi(page);
  await page.goto('/weather');
  await expect(page.getByRole('button', { name: 'Home · Leeds' })).toBeVisible();
  expect(api.unexpected).toEqual([]);
});

test('if location is blocked, it says so and searching still works', async ({ page }) => {
  // No permission granted: the browser refuses.
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (_ok, fail) =>
      fail?.({ code: 1, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3, message: 'denied' } as GeolocationPositionError);
  });
  await emptyWeatherApi(page);
  await page.goto('/weather');
  // The attempt on arrival is refused, and the page says so.
  await expect(page.getByText(/Location is blocked for this site/)).toBeVisible();
  await page.getByRole('button', { name: 'Search for your town' }).click();
  await expect(page.getByLabel('Search for a place')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use my current location' })).toBeVisible();
});

test('after signing out, the next person sees none of the last one’s data', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'uses the desktop top bar to move between pages');
  const OTHER = { ...USER, id: '00000000-0000-4000-8000-000000000002', email: 'kim@example.com', display_name: 'Kim' };
  let who: 'sam' | 'kim' = 'sam';
  await fakeApi(page, {
    // Kim's request fails, so only a leftover copy of Sam's could put a place on screen.
    'GET /api/v1/weather/places': () => (who === 'sam' ? [PLACE] : failWith(500, 'Down')),
    'GET /api/v1/weather/forecast': () => forecast(),
    'GET /api/v1/weather/climate-watch': () => ({ enabled: true, last_sent_on: null }),
    'POST /api/v1/auth/logout': () => null,
    'POST /api/v1/auth/login': () => {
      who = 'kim';
      return { access_token: 'kim', refresh_token: null, expires_in: 900, user: OTHER };
    },
  });
  await page.goto('/weather');
  await expect(page.getByRole('button', { name: 'Home · Leeds' })).toBeVisible();

  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await page.getByLabel('Email').fill('kim@example.com');
  await page.getByRole('textbox', { name: 'Password' }).fill('a long password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).not.toHaveURL(/login/);

  // Moving within the app (no reload), so only the app's own cache could show Sam's place.
  await page.getByRole('link', { name: 'Weather' }).click();
  // Kim's places failed to load: that's said, rather than showing Sam's or the first-run setup.
  await expect(page.getByText('Couldn’t load your places')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Home · Leeds' })).toHaveCount(0);
});
