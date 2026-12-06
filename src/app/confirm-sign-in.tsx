import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Backdrop } from '@/components/backdrop';
import { api, errorMessage } from '@/core/api';
import { useResponsive } from '@/core/responsive';
import { colors, radius, shadow } from '@/core/theme';

type Link = { status: 'waiting' | 'confirmed' | 'denied'; device_label: string | null; requested_at: string };
type View_ = { kind: 'loading' } | { kind: 'link'; link: Link } | { kind: 'error'; message: string };

function when(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Opened from the "Confirm your sign-in" email. Opening it only shows the request (mail
 * scanners open links too); nothing happens until a button is pressed. */
export default function ConfirmSignIn() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const { wide } = useResponsive();
  const [loaded, setView] = useState<View_>({ kind: 'loading' });
  const view: View_ = token ? loaded : { kind: 'error', message: 'This link is incomplete. Open it straight from the email.' };
  const [acting, setActing] = useState<'confirm' | 'deny' | null>(null);

  useEffect(() => {
    if (!token) return;
    let live = true;
    api.post<Link>('/api/v1/auth/login/link', { token })
      .then(({ data }) => live && setView({ kind: 'link', link: data }))
      .catch((e) => live && setView({ kind: 'error', message: errorMessage(e) }));
    return () => { live = false; };
  }, [token]);

  const answer = (approve: boolean) => {
    if (acting || !token) return;
    setActing(approve ? 'confirm' : 'deny');
    api.post<Link>(`/api/v1/auth/login/link/${approve ? 'confirm' : 'deny'}`, { token })
      .then(({ data }) => setView({ kind: 'link', link: data }))
      .catch((e) => setView({ kind: 'error', message: errorMessage(e) }))
      .finally(() => setActing(null));
  };

  const device = view.kind === 'link' ? view.link.device_label ?? 'a new device' : '';

  return (
    <SafeAreaView style={styles.root}>
      <Stack.Screen options={{ title: 'Confirm sign-in' }} />
      <Backdrop />
      <ScrollView contentContainerStyle={[styles.content, wide && styles.contentWide]}>
        <View style={styles.brand}>
          <View style={styles.logo}><Text style={styles.logoLetter}>P</Text></View>
          <Text style={styles.brandName}>Personal AI Agent</Text>
        </View>

        <View style={styles.card}>
          {view.kind === 'loading' && (
            <View style={styles.center}>
              <ActivityIndicator color={colors.accent} size="large" />
              <Text style={styles.muted}>Checking the link…</Text>
            </View>
          )}

          {view.kind === 'error' && (
            <>
              <Badge icon="time-outline" color={colors.muted} bg={colors.lineSoft} />
              <Text style={styles.h1}>Link not valid</Text>
              <Text style={styles.body}>{view.message}</Text>
              <Primary label="Go to sign in" onPress={() => router.replace('/login')} />
            </>
          )}

          {view.kind === 'link' && view.link.status === 'waiting' && (
            <>
              <Badge icon="shield-half-outline" color={colors.accent} bg={colors.accentSoft} />
              <Text style={styles.h1}>Is this you signing in?</Text>
              <Text style={styles.body}>Someone entered your password and is waiting to be let in.</Text>
              <View style={styles.facts}>
                <Fact icon="laptop-outline" label="Device" value={device} />
                <Fact icon="time-outline" label="When" value={when(view.link.requested_at)} last />
              </View>
              <Pressable accessibilityRole="button" disabled={!!acting} onPress={() => answer(true)}
                style={({ pressed }) => [styles.primary, (acting || pressed) && { opacity: 0.7 }]}>
                {acting === 'confirm' ? <ActivityIndicator color="#fff" /> : (
                  <><Ionicons name="checkmark" size={18} color="#fff" /><Text style={styles.primaryText}>Yes, sign me in</Text></>
                )}
              </Pressable>
              <Pressable accessibilityRole="button" disabled={!!acting} onPress={() => answer(false)}
                style={({ pressed }) => [styles.deny, (acting || pressed) && { opacity: 0.7 }]}>
                {acting === 'deny' ? <ActivityIndicator color={colors.danger} /> : (
                  <><Ionicons name="close" size={18} color={colors.danger} /><Text style={styles.denyText}>No, this wasn’t me</Text></>
                )}
              </Pressable>
            </>
          )}

          {view.kind === 'link' && view.link.status === 'confirmed' && (
            <>
              <Badge icon="checkmark-circle" color={colors.accent} bg={colors.accentSoft} />
              <Text style={styles.h1}>Sign-in confirmed</Text>
              <Text style={styles.body}>
                <Text style={styles.strong}>{device}</Text> is signing in now. Go back to it; it continues on its own. You can close this page.
              </Text>
            </>
          )}

          {view.kind === 'link' && view.link.status === 'denied' && (
            <>
              <Badge icon="hand-left-outline" color={colors.danger} bg={colors.dangerSoft} />
              <Text style={styles.h1}>Sign-in stopped</Text>
              <Text style={styles.body}>
                Nobody was let in. Someone knows your password, so change it now: open Personal AI Agent, then
                Settings, Account, Change password. Changing it also signs out every other device.
              </Text>
              <Primary label="Sign in to change it" onPress={() => router.replace('/login')} />
            </>
          )}
        </View>
        <Text style={styles.note}>We never ask for your password in an email. This page only confirms or stops a sign-in.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function Badge({ icon, color, bg }: { icon: keyof typeof Ionicons.glyphMap; color: string; bg: string }) {
  return <View style={[styles.badge, { backgroundColor: bg }]}><Ionicons name={icon} size={30} color={color} /></View>;
}

function Fact({ icon, label, value, last }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string; last?: boolean }) {
  return (
    <View style={[styles.fact, !last && styles.factLine]}>
      <Ionicons name={icon} size={18} color={colors.muted} />
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue} numberOfLines={2}>{value}</Text>
    </View>
  );
}

function Primary({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.primary, pressed && { opacity: 0.7 }]}>
      <Text style={styles.primaryText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.pageBase },
  content: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 32, gap: 18 },
  contentWide: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingTop: 72 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  logoLetter: { fontSize: 20, fontWeight: '800', color: '#fff' },
  brandName: { fontSize: 15, fontWeight: '700', color: colors.fg },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: 22, gap: 14, borderWidth: 1, borderColor: colors.line, ...shadow.card },
  center: { alignItems: 'center', gap: 12, paddingVertical: 28 },
  badge: { width: 60, height: 60, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  h1: { fontSize: 22, fontWeight: '700', color: colors.fg, letterSpacing: -0.4 },
  body: { fontSize: 14, lineHeight: 21, color: colors.body },
  strong: { fontWeight: '700', color: colors.fg },
  muted: { fontSize: 13, color: colors.muted },
  facts: { borderRadius: radius.md, backgroundColor: colors.bg, paddingHorizontal: 14 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  factLine: { borderBottomWidth: 1, borderBottomColor: colors.line },
  factLabel: { width: 60, fontSize: 12, fontWeight: '600', color: colors.muted },
  factValue: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.fg },
  primary: { height: 50, borderRadius: 14, backgroundColor: colors.accent, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  deny: {
    height: 50, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: 'rgba(180,40,30,0.3)',
    flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center',
  },
  denyText: { color: colors.danger, fontSize: 15, fontWeight: '700' },
  note: { fontSize: 12, lineHeight: 18, color: colors.muted, textAlign: 'center' },
});
