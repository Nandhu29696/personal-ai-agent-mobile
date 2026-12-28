import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Button, Card, Pill, Screen, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import { useConnectors, type Connector } from '@/core/queries';
import { AGENTS, colors, type AgentKey } from '@/core/theme';

const STATUS: Record<Connector['status'], { label: string; color: string; bg: string }> = {
  active: { label: 'Connected', color: colors.accentDark, bg: colors.accentSoft },
  paused: { label: 'Paused', color: colors.warn, bg: colors.warnSoft },
  needs_reauth: { label: 'Sign in again', color: colors.warn, bg: colors.warnSoft },
  not_connected: { label: 'Not connected', color: colors.muted, bg: colors.line },
  not_configured: { label: 'Not set up on this server', color: colors.muted, bg: colors.line },
};

const CATEGORY: Record<Connector['category'], string> = { mail: 'Email', calendar: 'Calendar', messaging: 'Messaging' };

function ConnectorCard({ c }: { c: Connector }) {
  const status = STATUS[c.status];
  const agent = AGENTS[(c.agent in AGENTS ? c.agent : 'notification') as AgentKey];
  // WhatsApp is set up with the alert channels; the others on the Connections page.
  const where = c.key === 'whatsapp' ? '/alerts' : '/settings?section=connections';
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <View style={[styles.icon, { backgroundColor: agent.soft }]}>
          <Ionicons name={agent.icon} size={16} color={agent.color} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{c.name}</Text>
          <Text style={text.muted}>{CATEGORY[c.category]} · {agent.title}{c.account ? ` · ${c.account}` : ''}</Text>
        </View>
        <Pill label={status.label} color={status.color} bg={status.bg} />
      </View>
      {c.can.map((line) => <Text key={line} style={text.body}>• {line}</Text>)}
      {c.status !== 'not_configured' && (
        <View style={{ alignSelf: 'flex-start' }}>
          <Button label={c.status === 'active' ? 'Manage' : c.status === 'not_connected' ? 'Connect' : 'Fix'} variant="secondary"
            accessibilityLabel={`${c.status === 'active' ? 'Manage' : 'Connect'} ${c.name}`} onPress={() => router.push(where)} />
        </View>
      )}
    </Card>
  );
}

export default function ConnectedApps() {
  const connectors = useConnectors();
  return (
    <Screen width="form" back title="Connected apps" subtitle="What each app may do. Anything that changes something waits for your OK.">
      {connectors.isLoading ? <ActivityIndicator color={colors.accent} />
        : connectors.isError ? <Text style={{ color: colors.danger }}>{errorMessage(connectors.error)}</Text>
        : (connectors.data ?? []).map((c) => <ConnectorCard key={c.key} c={c} />)}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: 6 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 15, fontWeight: '600', color: colors.fg },
});
