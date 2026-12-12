import type { Page, Request } from '@playwright/test';

/**
 * A stand-in for the backend, inside the browser: every call to the API is answered here, so
 * the tests need no server or database. The app is pointed at http://api.test (see
 * playwright.config.ts), which doesn't exist, so nothing can reach a real backend by mistake.
 *
 * Tests set `routes` for the endpoints a page needs; anything else returns 404 and is listed in
 * `unexpected`, so a test can say the page asked for nothing it didn't plan for.
 */
export type Handler = (body: unknown, req: Request) => unknown;

/** Answer after a pause, to test what the app does while a request is still on its way. */
export const slowly = <T,>(ms: number, value: T): Promise<T> => new Promise((r) => setTimeout(() => r(value), ms));

export type FakeApi = {
  routes: Record<string, Handler>;
  calls: { method: string; path: string; body: unknown }[];
  unexpected: string[];
};

/** A handler's answer that isn't plain JSON with status 200. */
const RAW = Symbol('raw');
type Raw = { [RAW]: { status: number; body: string; contentType: string; headers?: Record<string, string> } };

/** A streamed (Server-Sent Events) answer, like the assistant's chat. */
export const sse = (events: object[]): Raw => ({
  [RAW]: { status: 200, contentType: 'text/event-stream', body: events.map((e) => `data: ${JSON.stringify(e)}

`).join('') },
});

/** An error answer, e.g. failWith(503, 'No model'). */
export const failWith = (status: number, detail: string, headers?: Record<string, string>): Raw => ({
  [RAW]: { status, contentType: 'application/json', body: JSON.stringify({ detail }), headers },
});

/** A JSON answer with another success status, e.g. withStatus(202, { status: 'waiting' }). */
export const withStatus = (status: number, body: unknown): Raw => ({
  [RAW]: { status, contentType: 'application/json', body: JSON.stringify(body) },
});

export const USER = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'sam@example.test',
  email_verified: true,
  display_name: 'Sam',
  avatar_url: null,
  roles: ['user'],
  profile: { timezone: 'Europe/London', language: 'en', phone: null },
};

export async function fakeApi(page: Page, routes: Record<string, Handler>): Promise<FakeApi> {
  // The web app only asks for a session when this browser has had one (see auth-store.ts), so
  // tests that start signed in say so up front.
  await page.addInitScript(() => {
    try { localStorage.setItem('personal-ai-agent.web_session', '1'); } catch { /* blocked */ }
  });
  const api: FakeApi = {
    routes: {
      // Signed in: the web app asks for a fresh access token with its cookie on start-up.
      'POST /api/v1/auth/refresh': () => ({ access_token: 'test', refresh_token: null, expires_in: 900, user: USER }),
      // The app saves the browser's time zone to the profile on start-up, and keeps the user
      // the server sends back: that's whoever the test signed in (an admin, say), not USER.
      'PATCH /api/v1/me': async (body, req) => {
        const signedIn = ((await api.routes['POST /api/v1/auth/refresh'](null, req)) as { user: typeof USER }).user;
        return { ...signedIn, profile: { ...signedIn.profile, ...(body as object) } };
      },
      // Asked for on every signed-in page by the notification pop-ups: nothing to announce.
      'GET /api/v1/announcements': () => [],
      'GET /api/v1/approvals': () => [],
      'GET /api/v1/documents': () => [],
      'GET /api/v1/documents/settings': () => ({ health: false, travel: true, personal: false, other: true }),
      'GET /api/v1/reminders': () => [],
      'GET /api/v1/notifications/preferences': () => ({
        whatsapp_available: false, whatsapp_number: null, whatsapp_verified: false, push_enabled: false,
        email_enabled: false, whatsapp_enabled: false, quiet_hours_enabled: false, quiet_start: '22:00',
        quiet_end: '07:00', routing: {},
      }),
      ...routes,
    },
    calls: [],
    unexpected: [],
  };
  await page.route('http://api.test/**', async (route) => {
    const req = route.request();
    const origin = (await req.headerValue('origin')) ?? '*';
    const cors = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE',
      'Access-Control-Expose-Headers': 'X-Total-Count, Retry-After',
    };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const url = new URL(req.url());
    const key = `${req.method()} ${url.pathname}`;
    let body: unknown = null;
    try {
      body = req.postDataJSON();
    } catch {
      body = req.postData();
    }
    api.calls.push({ method: req.method(), path: url.pathname + url.search, body });
    const handler = api.routes[key];
    if (!handler) {
      api.unexpected.push(key);
      return route.fulfill({ status: 404, headers: cors, json: { detail: 'Not faked in this test' } });
    }
    const out = await handler(body, req);
    if (out && typeof out === 'object' && RAW in out) {
      const raw = (out as Raw)[RAW];
      return route.fulfill({ status: raw.status, headers: { ...cors, ...raw.headers }, contentType: raw.contentType, body: raw.body });
    }
    return route.fulfill({ status: 200, headers: cors, json: out ?? null });
  });
  return api;
}
