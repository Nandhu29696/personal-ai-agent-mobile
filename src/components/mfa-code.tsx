import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { CodeInput } from '@/components/code-input';

import { useAuth } from '@/core/auth-store';
import { colors } from '@/core/theme';

/** The password was right: now the 6-digit code from the authenticator app. */
export function MfaCode() {
  const { busy, error, submitMfaCode, cancelGate, clearError } = useAuth();
  const [code, setCode] = useState('');
  const digits = code.replace(/\D/g, '');
  const submit = (d = digits) => {
    if (d.length === 6 && !busy) void submitMfaCode(d);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.badge}><Ionicons name="shield-checkmark-outline" size={30} color={colors.accent} /></View>
      <Text style={styles.h1}>Two-step sign-in</Text>
      <Text style={styles.lede}>
        Open your authenticator app (Google Authenticator, Microsoft Authenticator, Authy…) and enter the 6-digit code
        it shows for Personal AI Agent.
      </Text>
      <CodeInput value={code} onChange={(v) => { setCode(v); if (error) clearError(); }} onSubmit={submit}
        label="6-digit code from your authenticator app" autoFocus invalid={!!error} />
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: digits.length !== 6 || busy }}
        disabled={digits.length !== 6 || busy} onPress={() => submit()}
        style={({ pressed }) => [styles.confirm, digits.length !== 6 && styles.confirmOff, pressed && { opacity: 0.8 }]}>
        {busy ? <ActivityIndicator color="#fff" /> : (
          <Text style={[styles.primaryText, digits.length !== 6 && styles.primaryTextOff]}>
            {digits.length === 6 ? 'Sign in' : `Enter the ${6 - digits.length} remaining digit${6 - digits.length === 1 ? '' : 's'}`}
          </Text>
        )}
      </Pressable>
      {error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
      <Text style={styles.note}>
        Lost your phone? Ask an administrator to reset two-step sign-in for your account.
      </Text>
      <Pressable accessibilityRole="button" onPress={cancelGate} style={styles.textButton}>
        <Text style={styles.link}>Back to sign in</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  badge: { width: 64, height: 64, borderRadius: 20, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  h1: { fontSize: 26, fontWeight: '700', color: colors.fg, letterSpacing: -0.5, marginTop: 4 },
  lede: { fontSize: 14, lineHeight: 21, color: colors.body, marginTop: -6 },
  confirm: { height: 52, borderRadius: 14, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  confirmOff: { backgroundColor: colors.chip, borderWidth: 1, borderColor: colors.line },
  primaryText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  primaryTextOff: { color: colors.muted, fontWeight: '600' },
  error: { color: colors.danger, fontSize: 13 },
  note: { fontSize: 12, lineHeight: 18, color: colors.muted },
  textButton: { height: 44, justifyContent: 'center' },
  link: { color: colors.accent, fontWeight: '600', fontSize: 14 },
});
