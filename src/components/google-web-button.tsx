import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import { GOOGLE_WEB_CLIENT_ID } from '@/core/config';
import { colors } from '@/core/theme';

/**
 * "Continue with Google" on the website: Google's own button (Google Identity Services).
 * It hands back the same kind of ID token the phone apps get, for the same client ID, so the
 * server checks it the same way. Only the name and email are asked for.
 */

type Gsi = {
  accounts: {
    id: {
      initialize: (o: {
        client_id: string; callback: (r: { credential?: string }) => void;
        ux_mode?: 'popup' | 'redirect'; auto_select?: boolean; cancel_on_tap_outside?: boolean;
        use_fedcm_for_button?: boolean;
      }) => void;
      renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
    };
  };
};

const SRC = 'https://accounts.google.com/gsi/client';
let loading: Promise<Gsi> | null = null;

function loadGsi(): Promise<Gsi> {
  const ready = (globalThis as { google?: Gsi }).google;
  if (ready?.accounts?.id) return Promise.resolve(ready);
  loading ??= new Promise<Gsi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SRC;
    script.async = true;
    script.onload = () => {
      const g = (globalThis as { google?: Gsi }).google;
      if (g?.accounts?.id) resolve(g); else reject(new Error('Google sign-in did not load'));
    };
    script.onerror = () => reject(new Error('Google sign-in did not load'));
    document.head.appendChild(script);
  }).catch((err) => {
    loading = null; // try again next time the page is opened
    throw err;
  });
  return loading;
}

export function GoogleWebButton({ onToken, disabled }: { onToken: (idToken: string) => void; disabled?: boolean }) {
  const host = useRef<ComponentRef<typeof View>>(null);
  const [width, setWidth] = useState(0);
  const [failed, setFailed] = useState(false);
  const latest = useRef(onToken);
  useEffect(() => { latest.current = onToken; }, [onToken]);

  useEffect(() => {
    if (!width || !GOOGLE_WEB_CLIENT_ID) return;
    let gone = false;
    loadGsi().then((g) => {
      const el = host.current as unknown as HTMLElement | null;
      if (gone || !el) return;
      g.accounts.id.initialize({
        client_id: GOOGLE_WEB_CLIENT_ID,
        callback: (r) => { if (r.credential) latest.current(r.credential); },
        ux_mode: 'popup',
        auto_select: false,
        use_fedcm_for_button: true,
      });
      el.innerHTML = '';
      // Google's button is 200–400px wide.
      g.accounts.id.renderButton(el, {
        type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', shape: 'rectangular',
        logo_alignment: 'center', width: Math.max(200, Math.min(400, Math.floor(width))),
      });
    }).catch(() => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, [width]);

  const measure = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    // Re-render only when the width really changes (Google's button has a fixed width).
    if (Math.abs(w - width) > 8) setWidth(w);
  };

  if (!GOOGLE_WEB_CLIENT_ID) {
    return <Text style={styles.note}>Google sign-in needs EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID in mobile/.env.</Text>;
  }
  return (
    <View onLayout={measure} style={[styles.wrap, disabled && styles.disabled]} pointerEvents={disabled ? 'none' : 'auto'}>
      <View ref={host} style={styles.host} />
      {failed && (
        <Text style={styles.note} accessibilityRole="alert">
          Couldn’t load Google sign-in. Check your connection, or use your email and password.
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', minHeight: 44, gap: 8 },
  host: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.6 },
  note: { fontSize: 13, color: colors.muted, textAlign: 'center', lineHeight: 19 },
});
