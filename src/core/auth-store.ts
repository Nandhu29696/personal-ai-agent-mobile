import { isAxiosError } from 'axios';
import { Platform } from 'react-native';
import { create } from 'zustand';

import { IS_WEB, api, errorMessage, setTokenHooks } from './api';
import { getGoogleIdToken, googleSignOut } from './google';
import { deleteToken, getToken, setToken } from './token-storage';
import { unregisterPush } from './push';
import { disableWebPush } from './web-push';

const REFRESH_KEY = 'personal-ai-agent.refresh_token';
// Phone: proof this device already confirmed a sign-in by email (the website keeps it in an
// httpOnly cookie instead). It survives sign-out, so signing back in here needs no email.
/** Web only: a flag (not a secret) that this browser has a session cookie, so a first visit
 * doesn't call /auth/refresh just to be told 401. */
const WEB_SESSION_KEY = 'personal-ai-agent.web_session';
const DEVICE_KEY = 'personal-ai-agent.device_token';

export type User = {
  id: string;
  email: string;
  email_verified: boolean;
  display_name: string | null;
  avatar_url: string | null;
  roles?: string[];
  profile?: { timezone: string; language: string; phone: string | null } | null;
  /** Has an authenticator app set up. */
  mfa_enabled?: boolean;
  /** Must have one (own choice, an admin's switch or the app-wide setting). */
  mfa_required?: boolean;
};

// refresh_token is null for the web app: the server keeps it in an httpOnly cookie instead.
type TokenPair = {
  access_token: string;
  refresh_token: string | null;
  expires_in: number;
  user: User;
  device_token?: string | null;
};

/** The password was right but this device is new: waiting for the emailed link or code. */
export type PendingLogin = {
  challengeId: string;
  waitToken: string;
  emailHint: string;
  /** Epoch ms: the link and code stop working. */
  expiresAt: number;
  /** Epoch ms: "Send again" can be used. */
  resendAt: number;
};

/** Sign-in is paused on a step: confirm the email address (new account), or the authenticator code. */
export type Gate =
  | { kind: 'verify'; email: string; password: string | null; resendAt: number; mailSent: boolean }
  | { kind: 'mfa'; token: string };

type MfaRequired = { status: 'mfa_required'; mfa_token: string };
type Registered = { status: 'verify_email'; email: string; retry_after: number; mail_sent: boolean };

function isMfa(data: unknown): data is MfaRequired {
  return !!data && typeof data === 'object' && (data as MfaRequired).status === 'mfa_required';
}

type Challenge = {
  status: 'confirm_email';
  challenge_id: string;
  wait_token: string;
  email_hint: string;
  expires_in: number;
  resend_after: number;
};

/** "Edge on Windows", "iPhone app": shown in the email and in the trusted devices list. */
export function deviceLabel(): string {
  if (!IS_WEB) return Platform.OS === 'ios' ? 'iPhone app' : 'Android app';
  const ua = globalThis.navigator?.userAgent ?? '';
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS'
    : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return os ? `${browser} on ${os}` : browser;
}

/** Phone: the saved trusted-device token, sent along so the server can say "this device". */
export async function savedDeviceToken(): Promise<string | null> {
  return IS_WEB ? null : getToken(DEVICE_KEY);
}

type AuthState = {
  /** offline: the phone has a saved sign-in but couldn't reach the server to use it. */
  status: 'loading' | 'signedOut' | 'signedIn' | 'offline';
  /** How this visit began: a sign-in just now, or a session that was still valid when the app opened. */
  entry: 'signin' | 'restored' | null;
  user: User | null;
  /** Kept in memory only. The refresh token lives in the Keystore / Keychain (localStorage on web). */
  accessToken: string | null;
  busy: boolean;
  /** Offline and trying the server again (the offline screen stays up meanwhile). */
  retrying: boolean;
  error: string | null;
  /** Set while a new device waits for the sign-in to be confirmed from the email. */
  pending: PendingLogin | null;
  /** Set while sign-in waits for the emailed address code or the authenticator code. */
  gate: Gate | null;
  /** The 6-digit code emailed at sign-up. Signs in when it is right. */
  verifyEmailCode: (code: string) => Promise<void>;
  /** A new address code. Returns seconds until another can be sent. */
  resendVerifyEmail: () => Promise<number>;
  /** The authenticator-app code. */
  submitMfaCode: (code: string) => Promise<void>;
  cancelGate: () => void;
  bootstrap: () => Promise<void>;
  /** On the website Google's button supplies the ID token; the phone apps fetch their own. */
  signInWithGoogle: (idToken?: string) => Promise<void>;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  /** Ask whether the emailed link was used yet (signs in when it was). */
  checkPending: () => Promise<void>;
  /** The 6-digit code from the email, for when it was opened on another device. */
  confirmLoginCode: (code: string) => Promise<void>;
  /** A new link and code. Returns seconds until the next one is allowed. */
  resendLoginEmail: () => Promise<number>;
  /** "Use a different account": back to the sign-in form. */
  cancelPending: () => void;
  devLogin: () => Promise<void>;
  clearError: () => void;
  signOut: () => Promise<void>;
  /** Sign out on every device (revokes all sessions), then here. */
  signOutEverywhere: () => Promise<void>;
  /** After the account is deleted: forget local tokens without calling the server. */
  forgetLocal: () => Promise<void>;
  /** Replace the cached user after a profile change. */
  setUser: (user: User) => void;
};

let refreshing: Promise<string | null> | null = null;

export const useAuth = create<AuthState>((set, get) => {
  async function accept(pair: TokenPair, how: 'signin' | 'restored' = 'signin') {
    if (pair.refresh_token && !IS_WEB) await setToken(REFRESH_KEY, pair.refresh_token);
    if (pair.device_token && !IS_WEB) await setToken(DEVICE_KEY, pair.device_token);
    if (IS_WEB) await setToken(WEB_SESSION_KEY, '1');
    // `entry` says how this visit began, for the welcome message; later token refreshes keep it.
    const entry = get().status === 'signedIn' ? get().entry : how;
    set({ status: 'signedIn', user: pair.user, accessToken: pair.access_token, error: null, pending: null, gate: null, entry });
  }

  /** The waiting sign-in can't finish (expired, stopped from the email, too many codes). */
  function ended(error: unknown): boolean {
    const code = isAxiosError(error) ? error.response?.status : undefined;
    if (code !== 410 && code !== 403) return false;
    set({ pending: null, error: errorMessage(error) });
    return true;
  }

  function waitBody() {
    const p = get().pending;
    return p ? { challenge_id: p.challengeId, wait_token: p.waitToken } : null;
  }

  async function clear() {
    await deleteToken(REFRESH_KEY);
    await deleteToken(WEB_SESSION_KEY);
    set({ status: 'signedOut', user: null, accessToken: null, entry: null });
  }

  // One refresh at a time, shared by every request that hit a 401.
  function refresh(): Promise<string | null> {
    refreshing ??= (async () => {
      // Phone: the token from the Keychain / Keystore. Web: the browser sends the cookie.
      const stored = IS_WEB ? null : await getToken(REFRESH_KEY);
      if (!IS_WEB && !stored) return null;
      if (IS_WEB && !(await getToken(WEB_SESSION_KEY))) return null; // never signed in here
      try {
        const { data } = await api.post<TokenPair>('/api/v1/auth/refresh', IS_WEB ? {} : { refresh_token: stored });
        await accept(data, 'restored');
        return data.access_token;
      } catch (error) {
        if (isAxiosError(error) && error.response?.status === 401) await clear();
        else set({ error: errorMessage(error) });
        return null;
      }
    })().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  setTokenHooks({ getAccessToken: () => get().accessToken, refresh });

  async function run(task: () => Promise<void>) {
    set({ busy: true, error: null });
    try {
      await task();
    } catch (error) {
      set({ error: errorMessage(error) });
    } finally {
      set({ busy: false });
    }
  }

  return {
    status: 'loading',
    user: null,
    accessToken: null,
    busy: false,
    retrying: false,
    error: null,
    pending: null,
    gate: null,
    entry: null,

    bootstrap: async () => {
      // Web builds before the cookie change kept the token in localStorage: remove it.
      if (IS_WEB) await deleteToken(REFRESH_KEY);
      // Trying again from the offline screen keeps it up (not a blank "loading" screen).
      if (get().status === 'offline') {
        if (get().retrying) return;
        set({ retrying: true, error: null });
      }
      try {
        const token = await refresh();
        const status = get().status;
        if (!token && (status === 'loading' || status === 'offline')) {
          // A refused sign-in (401) has already signed out (and removed the saved token), so
          // this was the server not answering: say so, rather than sign the person out. The
          // web's cookie can't be read here, but a 401 would have ended it the same way.
          const kept = !!(await getToken(IS_WEB ? WEB_SESSION_KEY : REFRESH_KEY));
          set({ status: kept ? 'offline' : 'signedOut' });
        }
      } finally {
        set({ retrying: false });
      }
    },

    signInWithGoogle: (given) =>
      run(async () => {
        const idToken = given ?? (await getGoogleIdToken());
        if (!idToken) return; // cancelled
        const { data } = await api.post<TokenPair | MfaRequired>('/api/v1/auth/google', {
          id_token: idToken,
          device_label: deviceLabel(),
        });
        if (isMfa(data)) {
          set({ gate: { kind: 'mfa', token: data.mfa_token } });
          return;
        }
        await accept(data);
      }),

    signInWithPassword: (email, password) =>
      run(async () => {
        let res;
        try {
          res = await api.post<TokenPair | Challenge | MfaRequired>('/api/v1/auth/login', {
            email: email.trim(),
            password,
            device_label: deviceLabel(),
            device_token: await savedDeviceToken(),
          });
        } catch (error) {
          // Right password, address not confirmed yet: the code was just emailed.
          const body = isAxiosError(error) ? (error.response?.data as { code?: string; retry_after?: number; mail_sent?: boolean } | undefined) : undefined;
          if (isAxiosError(error) && error.response?.status === 403 && body?.code === 'email_not_verified') {
            set({ gate: { kind: 'verify', email: email.trim(), password, resendAt: Date.now() + (body.retry_after ?? 60) * 1000, mailSent: body.mail_sent !== false } });
            return;
          }
          throw error;
        }
        if (isMfa(res.data)) {
          set({ gate: { kind: 'mfa', token: res.data.mfa_token } });
          return;
        }
        if (res.status === 202) {
          const c = res.data as Challenge;
          const now = Date.now();
          set({
            pending: {
              challengeId: c.challenge_id,
              waitToken: c.wait_token,
              emailHint: c.email_hint,
              expiresAt: now + c.expires_in * 1000,
              resendAt: now + c.resend_after * 1000,
            },
          });
          return;
        }
        await accept(res.data as TokenPair);
      }),

    checkPending: async () => {
      const body = waitBody();
      if (!body) return;
      try {
        const res = await api.post<TokenPair>('/api/v1/auth/login/wait', body);
        // Cancelled meanwhile ("Use a different account"): don't sign in after all.
        if (res.status === 200 && get().pending?.challengeId === body.challenge_id) await accept(res.data);
      } catch (error) {
        ended(error); // anything else (offline for a moment): the next check tries again
      }
    },

    confirmLoginCode: (code) =>
      run(async () => {
        const body = waitBody();
        if (!body) return;
        try {
          const { data } = await api.post<TokenPair>('/api/v1/auth/login/code', { ...body, code });
          await accept(data);
        } catch (error) {
          if (!ended(error)) throw error;
        }
      }),

    resendLoginEmail: async () => {
      const body = waitBody();
      if (!body) return 0;
      set({ error: null });
      try {
        const { data } = await api.post<{ retry_after: number }>('/api/v1/auth/login/new-email', body);
        const p = get().pending;
        // New link and code: they work for another 15 minutes from now.
        if (p) set({ pending: { ...p, expiresAt: Date.now() + 15 * 60_000, resendAt: Date.now() + data.retry_after * 1000 } });
        return data.retry_after;
      } catch (error) {
        if (ended(error)) return 0;
        const retry = isAxiosError(error) && error.response?.status === 429
          ? Number(error.response.headers?.['retry-after']) || 0 : 0;
        const p = get().pending;
        if (p && retry) set({ pending: { ...p, resendAt: Date.now() + retry * 1000 } });
        set({ error: errorMessage(error) });
        return retry;
      }
    },

    cancelPending: () => set({ pending: null, error: null }),

    register: (name, email, password) =>
      run(async () => {
        const { data } = await api.post<TokenPair | Registered>('/api/v1/auth/register', {
          display_name: name.trim(),
          email: email.trim(),
          password,
          device_label: deviceLabel(),
        });
        if ('status' in data && data.status === 'verify_email') {
          // Not signed in yet: the address has to be confirmed with the emailed code first.
          set({ gate: { kind: 'verify', email: data.email, password, resendAt: Date.now() + data.retry_after * 1000, mailSent: data.mail_sent } });
          return;
        }
        await accept(data as TokenPair);
      }),

    verifyEmailCode: (code) =>
      run(async () => {
        const g = get().gate;
        if (g?.kind !== 'verify') return;
        await api.post('/api/v1/auth/email/confirm', { email: g.email, code });
        // Confirmed: sign in with the password just typed (or ask for it, if we don't have it).
        set({ gate: null });
        if (g.password) await get().signInWithPassword(g.email, g.password);
        else set({ error: 'Your email is confirmed. Sign in to continue.' });
      }),

    resendVerifyEmail: async () => {
      const g = get().gate;
      if (g?.kind !== 'verify') return 0;
      set({ error: null });
      try {
        const { data } = await api.post<{ retry_after: number }>('/api/v1/auth/email/new-code', { email: g.email });
        set({ gate: { ...g, resendAt: Date.now() + data.retry_after * 1000, mailSent: true } });
        return data.retry_after;
      } catch (error) {
        const retry = isAxiosError(error) && error.response?.status === 429
          ? Number(error.response.headers?.['retry-after']) || 0 : 0;
        if (retry) set({ gate: { ...g, resendAt: Date.now() + retry * 1000 } });
        set({ error: errorMessage(error) });
        return retry;
      }
    },

    submitMfaCode: (code) =>
      run(async () => {
        const g = get().gate;
        if (g?.kind !== 'mfa') return;
        try {
          const { data } = await api.post<TokenPair>('/api/v1/auth/login/mfa', {
            mfa_token: g.token, code, device_label: deviceLabel(),
          });
          await accept(data);
        } catch (error) {
          // The sign-in itself ran out (5 minutes): back to the form.
          if (isAxiosError(error) && error.response?.status === 401) set({ gate: null });
          throw error;
        }
      }),

    cancelGate: () => set({ gate: null, error: null }),

    clearError: () => set({ error: null }),

    // Local development only: the backend refuses this outside APP_ENV=local.
    devLogin: () =>
      run(async () => {
        const { data } = await api.post<TokenPair>('/api/v1/auth/dev-login', {
          email: 'alex@example.com',
          display_name: 'Alex',
          device_label: 'dev',
        });
        await accept(data);
      }),

    signOutEverywhere: async () => {
      // This device stops getting the signed-out person's alerts (needs the session, so first).
      if (IS_WEB) await disableWebPush();
      else await unregisterPush();
      await api.post('/api/v1/auth/logout-all');
      await googleSignOut();
      await clear();
    },

    setUser: (user: User) => set({ user }),

    forgetLocal: async () => {
      await googleSignOut();
      if (!IS_WEB) await deleteToken(DEVICE_KEY); // the account is gone
      await clear();
    },

    signOut: async () => {
      if (IS_WEB) await disableWebPush();
      else await unregisterPush();
      try {
        // The refresh token goes too (the cookie on the web), so the server ends this sign-in
        // even if the access token ran out while the app sat idle.
        const refresh_token = IS_WEB ? null : await getToken(REFRESH_KEY);
        await api.post('/api/v1/auth/logout', refresh_token ? { refresh_token } : {});
      } catch {
        // Still clear local state if the server is unreachable.
      }
      await googleSignOut();
      await clear();
    },
  };
});
