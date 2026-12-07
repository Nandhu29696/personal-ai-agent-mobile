import axios, { AxiosError, isAxiosError, type InternalAxiosRequestConfig } from 'axios';

import { Platform } from 'react-native';

import { API_BASE_URL } from './config';

export const IS_WEB = Platform.OS === 'web';

// Web: send cookies (the refresh token lives in an httpOnly cookie the page can't read) and
// say we're the web app, which the server requires before it reads that cookie.
// eslint-disable-next-line import/no-named-as-default-member -- axios.create is the documented API
export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  ...(IS_WEB ? { withCredentials: true, headers: { 'X-Client': 'web' } } : {}),
});

type TokenHooks = {
  getAccessToken: () => string | null;
  refresh: () => Promise<string | null>;
};

let hooks: TokenHooks | null = null;

/** The auth store registers itself here, which avoids a circular import. */
export function setTokenHooks(next: TokenHooks) {
  hooks = next;
}

/** For requests made without axios (the assistant's stream): the current access token. */
export const accessToken = () => hooks?.getAccessToken() ?? null;
/** A fresh access token after a 401, or null when signed out. */
export const refreshAccessToken = () => hooks?.refresh() ?? Promise.resolve(null);

api.interceptors.request.use((config) => {
  const token = hooks?.getAccessToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// On a 401, refresh once and retry the original request.
api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const config = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;
    // Signing in and refreshing can't be fixed by a refresh; every other call (including
    // /auth/email/* and /auth/logout-all) gets one retry with a fresh token.
    const isAuthCall = /\/auth\/(refresh|login|register|google|dev-login|logout)$/.test(config?.url ?? '');
    if (error.response?.status === 401 && config && !config._retried && !isAuthCall && hooks) {
      config._retried = true;
      const token = await hooks.refresh();
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
        return api(config);
      }
    }
    throw error;
  },
);

/** For calls that wait on the AI model (summaries, drafts), which can take longer than other requests. */
export const AI_TIMEOUT_MS = 60_000;

export function errorMessage(error: unknown): string {
  if (isAxiosError(error)) {
    if (!error.response && error.code === 'ECONNABORTED') return 'This took too long. Try again in a moment.';
    if (!error.response) return `Can't reach the Personal AI Agent server at ${API_BASE_URL}.`;
    const detail = (error.response.data as { detail?: unknown } | undefined)?.detail;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail) && typeof detail[0]?.msg === 'string') {
      return String(detail[0].msg).replace(/^Value error, /, '');
    }
    return `Request failed (${error.response.status}).`;
  }
  return error instanceof Error ? error.message : 'Something went wrong.';
}
