import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { CodeInput } from '@/components/code-input';

import { Button, Card, Screen, text } from '@/components/ui';
import { api, errorMessage } from '@/core/api';
import { useAuth, type User } from '@/core/auth-store';
import { colors, radius } from '@/core/theme';

type Setup = { secret: string; otpauth_uri: string };

/** Two-step sign-in with an authenticator app: set it up, or turn it off (when allowed). */
export default function TwoStep() {
  const user = useAuth((s) => s.user);
  const setUser = useAuth((s) => s.setUser);
  const signOut = useAuth((s) => s.signOut);
  const { forced } = useLocalSearchParams<{ forced?: string }>();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const enabled = !!user?.mfa_enabled;
  const required = !!user?.mfa_required;
  const digits = code.replace(/\D/g, '');

  const call = async (path: string, body?: object): Promise<unknown> => {
    setBusy(true);
    setError(null);
    try {
      return (await api.post(path, body)).data;
    } catch (e) {
      setError(errorMessage(e));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const start = async () => {
    const data = (await call('/api/v1/auth/mfa/setup')) as Setup | null;
    if (data) setSetup(data);
  };
  const enable = async (d?: string) => {
    const data = (await call('/api/v1/auth/mfa/enable', { code: d ?? digits })) as User | null;
    if (!data) return;
    setUser(data);
    setSetup(null);
    setCode('');
    if (forced) router.replace('/today');
  };
  const disable = async (d?: string) => {
    const data = (await call('/api/v1/auth/mfa/disable', { code: d ?? digits })) as User | null;
    if (!data) return;
    setUser(data);
    setCode('');
  };

  const codeBox = (action: (d?: string) => void, label: string) => (
    <>
      <CodeInput value={code} onChange={(v) => { setCode(v); setError(null); }} onSubmit={action}
        label="6-digit code from your authenticator app" invalid={!!error} />
      <View style={{ flexDirection: 'row' }}>
        <Button label={busy ? 'Checking…' : digits.length === 6 ? label : `${label} (${6 - digits.length} digits to go)`}
          disabled={digits.length !== 6 || busy} onPress={() => action()} />
      </View>
    </>
  );

  return (
    <Screen width="form" title="Two-step sign-in" back={!forced}>
      {forced && !enabled && (
        <Card style={{ padding: 14, gap: 6 }}>
          <Text style={text.strong}>Your account needs two-step sign-in</Text>
          <Text style={text.body}>An administrator requires an authenticator app for your account. Set it up to continue.</Text>
        </Card>
      )}

      {enabled ? (
        <Card style={{ padding: 14, gap: 10 }}>
          <Text style={text.strong}>Two-step sign-in is on</Text>
          <Text style={text.body}>Signing in asks for the code from your authenticator app, after your password.</Text>
          {required ? (
            <Text style={text.muted}>It’s required for your account, so it can’t be turned off here. If you lose your phone, an administrator can reset it.</Text>
          ) : (
            <>
              <Text style={text.muted}>To turn it off, enter a current code from your app.</Text>
              {codeBox(disable, 'Turn off')}
            </>
          )}
          {error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
        </Card>
      ) : setup ? (
        <Card style={{ padding: 14, gap: 10 }}>
          <Text style={text.strong}>1. Add this account to your authenticator app</Text>
          <Text style={text.body}>
            Open Google Authenticator, Microsoft Authenticator, Authy or 1Password, add an account and scan this code:
          </Text>
          <View style={styles.qr} accessibilityLabel="QR code for your authenticator app" accessibilityRole="image">
            <QRCode value={setup.otpauth_uri} size={176} backgroundColor="#fff" color={colors.fg} />
          </View>
          <Text style={text.body}>Can’t scan it? Choose “Enter a setup key” and type:</Text>
          <Text selectable style={styles.secret} accessibilityLabel="Setup key">{setup.secret.match(/.{1,4}/g)?.join(' ')}</Text>
          {Platform.OS !== 'web' && (
            <View style={{ flexDirection: 'row' }}>
              <Button label="Open in my authenticator app" variant="secondary" icon="open-outline"
                onPress={() => void Linking.openURL(setup.otpauth_uri).catch(() => setError('No authenticator app was found on this phone. Type the key in by hand instead.'))} />
            </View>
          )}
          <Text style={text.strong}>2. Enter the code it shows</Text>
          {codeBox(enable, 'Turn on')}
          {error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
        </Card>
      ) : (
        <Card style={{ padding: 14, gap: 10 }}>
          <Text style={text.strong}>Add a second step</Text>
          <Text style={text.body}>
            After your password you’ll enter a 6-digit code from an authenticator app on your phone. Even if someone learns your
            password, they can’t sign in without your phone.
          </Text>
          <View style={{ flexDirection: 'row' }}>
            <Button label={busy ? 'Starting…' : 'Set up'} icon="shield-checkmark-outline" disabled={busy} onPress={() => void start()} />
          </View>
          {error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
        </Card>
      )}

      {forced && !enabled && (
        <View style={{ flexDirection: 'row' }}>
          <Button label="Sign out" variant="secondary" onPress={() => void signOut()} />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  error: { color: colors.danger, fontSize: 12 },
  secret: {
    fontSize: 18, fontWeight: '700', letterSpacing: 1.5, color: colors.fg, padding: 12, borderRadius: radius.md,
    backgroundColor: colors.lineSoft, textAlign: 'center', fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
  },
  qr: { alignSelf: 'center', padding: 12, borderRadius: radius.md, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.line },
});
