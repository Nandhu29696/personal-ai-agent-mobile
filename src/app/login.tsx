import { Ionicons } from '@expo/vector-icons';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Backdrop } from '@/components/backdrop';
import { CheckEmail } from '@/components/check-email';
import { GoogleWebButton } from '@/components/google-web-button';
import { MfaCode } from '@/components/mfa-code';
import { VerifySignup } from '@/components/verify-signup';
import { useAuth } from '@/core/auth-store';
import { isGoogleSignInAvailable } from '@/core/google';
import { useResponsive } from '@/core/responsive';
import { AGENT_ORDER, AGENTS, colors } from '@/core/theme';

type Mode = 'signin' | 'register';

export default function Login() {
  const { wide } = useResponsive();
  const { status, user, busy, error, pending, gate, signInWithGoogle, signInWithPassword, register, devLogin, clearError } = useAuth();
  const params = useLocalSearchParams<{ mode?: string }>();
  const [mode, setMode] = useState<Mode>(params.mode === 'register' ? 'register' : 'signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const googleReady = isGoogleSignInAvailable();

  // Signed in: a person who must set up two-step sign-in goes there first.
  if (status === 'signedIn') {
    return <Redirect href={user?.mfa_required && !user.mfa_enabled ? '/account/two-step?forced=1' : '/today'} />;
  }

  const switchMode = (next: Mode) => {
    setMode(next);
    clearError();
  };
  const canSubmit = email.includes('@') && password.length > 0 && (mode === 'signin' || name.trim().length > 0);
  const submit = () => {
    if (!canSubmit || busy) return;
    if (mode === 'signin') signInWithPassword(email, password);
    else register(name, email, password);
  };

  return (
    <SafeAreaView style={styles.root}>
      <Backdrop />
      <View style={{ flex: 1, flexDirection: 'row' }}>
      {wide && (
        <View style={styles.side}>
          <Text style={styles.sideTitle}>Your day, handled by seven assistants.</Text>
          {AGENT_ORDER.map((key) => (
            <View key={key} style={styles.sideRow}>
              <View style={[styles.agentDot, { backgroundColor: AGENTS[key].soft }]}>
                <Ionicons name={AGENTS[key].icon} size={14} color={AGENTS[key].color} />
              </View>
              <Text style={styles.sideText}>{AGENTS[key].title}</Text>
            </View>
          ))}
          <Text style={styles.sideNote}>Nothing is sent, booked or paid without your OK.</Text>
        </View>
      )}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={[styles.content, wide && styles.contentWide]} keyboardShouldPersistTaps="handled">
          <View style={styles.brand}>
            <View style={styles.logo}><Text style={styles.logoLetter}>P</Text></View>
            <View style={styles.icons}>
              {AGENT_ORDER.map((key) => (
                <View key={key} style={[styles.agentDot, { backgroundColor: AGENTS[key].soft }]}>
                  <Ionicons name={AGENTS[key].icon} size={14} color={AGENTS[key].color} />
                </View>
              ))}
            </View>
          </View>
          {gate?.kind === 'verify' ? <VerifySignup gate={gate} /> : gate?.kind === 'mfa' ? <MfaCode /> : pending ? <CheckEmail pending={pending} /> : (
            <>
            <Text style={styles.h1}>{mode === 'signin' ? 'Welcome back' : 'Create your account'}</Text>
            <Text style={styles.lede}>Seven assistants for your tasks, alerts, weather, email, news, trips and health.</Text>

            <View style={styles.tabs} accessibilityRole="tablist">
              {(['signin', 'register'] as Mode[]).map((m) => (
                <Pressable key={m} accessibilityRole="tab" accessibilityState={{ selected: mode === m }}
                  onPress={() => switchMode(m)} style={[styles.tab, mode === m && styles.tabActive]}>
                  <Text style={[styles.tabText, mode === m && { color: colors.fg }]}>{m === 'signin' ? 'Sign in' : 'Create account'}</Text>
                </Pressable>
              ))}
            </View>

            <View style={{ gap: 10 }}>
              {mode === 'register' && (
                <TextInput value={name} onChangeText={setName} placeholder="Your name" autoComplete="name"
                  textContentType="name" style={styles.input} placeholderTextColor={colors.muted} accessibilityLabel="Your name" />
              )}
              <TextInput value={email} onChangeText={setEmail} placeholder="Email" autoCapitalize="none" autoCorrect={false}
                keyboardType="email-address" autoComplete="email" textContentType="emailAddress"
                style={styles.input} placeholderTextColor={colors.muted} accessibilityLabel="Email" />
              <View>
                <TextInput value={password} onChangeText={setPassword} placeholder="Password" secureTextEntry={!showPassword}
                  autoCapitalize="none" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  textContentType={mode === 'signin' ? 'password' : 'newPassword'} onSubmitEditing={submit}
                  returnKeyType="go" style={[styles.input, { paddingRight: 52 }]} placeholderTextColor={colors.muted} accessibilityLabel="Password" />
                <Pressable accessibilityRole="button" accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  onPress={() => setShowPassword((v) => !v)} style={styles.eye}>
                  <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.muted} />
                </Pressable>
              </View>
              {mode === 'register' && (
                <Text style={styles.hint}>At least 10 characters, mixing letters with numbers or symbols.</Text>
              )}
              {error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
              <Pressable accessibilityRole="button" disabled={!canSubmit || busy} onPress={submit}
                style={({ pressed }) => [styles.primary, (!canSubmit && !busy) && styles.primaryOff, pressed && { opacity: 0.8 }]}>
                {busy ? <ActivityIndicator color="#fff" /> : (
                  <Text style={[styles.primaryText, !canSubmit && { color: '#6b7280' }]}>{mode === 'signin' ? 'Sign in' : 'Create account'}</Text>
                )}
              </Pressable>
            </View>

            <View style={styles.orRow}>
              <View style={styles.line} /><Text style={styles.or}>or</Text><View style={styles.line} />
            </View>

            {Platform.OS === 'web' ? (
              <GoogleWebButton onToken={(t) => void signInWithGoogle(t)} disabled={busy} />
            ) : (
              <>
                <Pressable accessibilityRole="button" disabled={busy || !googleReady} onPress={() => void signInWithGoogle()}
                  style={({ pressed }) => [styles.google, (pressed || busy || !googleReady) && { opacity: 0.6 }]}>
                  <View style={styles.g}><Text style={styles.gText}>G</Text></View>
                  <Text style={styles.googleText}>Continue with Google</Text>
                </Pressable>
                {!googleReady && (
                  <Text style={styles.note}>Google sign-in needs EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID in mobile/.env.</Text>
                )}
              </>
            )}
            {__DEV__ && (
              <Pressable accessibilityRole="button" disabled={busy} onPress={devLogin} style={styles.dev}>
                <Text style={styles.devText}>Dev sign-in (local only)</Text>
              </Pressable>
            )}

            <Text style={styles.note}>
              With Google we only ask for your name and email. Gmail and WhatsApp are separate choices you make later.
            </Text>
            <Text style={styles.note}>
              <Text style={styles.link} onPress={() => router.push('/privacy')}>Privacy</Text>
              {'  ·  '}
              <Text style={styles.link} onPress={() => router.push('/terms')}>Terms</Text>
            </Text>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.pageBase },
  content: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 24, gap: 14 },
  contentWide: { width: '100%', maxWidth: 460, alignSelf: 'center', paddingTop: 64 },
  side: { flex: 1, maxWidth: 520, justifyContent: 'center', paddingHorizontal: 56, gap: 16, backgroundColor: colors.lineSoft },
  sideTitle: { fontSize: 32, fontWeight: '700', color: colors.fg, letterSpacing: -0.8, lineHeight: 38, marginBottom: 8 },
  sideRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sideText: { fontSize: 15, color: colors.body },
  sideNote: { fontSize: 13, color: colors.muted, marginTop: 16 },
  brand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  logo: { width: 52, height: 52, borderRadius: 15, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  logoLetter: { fontSize: 26, fontWeight: '800', color: '#fff' },
  icons: { flexDirection: 'row', gap: 6 },
  agentDot: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  h1: { fontSize: 26, fontWeight: '700', color: colors.fg, letterSpacing: -0.5, marginTop: 6 },
  lede: { fontSize: 14, lineHeight: 21, color: colors.body, marginTop: -6 },
  tabs: { flexDirection: 'row', padding: 4, borderRadius: 12, backgroundColor: colors.lineSoft, gap: 4 },
  tab: { flex: 1, minHeight: 40, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  tabActive: { backgroundColor: colors.surface },
  tabText: { fontSize: 13, fontWeight: '600', color: colors.muted },
  input: { minHeight: 50, borderRadius: 12, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14, fontSize: 15, color: colors.fg, backgroundColor: colors.surface },
  eye: { position: 'absolute', right: 4, top: 3, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  hint: { fontSize: 11.5, color: colors.muted, marginTop: -4 },
  error: { color: colors.danger, fontSize: 13 },
  primary: { height: 52, borderRadius: 14, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  primaryOff: { backgroundColor: '#c4c9d1' },
  primaryText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  line: { flex: 1, height: 1, backgroundColor: colors.line },
  or: { color: colors.muted, fontSize: 12 },
  google: { height: 52, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: '#c9d3d0', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  g: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: colors.fg, alignItems: 'center', justifyContent: 'center' },
  gText: { fontSize: 12, fontWeight: '700', color: colors.fg },
  googleText: { fontSize: 15, fontWeight: '600', color: colors.fg },
  dev: { height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentSoft },
  devText: { fontSize: 14, fontWeight: '600', color: colors.accentDark },
  note: { fontSize: 12, lineHeight: 18, color: colors.muted, textAlign: 'center' },
  link: { color: colors.accent, fontWeight: '600' },
});
