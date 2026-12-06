import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { TextField } from '@/components/fields';
import { SpamHint } from '@/components/spam-hint';
import { Button, Card, Screen, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import { useAuth } from '@/core/auth-store';
import { retryAfter, useSendEmailCode, useVerifyEmail } from '@/core/queries';
import { colors } from '@/core/theme';

/** Confirm the account's email with the 6-digit code we mailed. Only email alerts and emailed
 * exports wait for this; everything else works before it, so "Later" is always fine. */
export default function VerifyEmail() {
  const params = useLocalSearchParams<{ fresh?: string }>();
  const user = useAuth((s) => s.user);
  const send = useSendEmailCode();
  const verify = useVerifyEmail();
  const [code, setCode] = useState('');
  // Straight after sign-up a code is already on its way, so resending waits a minute.
  const [wait, setWait] = useState(params.fresh ? 60 : 0);
  const [sent, setSent] = useState(!!params.fresh);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const leave = () => (router.canGoBack() ? router.back() : router.replace('/today'));

  const sendCode = () =>
    send.mutate(undefined, {
      onSuccess: (data) => {
        setSent(true);
        setWait(data.retry_after || 60);
      },
      onError: (error) => setWait(retryAfter(error)),
    });

  const digits = code.replace(/\D/g, '');
  const submit = () => {
    if (digits.length === 6 && !verify.isPending) verify.mutate(digits);
  };

  if (user?.email_verified) {
    return (
      <Screen title="Email confirmed" back width="form">
        <Card style={styles.card}>
          <View style={styles.done}>
            <Ionicons name="checkmark-circle" size={28} color={colors.accent} />
            <Text style={text.strong}>{user.email} is confirmed.</Text>
          </View>
          <Text style={text.body}>Email alerts and emailed exports can go there now.</Text>
          <View style={{ flexDirection: 'row' }}>
            <Button label="Continue" onPress={() => router.replace('/today')} />
          </View>
        </Card>
      </Screen>
    );
  }

  // A 429 is shown as the countdown, not as an error.
  const sendError = send.isError && retryAfter(send.error) === 0 ? errorMessage(send.error) : null;

  return (
    <Screen title="Confirm your email" back width="form">
      <Card style={styles.card}>
        <Text style={text.body}>
          {sent
            ? <>We sent a 6-digit code to <Text style={text.strong}>{user?.email}</Text>. Enter it here. It works for 15 minutes.</>
            : <>We’ll send a 6-digit code to <Text style={text.strong}>{user?.email}</Text> to make sure it’s yours.</>}
        </Text>
        <Text style={text.muted}>Until then, we won’t send alerts or exports to this address. Everything else works as normal.</Text>

        <TextField label="6-digit code" value={code} onChangeText={(v) => { setCode(v); if (verify.isError) verify.reset(); }}
          keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={7}
          onSubmitEditing={submit} style={styles.code} />
        {verify.isError && <Text style={styles.error} accessibilityRole="alert">{errorMessage(verify.error)}</Text>}
        {sendError && <Text style={styles.error} accessibilityRole="alert">{sendError}</Text>}
        {send.isSuccess && !send.isPending && wait > 0 && <Text style={styles.ok} accessibilityRole="alert">New code sent. Check your inbox and spam folder.</Text>}

        {sent && <SpamHint subject="… is your Personal AI Agent code" />}

        <View style={styles.actions}>
          <Button label={verify.isPending ? 'Checking…' : 'Confirm'} disabled={digits.length !== 6 || verify.isPending} onPress={submit} />
          <Button variant="secondary"
            label={send.isPending ? 'Sending…' : wait > 0 ? `Send again in ${wait}s` : sent ? 'Send a new code' : 'Send code'}
            disabled={send.isPending || wait > 0} onPress={sendCode} />
          <Button variant="secondary" label="Later" onPress={leave} />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, gap: 12 },
  code: { fontSize: 22, letterSpacing: 6, textAlign: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  error: { color: colors.danger, fontSize: 13 },
  ok: { color: colors.accentDark, fontSize: 13 },
  done: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
