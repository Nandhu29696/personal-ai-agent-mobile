import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { CodeInput } from '@/components/code-input';
import { SpamHint } from '@/components/spam-hint';
import { useAuth, type Gate } from '@/core/auth-store';
import { colors } from '@/core/theme';

type Verify = Extract<Gate, { kind: 'verify' }>;

/** A new account: type the 6-digit code we emailed. Only then can the account sign in. */
export function VerifySignup({ gate }: { gate: Verify }) {
  const { busy, error, verifyEmailCode, resendVerifyEmail, cancelGate, clearError } = useAuth();
  const [code, setCode] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  const digits = code.replace(/\D/g, '');
  const submit = (d = digits) => {
    if (d.length === 6 && !busy) void verifyEmailCode(d);
  };
  const resend = async () => {
    setResending(true);
    setResent(false);
    const wait = await resendVerifyEmail();
    setResending(false);
    if (wait && !useAuth.getState().error) {
      setResent(true);
      setCode('');
    }
  };
  const resendIn = Math.ceil((gate.resendAt - now) / 1000);

  return (
    <View style={styles.wrap}>
      <View style={styles.badge}>
        <Ionicons name="mail-unread-outline" size={30} color={colors.accent} />
        <View style={styles.badgeDot}><Ionicons name="shield-checkmark" size={14} color="#fff" /></View>
      </View>
      <Text style={styles.h1}>Confirm your email</Text>
      <Text style={styles.lede}>
        {gate.mailSent
          ? <>We sent a 6-digit code to <Text style={styles.strong}>{gate.email}</Text>. Enter it to finish creating your account. It works for 15 minutes.</>
          : <>We couldn’t send the email just now. Use “Send a new code” below to try again for <Text style={styles.strong}>{gate.email}</Text>.</>}
      </Text>

      <CodeInput value={code} onChange={(v) => { setCode(v); if (error) clearError(); }} onSubmit={submit}
        label="6-digit code from the email" autoFocus invalid={!!error} />
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: digits.length !== 6 || busy }}
        disabled={digits.length !== 6 || busy} onPress={() => submit()}
        style={({ pressed }) => [styles.confirm, digits.length !== 6 && styles.confirmOff, pressed && { opacity: 0.8 }]}>
        {busy ? <ActivityIndicator color="#fff" /> : (
          <Text style={[styles.primaryText, digits.length !== 6 && styles.primaryTextOff]}>
            {digits.length === 6 ? 'Confirm' : `Enter the ${6 - digits.length} remaining digit${6 - digits.length === 1 ? '' : 's'}`}
          </Text>
        )}
      </Pressable>
      {error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
      {resent && !error && <Text style={styles.ok} accessibilityRole="alert">New code sent. The earlier one no longer works.</Text>}

      <SpamHint subject="is your Personal AI Agent code" />

      <View style={styles.actions}>
        <Pressable accessibilityRole="button" disabled={resending || resendIn > 0} onPress={() => void resend()}
          style={({ pressed }) => [styles.secondary, (resending || resendIn > 0 || pressed) && { opacity: 0.55 }]}>
          <Ionicons name="refresh" size={16} color={colors.fg} />
          <Text style={styles.secondaryText}>
            {resending ? 'Sending…' : resendIn > 0 ? `Send again in ${resendIn}s` : 'Send a new code'}
          </Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={cancelGate} style={styles.textButton}>
          <Text style={styles.link}>Use a different email</Text>
        </Pressable>
      </View>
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
  confirm: { height: 52, borderRadius: 14, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  confirmOff: { backgroundColor: colors.chip, borderWidth: 1, borderColor: colors.line },
  primaryText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  primaryTextOff: { color: colors.muted, fontWeight: '600' },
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
});
