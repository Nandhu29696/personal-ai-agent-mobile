import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Card, Pill, Screen, SectionTitle, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import { openLink } from '@/core/links';
import { useConnectors, type Connector } from '@/core/queries';
import { AGENTS, colors, type AgentKey } from '@/core/theme';

type IconName = keyof typeof Ionicons.glyphMap;

const STATUS: Record<Connector['status'], { label: string; color: string; bg: string }> = {
  active: { label: 'Connected', color: colors.accentDark, bg: colors.accentSoft },
  paused: { label: 'Paused', color: colors.warn, bg: colors.warnSoft },
  needs_reauth: { label: 'Sign in again', color: colors.warn, bg: colors.warnSoft },
  not_connected: { label: 'Not connected', color: colors.muted, bg: colors.line },
  not_configured: { label: 'Not set up on this server', color: colors.muted, bg: colors.line },
  coming_soon: { label: 'Coming soon', color: '#3e5f80', bg: '#e3ebf3' },
};

// In this order on the page.
const CATEGORY: Record<Connector['category'], string> = {
  mail: 'Email', calendar: 'Calendar', messaging: 'Messaging', alerts: 'Alerts', tasks: 'Tasks and notes',
  files: 'Files', media: 'Video and music', food: 'Food and groceries', maps: 'Maps and travel',
};

const iconOf = (name: string): IconName => (name in Ionicons.glyphMap ? (name as IconName) : 'apps-outline');

function ConnectorCard({ c }: { c: Connector }) {
  const status = STATUS[c.status];
  const agent = AGENTS[(c.agent in AGENTS ? c.agent : 'notification') as AgentKey];
  // WhatsApp is set up with the alert channels; the others on the Connections page.
  const where = c.key === 'whatsapp' ? '/alerts' : '/settings?section=connections';
  const verb = c.status === 'not_connected' ? 'Connect' : c.status === 'needs_reauth' ? 'Fix' : 'Manage';
  return (
    <Card style={[styles.card, !c.live && styles.soon]}>
      <View style={styles.head}>
        <View style={[styles.icon, { backgroundColor: c.live ? agent.soft : colors.line }]}>
          <Ionicons name={iconOf(c.icon)} size={18} color={c.live ? agent.color : colors.muted} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{c.name}</Text>
          <Text style={text.muted}>{agent.title}{c.account ? ` · ${c.account}` : ''}{c.cost ? ` · ${c.cost}` : ''}</Text>
        </View>
        <Pill label={status.label} color={status.color} bg={status.bg} />
      </View>
      {c.can.map((line) => <Text key={line} style={text.body}>• {line}</Text>)}
      {(!c.live || c.status === 'not_configured') && c.setup.length > 0 && (
        <View style={styles.setup} accessibilityLabel={`What ${c.name} needs`}>
          <Text style={styles.setupTitle}>{c.live ? 'An admin needs to set up' : 'Setup it will need'}</Text>
          {c.setup.map((line) => <Text key={line} style={styles.setupLine}>– {line}</Text>)}
        </View>
      )}
      <View style={styles.foot}>
        {c.live && c.status !== 'not_configured' && (
          <Button label={verb} variant="secondary" accessibilityLabel={`${verb} ${c.name}`} onPress={() => router.push(where)} />
        )}
        {!!c.docs && (
          <Pressable accessibilityRole="link" accessibilityLabel={`${c.name} developer docs`} onPress={() => openLink(c.docs)} hitSlop={8}>
            <Text style={styles.link}>Developer docs ›</Text>
          </Pressable>
        )}
      </View>
    </Card>
  );
}

export default function ConnectedApps() {
  const connectors = useConnectors();
  const all = connectors.data ?? [];
  const groups = (Object.keys(CATEGORY) as Connector['category'][])
    .map((cat) => ({ cat, items: all.filter((c) => c.category === cat) }))
    .filter((g) => g.items.length > 0);
  const live = all.filter((c) => c.live).length;
  return (
    <Screen width="form" back title="Connected apps" subtitle="What each app may do. Anything that changes something waits for your OK.">
      {connectors.isLoading ? <ActivityIndicator color={colors.accent} />
        : connectors.isError ? <Text style={{ color: colors.danger }}>{errorMessage(connectors.error)}</Text>
        : (
          <>
            <Text style={text.muted}>
              {live} working now, {all.length - live} coming soon. Nothing here spends money: payments aren’t part of Personal AI Agent.
            </Text>
            {groups.map((g) => (
              <View key={g.cat} style={{ gap: 10 }}>
                <SectionTitle>{CATEGORY[g.cat]}</SectionTitle>
                {g.items.map((c) => <ConnectorCard key={c.key} c={c} />)}
              </View>
            ))}
          </>
        )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: 6 },
  soon: { borderStyle: 'dashed' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 15, fontWeight: '600', color: colors.fg },
  setup: { backgroundColor: colors.bg, borderRadius: 8, padding: 8, gap: 2 },
  setupTitle: { fontSize: 11, fontWeight: '600', color: colors.muted, textTransform: 'uppercase' },
  setupLine: { fontSize: 12, color: colors.body },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 16, flexWrap: 'wrap' },
  link: { fontSize: 13, color: colors.accentDark, textDecorationLine: 'underline' },
});
