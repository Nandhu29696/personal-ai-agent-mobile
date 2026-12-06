import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { money, tokens } from '@/components/admin/agents';
import { Box, DataRow, EmptyState } from '@/components/admin/shared';
import { PageTop, Pager, usePaged } from '@/components/pager';
import { StatTile } from '@/components/stat-tile';
import { text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import { useAssistantUsage, type AssistantUsage } from '@/core/queries';
import { useResponsive } from '@/core/responsive';
import { colors, radius } from '@/core/theme';

const WINDOWS = [{ days: 1, label: '24 h' }, { days: 7, label: '7 days' }, { days: 30, label: '30 days' }];
const IN = '#2a5a80';
const OUT = '#d9a441';
const secs = (ms: number | null) => (ms == null ? '–' : `${(ms / 1000).toFixed(1)} s`);

function TokensPerDay({ days }: { days: AssistantUsage['by_day'] }) {
  const top = Math.max(1, ...days.map((d) => d.prompt_tokens + d.completion_tokens));
  return (
    <View style={{ gap: 6 }}>
      <View style={styles.bars}>
        {days.map((d) => {
          const total = d.prompt_tokens + d.completion_tokens;
          return (
            <View key={d.day} style={styles.barSlot}
              accessibilityLabel={`${d.day}: ${d.messages} messages, ${tokens(d.prompt_tokens)} in, ${tokens(d.completion_tokens)} out`}>
              <View style={{ height: `${(d.completion_tokens / top) * 100}%`, backgroundColor: OUT, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
              <View style={{ height: `${(d.prompt_tokens / top) * 100}%`, backgroundColor: IN, minHeight: total ? 2 : 0 }} />
            </View>
          );
        })}
      </View>
      <View style={styles.axis}>
        {days.map((d) => <Text key={d.day} style={styles.axisText}>{new Date(`${d.day}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</Text>)}
      </View>
      <View style={{ flexDirection: 'row', gap: 14 }}>
        <Text style={text.muted}><Text style={{ color: IN }}>■</Text> Tokens in (prompt)</Text>
        <Text style={text.muted}><Text style={{ color: OUT }}>■</Text> Tokens out (reply)</Text>
      </View>
    </View>
  );
}

/**
 * Admin: what the chat assistant costs. The model it uses, messages and tokens per day, per
 * user and per model call. Counts only: what people said is never shown here.
 */
export function AssistantSection() {
  const { wide } = useResponsive();
  const [days, setDays] = useState(7);
  const usage = useAssistantUsage(days);
  const people = usePaged(usage.data?.top_users, undefined, days);
  const recent = usePaged(usage.data?.recent, undefined, days);
  const u = usage.data;

  if (usage.isError) return <Text style={styles.error}>{errorMessage(usage.error)}</Text>;
  if (!u) return <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />;

  return (
    <View style={styles.stack}>
      <View style={styles.headRow}>
        <Text style={[text.muted, { flex: 1, minWidth: 220 }]}>
          The chat assistant’s messages and the AI tokens they used. Counts only: what people said is never shown here.
        </Text>
        <View style={styles.chips} accessibilityRole="radiogroup">
          {WINDOWS.map((w) => (
            <Pressable key={w.days} accessibilityRole="radio" accessibilityState={{ checked: days === w.days }}
              onPress={() => setDays(w.days)} style={[styles.chip, days === w.days && styles.chipOn]}>
              <Text style={[styles.chipText, days === w.days && { color: '#fff' }]}>{w.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.tiles}>
        <StatTile label="AI model" value={u.model ?? 'Not set up'} icon="hardware-chip-outline"
          detail={u.model ? `avg ${secs(u.avg_call_ms)} per call` : 'Set LLM_BASE_URL'} tone={u.model ? 'accent' : 'warn'} />
        <StatTile label="Messages sent" value={u.messages.toLocaleString()} icon="chatbubbles-outline"
          detail={`${u.active_users} people · ${u.conversations} chats`} />
        <StatTile label="Tokens used" value={tokens(u.prompt_tokens + u.completion_tokens)} icon="analytics-outline"
          detail={`${tokens(u.prompt_tokens)} in · ${tokens(u.completion_tokens)} out`} />
        <StatTile label="Per message" value={tokens(u.tokens_per_message)} icon="speedometer-outline"
          detail={`${u.model_calls} AI calls${u.errors ? ` · ${u.errors} failed` : ''}`} tone={u.errors ? 'warn' : 'default'} />
        <StatTile label="Est. cost" value={money(u.cost_usd)} icon="cash-outline"
          detail={u.cost_usd == null ? 'Set a price in Agents and usage' : 'At the set prices'} tone={u.cost_usd == null ? 'warn' : 'default'} />
      </View>

      <Box title="Tokens per day">
        {u.messages ? <TokensPerDay days={u.by_day} /> : <EmptyState message="No chat messages in this period." />}
      </Box>

      <Box title="Who uses it most" right={<Text style={text.muted}>By tokens</Text>}>
        <PageTop paged={people} />
        {people.total ? people.shown.map((p, i, all) => (
          <DataRow key={p.user_id} last={i === all.length - 1 && people.pages === 1}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={text.strong} numberOfLines={1}>{p.name || p.email}</Text>
              {!!p.name && <Text style={text.muted} numberOfLines={1}>{p.email}</Text>}
            </View>
            <Text style={[text.body, styles.num]}>{p.messages} msg</Text>
            <Text style={[text.body, styles.num, { minWidth: 110 }]}>{tokens(p.prompt_tokens + p.completion_tokens)} tokens</Text>
          </DataRow>
        )) : <EmptyState message="Nobody has used the assistant in this period." />}
        <Pager paged={people} noun="people" />
      </Box>

      <Box title="Recent AI calls" right={<Text style={text.muted}>Last 30</Text>}>
        <PageTop paged={recent} />
        {wide && !!u.recent.length && (
          <View style={styles.tableHead}>
            <Text style={[styles.th, { flex: 1.1 }]}>When</Text>
            <Text style={[styles.th, { flex: 1.3 }]}>Person</Text>
            <Text style={[styles.th, { flex: 1.6 }]}>Step</Text>
            <Text style={[styles.th, styles.num, { flex: 0.7 }]}>In</Text>
            <Text style={[styles.th, styles.num, { flex: 0.7 }]}>Out</Text>
            <Text style={[styles.th, styles.num, { flex: 0.7 }]}>Time</Text>
          </View>
        )}
        {recent.total ? recent.shown.map((c, i, all) => {
          const last = i === all.length - 1 && recent.pages === 1;
          const step = c.step === 'lookup' ? `Looked up: ${c.tools.join(', ')}` : 'Reply';
          const when = new Date(c.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
          return wide ? (
            <DataRow key={`${c.at}-${i}`} last={last}>
              <Text style={[text.body, { flex: 1.1 }]}>{when}</Text>
              <Text style={[text.body, { flex: 1.3 }]} numberOfLines={1}>{c.user}</Text>
              <Text style={[text.body, { flex: 1.6 }]} numberOfLines={1}>{step}</Text>
              <Text style={[text.body, styles.num, { flex: 0.7 }]}>{tokens(c.prompt_tokens)}</Text>
              <Text style={[text.body, styles.num, { flex: 0.7 }]}>{tokens(c.completion_tokens)}</Text>
              <Text style={[text.body, styles.num, { flex: 0.7 }]}>{secs(c.latency_ms)}</Text>
            </DataRow>
          ) : (
            <DataRow key={`${c.at}-${i}`} last={last}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={text.strong} numberOfLines={1}>{step}</Text>
                <Text style={text.muted}>{when} · {c.user}</Text>
              </View>
              <Text style={[text.muted, styles.num]}>{tokens(c.prompt_tokens)} in · {tokens(c.completion_tokens)} out · {secs(c.latency_ms)}</Text>
            </DataRow>
          );
        }) : <EmptyState message="No AI calls yet." />}
        <Pager paged={recent} noun="calls" />
      </Box>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 18 },
  headRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' },
  chips: { flexDirection: 'row', gap: 6 },
  chip: { minHeight: 36, paddingHorizontal: 14, borderRadius: radius.pill, justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  chipOn: { backgroundColor: colors.fg, borderColor: colors.fg },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.fg },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  bars: { height: 96, flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  barSlot: { flex: 1, justifyContent: 'flex-end' },
  axis: { flexDirection: 'row', gap: 4 },
  axisText: { flex: 1, fontSize: 10, color: colors.muted, textAlign: 'center' },
  tableHead: { flexDirection: 'row', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.line, gap: 8 },
  th: { fontSize: 11, fontWeight: '600', color: colors.muted, textTransform: 'uppercase' },
  num: { textAlign: 'right' },
  error: { color: colors.danger, padding: 16 },
});
