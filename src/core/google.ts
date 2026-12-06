import { Platform } from 'react-native';

import { GOOGLE_WEB_CLIENT_ID } from './config';

type GoogleModule = typeof import('@react-native-google-signin/google-signin');

let cached: GoogleModule | null | undefined;

/** Loads the native module lazily: Expo Go doesn't include it, so the app must not crash there. */
function load(): GoogleModule | null {
  if (cached !== undefined) return cached;
  if (Platform.OS === 'web') return (cached = null);
  if (!GOOGLE_WEB_CLIENT_ID) return (cached = null);
  try {
    // Lazy require on purpose: the native module is missing in Expo Go and must not crash it.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod: GoogleModule = require('@react-native-google-signin/google-signin');
    mod.GoogleSignin.configure({
      webClientId: GOOGLE_WEB_CLIENT_ID, // sets the ID token audience the backend checks
      scopes: ['openid', 'email', 'profile'], // no Gmail here; that is a separate grant
    });
    cached = mod;
  } catch {
    cached = null;
  }
  return cached;
}

/** Phone apps: the native module. The website uses Google's own button (GoogleWebButton). */
export function isGoogleSignInAvailable(): boolean {
  if (Platform.OS === 'web') return !!GOOGLE_WEB_CLIENT_ID;
  return load() !== null;
}

/** Returns a Google ID token, or null if the user cancelled. */
export async function getGoogleIdToken(): Promise<string | null> {
  if (Platform.OS === 'web') {
    throw new Error('On the website, use the Continue with Google button.');
  }
  const mod = load();
  if (!mod) throw new Error('Google sign-in needs EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID and a development build.');
  await mod.GoogleSignin.hasPlayServices();
  const response = await mod.GoogleSignin.signIn();
  if (!mod.isSuccessResponse(response)) return null;
  return response.data.idToken ?? (await mod.GoogleSignin.getTokens()).idToken;
}

export async function googleSignOut(): Promise<void> {
  try {
    await load()?.GoogleSignin.signOut();
  } catch {
    // Signing out of Google is best effort; the Personal AI Agent session is already revoked.
  }
}
