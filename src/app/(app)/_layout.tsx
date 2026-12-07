import { Redirect, Stack, usePathname } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { api } from '@/core/api';
import { useAuth, type User as AuthUser } from '@/core/auth-store';
import { WebShell } from '@/components/web-shell';
import { AssistantLauncher } from '@/components/chat/assistant-launcher';
import { NotificationCentre } from '@/components/notification-centre';
import { Offline } from '@/components/offline';
import { registerForPush, usePushStatus } from '@/core/push';
import { useResponsive } from '@/core/responsive';
import { resumeWebPush } from '@/core/web-push';
import { colors } from '@/core/theme';

/** Everything in (app) needs a signed-in user. */
export default function SignedInLayout() {
  const status = useAuth((s) => s.status);
  const userId = useAuth((s) => s.user?.id);
  const mustSetUpMfa = useAuth((s) => !!s.user?.mfa_required && !s.user?.mfa_enabled);
  const path = usePathname();
  const { web } = useResponsive();

  useEffect(() => {
    if (!userId) return;
    // The phone's time zone drives "today" and quiet hours on the server.
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (useAuth.getState().user?.profile?.timezone !== timezone) {
      // Keep the saved profile in step, so pages that show the time zone aren't out of date.
      api.patch<AuthUser>('/api/v1/me', { timezone })
        .then(({ data }) => { if (useAuth.getState().user?.id === data.id) useAuth.getState().setUser(data); })
        .catch(() => {});
    }
    // Web: re-register this browser if it already allowed notifications (never prompts).
    if (web) resumeWebPush();
    else registerForPush().then((result) => usePushStatus.setState({ status: result }));
  }, [userId, web]);

  if (status === 'loading') return null;
  if (status === 'signedOut') return <Redirect href="/login" />;
  if (status === 'offline') return <Offline />;
  // An admin (or the app-wide setting) requires two-step sign-in: set it up before anything else.
  if (mustSetUpMfa && !path.startsWith('/account/two-step')) return <Redirect href="/account/two-step?forced=1" />;
  const stack = <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.pageBase } }} />;
  // The web is a website at every width: its top bar sits above every signed-in page.
  if (web) return <WebShell><NotificationCentre />{stack}</WebShell>;
  // Phones: the assistant button floats over every screen.
  return (
    <View style={{ flex: 1 }}>
      <NotificationCentre />
      {stack}
      <AssistantLauncher />
    </View>
  );
}
