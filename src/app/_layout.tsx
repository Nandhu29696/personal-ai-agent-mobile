import { focusManager, MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { WEB_BACKGROUND } from '@/components/backdrop';
import { NotificationTaps } from '@/components/notification-taps';
import { Toaster } from '@/components/toaster';
import { WebTooltips } from '@/components/web-tooltips';
import { errorMessage } from '@/core/api';
import { useAuth } from '@/core/auth-store';
import { useChatPanel } from '@/core/chat';
import { colors } from '@/core/theme';
import { toast } from '@/core/toast';

export default function RootLayout() {
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: { queries: { retry: 1 } },
    // Every action says how it went: its own success message (meta.success), or the error.
    mutationCache: new MutationCache({
      onSuccess: (data, variables, _context, mutation) => {
        const success = mutation.options.meta?.success;
        const message = typeof success === 'function'
          ? (success as (v: unknown, d: unknown) => string | null)(variables, data)
          : success;
        if (message) toast.success(message);
      },
      onError: (error, _variables, _context, mutation) => {
        if (!mutation.options.meta?.silent) toast.error(errorMessage(error));
      },
    }),
  }));
  const bootstrap = useAuth((s) => s.bootstrap);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  // Another person may sign in next on this browser or phone: when the signed-in user goes
  // away or changes, drop everything cached for the last one (tasks, email, weather, chat).
  useEffect(() => useAuth.subscribe((now, before) => {
    const was = before.user?.id;
    if (was && now.user?.id !== was) {
      queryClient.clear();
      useChatPanel.setState({ open: false, conversationId: null, pending: null });
    }
  }), [queryClient]);

  useEffect(() => {
    if (Platform.OS === 'web') loadWebFont();
  }, []);

  // Phones: coming back to the app counts as focus, so pages refresh (the website gets this
  // from the browser's own focus events). Without it, yesterday's tasks stay on screen.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
    return () => sub.remove();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <StatusBar style="dark" />
        {/* Each screen paints its own wash (components/backdrop.tsx) and stays opaque. */}
        <ThemeProvider value={NAV_THEME}>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.pageBase } }} />
        </ThemeProvider>
        <Toaster />
        <NotificationTaps />
        <WebTooltips />
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}

/**
 * Web only: load Inter from Google Fonts and use it for text. The selector is more specific
 * than React Native Web's text class but loses to inline styles, so icon fonts are untouched.
 * The phone app keeps the platform font.
 */
function loadWebFont() {
  const doc = (globalThis as { document?: Document }).document;
  if (!doc || doc.getElementById('pa-font')) return;
  const link = doc.createElement('link');
  link.id = 'pa-font';
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap';
  doc.head.appendChild(link);
  const style = doc.createElement('style');
  style.textContent = `:root body div, :root body span, :root body input, :root body textarea, :root body button {
    font-family: Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  }
  :root body { -webkit-font-smoothing: antialiased; }
  ${WEB_BACKGROUND}`;
  doc.head.appendChild(style);
}

const NAV_THEME = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: colors.pageBase, card: colors.surface, primary: colors.accent, text: colors.fg, border: colors.line },
};
