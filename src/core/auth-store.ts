import { isAxiosError } from 'axios';
import { create } from 'zustand';

import { IS_WEB, api, errorMessage, setTokenHooks } from './api';
import { getGoogleIdToken, googleSignOut } from './google';
import { deleteToken, getToken, setToken } from './token-storage';
import { unregisterPush } from './push';
import { disableWebPush } from './web-push';

const REFRESH_KEY = 'personal-ai-agent.refresh_token';

export type User = {
  id: string;
  email: string;
  email_verified: boolean;
  display_name: string | null;
  avatar_url: string | null;
  roles?: string[];
  profile?: { timezone: string; language: string; phone: string | null } | null;
};

// refresh_token is null for the web app: the server keeps it in an httpOnly cookie instead.
type TokenPair = { access_token: string; refresh_token: string | null; expires_in: number; user: User };

type AuthState = {
  /** offline: the phone has a saved sign-in but couldn't reach the server to use it. */
  status: 'loading' | 'signedOut' | 'signedIn' | 'offline';
  user: User | null;
  /** Kept in memory only. The refresh token lives in the Keystore / Keychain (localStorage on web). */
  accessToken: string | null;
  busy: boolean;
  /** Offline and trying the server again (the offline screen stays up meanwhile). */
  retrying: boolean;
  error: string | null;
  bootstrap: () => Promise<void>;
  /** On the website Google's button supplies the ID token; the phone apps fetch their own. */
  signInWithGoogle: (idToken?: string) => Promise<void>;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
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
  async function accept(pair: TokenPair) {
    if (pair.refresh_token && !IS_WEB) await setToken(REFRESH_KEY, pair.refresh_token);
    set({ status: 'signedIn', user: pair.user, accessToken: pair.access_token, error: null });
  }

  async function clear() {
    await deleteToken(REFRESH_KEY);
    set({ status: 'signedOut', user: null, accessToken: null });
  }

  // One refresh at a time, shared by every request that hit a 401.
  function refresh(): Promise<string | null> {
    refreshing ??= (async () => {
      // Phone: the token from the Keychain / Keystore. Web: the browser sends the cookie.
      const stored = IS_WEB ? null : await getToken(REFRESH_KEY);
      if (!IS_WEB && !stored) return null;
      try {
        const { data } = await api.post<TokenPair>('/api/v1/auth/refresh', IS_WEB ? {} : { refresh_token: stored });
        await accept(data);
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
          const kept = IS_WEB || !!(await getToken(REFRESH_KEY));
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
        const { data } = await api.post<TokenPair>('/api/v1/auth/google', {
          id_token: idToken,
          device_label: 'mobile',
        });
        await accept(data);
      }),

    signInWithPassword: (email, password) =>
      run(async () => {
        const { data } = await api.post<TokenPair>('/api/v1/auth/login', {
          email: email.trim(),
          password,
          device_label: 'mobile',
        });
        await accept(data);
      }),

    register: (name, email, password) =>
      run(async () => {
        const { data } = await api.post<TokenPair>('/api/v1/auth/register', {
          display_name: name.trim(),
          email: email.trim(),
          password,
          device_label: 'mobile',
        });
        await accept(data);
      }),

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
