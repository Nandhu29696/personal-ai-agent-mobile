import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { SpamHint } from '@/components/spam-hint';
import { useAuth, type PendingLogin } from '@/core/auth-store';
import { colors, radius } from '@/core/theme';

const POLL_MS = 3000;

function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** After the right password on a new device: wait here for the emailed link, or type the code. */
export function CheckEmail({ pending }: { pending: PendingLogin }) {
  const { busy, error, checkPending, confirmLoginCode, resendLoginEmail, cancelPending, clearError } = useAuth();
  const [code, setCode] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  // Ask every few seconds whether the link was opened; a hidden browser tab skips its turns.
  const expired = now >= pending.expiresAt;
  useEffect(() => {
    if (expired) return;
    const poll = setInterval(() => {
      if (Platform.OS === 'web' && globalThis.document?.hidden) return;
      void checkPending();
    }, POLL_MS);
    return () => clearInterval(poll);
  }, [checkPending, expired, pending.challengeId]);

  const digits = code.replace(/\D/g, '');
  const submit = () => {
    if (digits.length === 6 && !busy) void confirmLoginCode(digits);
  };
  const resend = async () => {
    setResending(true);
    setResent(false);
    const wait = await resendLoginEmail();
    setResending(false);
    if (wait && !useAuth.getState().error) {
      setResent(true);
      setCode('');
    }
  };
  const resendIn = Math.ceil((pending.resendAt - now) / 1000);

  if (expired) {
    return (
      <View style={styles.wrap}>
        <View style={[styles.badge, { backgroundColor: colors.lineSoft }]}>
          <Ionicons name="time-outline" size={30} color={colors.muted} />
        </View>
        <Text style={styles.h1}>This sign-in expired</Text>
        <Text style={styles.lede}>The link and code work for 15 minutes. Sign in again and we’ll send new ones.</Text>
        <Pressable accessibilityRole="button" onPress={cancelPending} style={({ pressed }) => [styles.primary, pressed && { opacity: 0.7 }]}>
          <Text style={styles.primaryText}>Sign in again</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.badge}>
        <Ionicons name="mail-unread-outline" size={30} color={colors.accent} />
        <View style={styles.badgeDot}><Ionicons name="shield-checkmark" size={14} color="#fff" /></View>
      </View>
      <Text style={styles.h1}>Check your email</Text>
      <Text style={styles.lede}>
        This browser or phone is new to your account, so we sent a sign-in link to{' '}
        <Text style={styles.strong}>{pending.emailHint}</Text>. Open it on any device and this page signs you in by itself.
      </Text>

      <View style={styles.waiting} accessibilityLiveRegion="polite">
        <ActivityIndicator color={colors.accent} />
        <View style={{ flex: 1 }}>
          <Text style={styles.waitingTitle}>Waiting for you to confirm…</Text>
          <Text style={styles.waitingNote}>The link and code work for another {clock((pending.expiresAt - now) / 1000)}</Text>
        </View>
      </View>

      <View style={styles.orRow}>
        <View style={styles.line} /><Text style={styles.or}>or enter the 6-digit code</Text><View style={styles.line} />
      </View>

      <View style={styles.codeRow}>
        <TextInput value={code} onChangeText={(v) => { setCode(v); if (error) clearError(); }}
          placeholder="000000" placeholderTextColor={colors.line} keyboardType="number-pad"
          autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={7} onSubmitEditing={submit}
          style={styles.code} accessibilityLabel="6-digit code from the email" />
        <Pressable accessibilityRole="button" disabled={digits.length !== 6 || busy} onPress={submit}
          style={({ pressed }) => [styles.confirm, (digits.length !== 6 || busy || pressed) && { opacity: 0.55 }]}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Confirm</Text>}
        </Pressable>
      </View>
      {error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
      {resent && !error && <Text style={styles.ok} accessibilityRole="alert">New email sent. The earlier link and code no longer work.</Text>}

      <SpamHint subject="Confirm your sign-in" />

      <View style={styles.actions}>
        <Pressable accessibilityRole="button" disabled={resending || resendIn > 0} onPress={() => void resend()}
          style={({ pressed }) => [styles.secondary, (resending || resendIn > 0 || pressed) && { opacity: 0.55 }]}>
          <Ionicons name="refresh" size={16} color={colors.fg} />
          <Text style={styles.secondaryText}>
            {resending ? 'Sending…' : resendIn > 0 ? `Send again in ${resendIn}s` : 'Send a new email'}
          </Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={cancelPending} style={styles.textButton}>
          <Text style={styles.link}>Use a different account</Text>
        </Pressable>
      </View>
      <Text style={styles.note}>
        Once confirmed, this device won’t ask again for 30 days. You can remove it in Settings under Account.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  badge: {
    width: 64, height: 64, borderRadius: 20, backgroundColor: colors.accentSoft,
    alignItems: 'center', justifyContent: 'center', marginTop: 4,
  },
  badgeDot: {
    position: 'absolute', right: -5, bottom: -5, width: 24, height: 24, borderRadius: 12,
    backgroundColor: colors.accent, borderWidth: 2, borderColor: colors.pageBase, alignItems: 'center', justifyContent: 'center',
  },
  h1: { fontSize: 26, fontWeight: '700', color: colors.fg, letterSpacing: -0.5, marginTop: 4 },
  lede: { fontSize: 14, lineHeight: 21, color: colors.body, marginTop: -6 },
  strong: { fontWeight: '700', color: colors.fg },
  waiting: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.md,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line,
  },
  waitingTitle: { fontSize: 14, fontWeight: '600', color: colors.fg },
  waitingNote: { fontSize: 12, color: colors.muted, marginTop: 2 },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  line: { flex: 1, height: 1, backgroundColor: colors.line },
  or: { color: colors.muted, fontSize: 12 },
  codeRow: { flexDirection: 'row', gap: 10 },
  code: {
    flex: 1, minWidth: 0, height: 52, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface,
    fontSize: 22, letterSpacing: 8, textAlign: 'center', color: colors.fg, fontWeight: '600',
  },
  confirm: { height: 52, paddingHorizontal: 22, borderRadius: 14, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  primary: { height: 52, borderRadius: 14, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  error: { color: colors.danger, fontSize: 13 },
  ok: { color: colors.accentDark, fontSize: 13 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  secondary: {
    flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 16, borderRadius: 12,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line,
  },
  secondaryText: { fontSize: 14, fontWeight: '600', color: colors.fg },
  textButton: { height: 44, justifyContent: 'center', paddingHorizontal: 4 },
  link: { color: colors.accent, fontWeight: '600', fontSize: 14 },
  note: { fontSize: 12, lineHeight: 18, color: colors.muted, textAlign: 'center' },
});
