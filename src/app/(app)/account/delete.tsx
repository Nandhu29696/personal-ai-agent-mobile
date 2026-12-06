import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { PasswordField, TextField } from '@/components/fields';
import { Button, Card, Screen, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import { useAuth } from '@/core/auth-store';
import { useAccount, useDeleteAccount } from '@/core/queries';
import { colors } from '@/core/theme';

const WHAT_GOES = [
  'Your tasks, reminders and approvals',
  'Alerts, alert settings and your WhatsApp number',
  'Saved places, trips and news preferences',
  'Email summaries Personal AI Agent stored (your Gmail itself is untouched)',
  'Google Calendar and Gmail access, which is revoked at Google',
];

export default function DeleteAccount() {
  const account = useAccount();
  const remove = useDeleteAccount();
  const forgetLocal = useAuth((s) => s.forgetLocal);
  const signOut = useAuth((s) => s.signOut);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const needsPassword = account.data?.has_password ?? false;
  const matches = !!account.data && email.trim().toLowerCase() === account.data.email.toLowerCase();
  const canDelete = matches && (!needsPassword || password.length > 0) && !remove.isPending;

  const submit = () => {
    if (!canDelete) return;
    remove.mutate(
      { confirm_email: email.trim(), ...(needsPassword ? { password } : {}) },
      { onSuccess: () => forgetLocal() },
    );
  };

  return (
    <Screen width="form" title="Delete account" back>
      <Card style={{ padding: 14, gap: 8 }}>
        <Text style={text.strong}>This permanently deletes your Personal AI Agent account</Text>
        <Text style={text.body}>Everything below is removed straight away and can’t be recovered:</Text>
        {WHAT_GOES.map((w) => <Text key={w} style={text.body}>• {w}</Text>)}
        <Text style={text.muted}>Want a copy first? Go back and choose “Email me a copy of my data”.</Text>
      </Card>

      <Card style={{ padding: 14, gap: 10 }}>
        <Text style={text.body}>
          Type <Text style={text.strong}>{account.data?.email ?? 'your email'}</Text> to confirm.
        </Text>
        <TextField label="Your account email" value={email} onChangeText={setEmail} autoCapitalize="none"
          autoCorrect={false} keyboardType="email-address" />
        {needsPassword && <PasswordField label="Password" value={password} onChangeText={setPassword} onSubmitEditing={submit} />}
        {remove.isError && <Text style={styles.error} accessibilityRole="alert">{errorMessage(remove.error)}</Text>}
        {/* No password to ask for: the server wants a fresh sign-in instead. */}
        {remove.isError && !needsPassword && /sign in again/i.test(errorMessage(remove.error)) && (
          <View style={{ flexDirection: 'row' }}>
            <Button label="Sign in again" variant="secondary" icon="log-in-outline" onPress={() => void signOut()} />
          </View>
        )}
      </Card>

      <View style={{ flexDirection: 'row' }}>
        <Button label={remove.isPending ? 'Deleting…' : 'Delete my account'} color={colors.danger}
          disabled={!canDelete} onPress={submit} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  error: { color: colors.danger, fontSize: 12 },
});
