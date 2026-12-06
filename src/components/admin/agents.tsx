import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { ago, Box, DataRow, EmptyState } from '@/components/admin/shared';
import { PageTop, Pager, usePaged } from '@/components/pager';
import { StatTile } from '@/components/stat-tile';
import { Pill, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import {
  useAdminUsage, useSetModelPrice, type UsageAgent, type UsageDay, type UsageModel, type UsageServiceInfo,
} from '@/core/queries';
import { useResponsive } from '@/core/responsive';
import { AGENTS, colors, radius, type IconName } from '@/core/theme';
import { toast } from '@/core/toast';

const WINDOWS = [{ days: 1, label: '24 h' }, { days: 7, label: '7 days' }, { days: 30, label: '30 days' }];
const EXTRA_LOOK: Record<string, { icon: IconName; color: string; soft: string }> = {
  assistant: { icon: 'sparkles-outline', color: '#5d4291', soft: '#ebe4f5' },
  system: { icon: 'settings-outline', color: colors.body, soft: colors.chip },
};
const IN = '#2a5a80';
const OUT = '#d9a441';

const look = (key: string) =>
  (AGENTS as Record<string, { icon: IconName; color: string; soft: string }>)[key] ?? EXTRA_LOOK[key] ?? EXTRA_LOOK.system;

export function tokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}k`;
  return String(n);
}

const calls = (n: number) => `${n} call${n === 1 ? '' : 's'}`;

export function money(usd: number | null): string {
  if (usd == null) return '–';
  if (usd === 0) return '$0';
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  return `$${usd.toFixed(2)}`;
}

const ms = (v: number | null) => (v == null ? '–' : v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${v} ms`);

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={onPress}
      style={[styles.chip, on && styles.chipOn]}>
      <Text style={[styles.chipText, on && { color: '#fff' }]}>{label}</Text>
    </Pressable>
  );
}

function TokenChart({ days }: { days: UsageDay[] }) {
  const max = Math.max(1, ...days.map((d) => d.prompt_tokens + d.completion_tokens));
  const step = Math.max(1, Math.ceil(days.length / 8));
  return (
    <View style={{ gap: 8 }}>
      <View style={styles.bars} accessibilityLabel={`Tokens per day. ${days.map((d) => `${d.day}: ${d.prompt_tokens + d.completion_tokens}`).join(', ')}`}>
        {days.map((d) => {
          const total = d.prompt_tokens + d.completion_tokens;
          const h = (total / max) * 140;
          return (
            <View key={d.day} style={styles.barSlot}>
              {total > 0 && (
                <View style={{ height: Math.max(4, h), borderRadius: 6, overflow: 'hidden' }}>
                  <View style={{ flex: d.completion_tokens || 0.0001, backgroundColor: OUT }} />
                  <View style={{ flex: d.prompt_tokens || 0.0001, backgroundColor: IN }} />
                </View>
              )}
            </View>
          );
        })}
      </View>
      <View style={styles.axis}>
        {days.map((d, i) => (
          <Text key={d.day} style={[styles.axisText, { opacity: i % step === 0 || i === days.length - 1 ? 1 : 0 }]}>
            {new Date(`${d.day}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
          </Text>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 16 }}>
        <Legend color={IN} label="Tokens in (prompt)" />
        <Legend color={OUT} label="Tokens out (reply)" />
      </View>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
      <Text style={text.muted}>{label}</Text>
    </View>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

function AgentCard({ a, labels }: { a: UsageAgent; labels: Record<string, string> }) {
  const l = look(a.key);
  const llmUsed = a.llm.calls > 0;
  const outside = a.api.filter((s) => s.service !== 'llm');
  return (
    <View style={styles.agent}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <View style={[styles.agentIcon, { backgroundColor: l.soft }]}>
          <Ionicons name={l.icon} size={20} color={l.color} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={text.strong}>{a.title}</Text>
          <Text style={text.muted} numberOfLines={2}>{a.description}</Text>
        </View>
      </View>
      <View style={styles.pills}>
        {a.phase != null && <Pill label={`Phase ${a.phase}`} color={colors.body} bg={colors.chip} />}
        {a.max_autonomy && <Pill label={`Up to ${a.max_autonomy}`} color={colors.body} bg={colors.chip} />}
        {a.services.map((s) => (
          <Pill key={s.key} label={s.label} color={s.configured ? colors.accentDark : colors.muted}
            bg={s.configured ? colors.accentSoft : colors.lineSoft} />
        ))}
      </View>

      <View style={styles.metrics}>
        <Metric label="AI calls" value={String(a.llm.calls)} />
        <Metric label="Tokens in/out" value={`${tokens(a.llm.prompt_tokens)} / ${tokens(a.llm.completion_tokens)}`} />
        <Metric label="Cost" value={llmUsed ? money(a.llm.cost_usd) : '–'} />
        <Metric label="Avg time" value={ms(a.llm.avg_latency_ms)} />
      </View>
      {a.llm.errors > 0 && <Text style={styles.warn}>{a.llm.errors} AI call{a.llm.errors === 1 ? '' : 's'} failed</Text>}
      {a.llm.unpriced_calls > 0 && <Text style={text.muted}>{calls(a.llm.unpriced_calls)} not costed: set the model’s price below.</Text>}

      {outside.length > 0 ? (
      <View style={{ gap: 2 }}>
        <Text style={styles.small}>Outside services</Text>
        {outside.map((s) => (
          <View key={s.service} style={styles.apiRow}>
            <Text style={[text.body, { flex: 1 }]}>{labels[s.service] ?? s.service}</Text>
            <Text style={text.muted}>{calls(s.calls)}{s.errors ? ` · ` : ''}</Text>
            {s.errors > 0 && <Text style={styles.warn}>{s.errors} failed</Text>}
            <Text style={[text.muted, { width: 64, textAlign: 'right' }]}>{ms(s.avg_latency_ms)}</Text>
          </View>
        ))}
      </View>
      ) : null}
      <Text style={text.muted}>
        {outside.length ? '' : 'No outside calls · '}Did: {a.activity.tasks} tasks · {a.activity.approvals} approvals · {a.activity.alerts} alerts
      </Text>
    </View>
  );
}

function ServiceRow({ s, last, wide }: { s: UsageServiceInfo; last: boolean; wide: boolean }) {
  return (
    <DataRow last={last}>
      <View style={{ flex: 2, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <Text style={text.strong}>{s.label}</Text>
          <Pill label={s.configured ? 'Set up' : 'Not set up'} color={s.configured ? colors.accentDark : colors.muted}
            bg={s.configured ? colors.accentSoft : colors.lineSoft} />
        </View>
        <Text style={text.muted}>{s.purpose}{s.endpoint ? ` · ${s.endpoint}` : ''}</Text>
        <Text style={text.muted}>{s.pricing} · used by {s.used_by.join(', ')}</Text>
      </View>
      {wide && (
        <>
          <Text style={[styles.num, { flex: 0.6 }]}>{s.calls.toLocaleString()}</Text>
          <Text style={[styles.num, { flex: 0.6 }, s.errors > 0 && styles.warn]}>{s.errors}</Text>
          <Text style={[styles.num, { flex: 0.6 }]}>{ms(s.avg_latency_ms)}</Text>
          <Text style={[styles.num, { flex: 0.9 }]}>{s.last_call_at ? ago(s.last_call_at) : '–'}</Text>
        </>
      )}
      {!wide && (
        <Text style={[text.muted, { textAlign: 'right' }]}>
          {calls(s.calls)}{s.errors ? `\n${s.errors} failed` : ''}
        </Text>
      )}
    </DataRow>
  );
}

function ModelRow({ m, last }: { m: UsageModel; last: boolean }) {
  const save = useSetModelPrice();
  const [inp, setInp] = useState(m.input_per_million != null ? String(m.input_per_million) : '');
  const [out, setOut] = useState(m.output_per_million != null ? String(m.output_per_million) : '');
  const submit = () => {
    const a = Number(inp);
    const b = Number(out);
    if (inp === '' || out === '' || !(a >= 0) || !(b >= 0)) return toast.error('Enter both prices in US dollars per million tokens');
    save.mutate({ model: m.model, input_per_million: a, output_per_million: b });
  };
  return (
    <DataRow last={last}>
      <View style={{ flex: 1.4, minWidth: 160, gap: 2 }}>
        <Text style={text.strong} numberOfLines={1}>{m.model}</Text>
        <Text style={text.muted}>
          {m.profiles.length ? `${m.profiles.join(' and ')} profile · ` : ''}{calls(m.calls)} · {tokens(m.prompt_tokens)} in / {tokens(m.completion_tokens)} out
        </Text>
      </View>
      <View style={styles.priceBox}>
        <TextInput accessibilityLabel={`Input price for ${m.model}`} value={inp} onChangeText={(v) => setInp(v.replace(/,/g, '.').replace(/[^0-9.]/g, ''))}
          placeholder="in" placeholderTextColor={colors.muted} keyboardType="decimal-pad" style={styles.price} />
        <TextInput accessibilityLabel={`Output price for ${m.model}`} value={out} onChangeText={(v) => setOut(v.replace(/,/g, '.').replace(/[^0-9.]/g, ''))}
          placeholder="out" placeholderTextColor={colors.muted} keyboardType="decimal-pad" style={styles.price} />
        <Pressable accessibilityRole="button" onPress={submit} disabled={save.isPending} style={styles.save}>
          <Text style={styles.saveText}>{save.isPending ? '…' : 'Save'}</Text>
        </Pressable>
      </View>
      <Text style={[styles.num, { width: 80 }]}>{money(m.cost_usd)}</Text>
    </DataRow>
  );
}

export function AgentsSection() {
  const { wide } = useResponsive();
  const [days, setDays] = useState(7);
  const usage = useAdminUsage(days);
  const u = usage.data;
  const services = usePaged(u?.services, undefined, days);
  const models = usePaged(u?.models);

  if (usage.isError) return <Text style={styles.error}>{errorMessage(usage.error)}</Text>;
  if (!u) return <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />;
  const labels = Object.fromEntries(u.services.map((s) => [s.key, s.label]));
  const t = u.totals;
  const unpriced = u.models.some((m) => m.calls > 0 && m.cost_usd == null);

  return (
    <View style={styles.stack}>
      <View style={styles.headRow}>
        <Text style={[text.muted, { flex: 1, minWidth: 220 }]}>
          Every AI model call and outside-service call, by agent. No prompts, replies or personal data are stored.
        </Text>
        <View style={styles.chips} accessibilityRole="radiogroup">
          {WINDOWS.map((w) => <Chip key={w.days} label={w.label} on={days === w.days} onPress={() => setDays(w.days)} />)}
        </View>
      </View>

      <View style={styles.tiles}>
        <StatTile label="AI calls" value={t.calls.toLocaleString()} icon="sparkles-outline"
          detail={t.errors ? `${t.errors} failed` : `avg ${ms(t.avg_latency_ms)}`} tone={t.errors ? 'warn' : 'accent'} />
        <StatTile label="Tokens in" value={tokens(t.prompt_tokens)} icon="arrow-down-outline" detail="Prompt tokens" />
        <StatTile label="Tokens out" value={tokens(t.completion_tokens)} icon="arrow-up-outline" detail="Reply tokens" />
        <StatTile label="Est. AI cost" value={money(t.cost_usd)} icon="cash-outline"
          detail={unpriced ? 'Some models have no price' : 'At the prices below'} tone={unpriced ? 'warn' : 'default'} />
        <StatTile label="Service calls" value={u.api_calls.toLocaleString()} icon="globe-outline"
          detail={u.api_errors ? `${u.api_errors} failed` : 'None failed'} tone={u.api_errors ? 'warn' : 'default'} />
      </View>

      <Box title="AI tokens per day" right={<Text style={text.muted}>{money(u.daily.reduce((a, d) => a + d.cost_usd, 0))} in this period</Text>}>
        {t.calls ? <TokenChart days={u.daily} /> : <EmptyState message="No AI calls in this period." />}
      </Box>

      <Box title="Agents">
        <View style={[styles.agents, wide && styles.agentsWide]}>
          {u.agents.map((a) => <View key={a.key} style={wide ? styles.agentTile : undefined}><AgentCard a={a} labels={labels} /></View>)}
        </View>
      </Box>

      <Box title="Services and API details" right={<Text style={text.muted}>Keys are never shown</Text>}>
        {wide && (
          <View style={styles.tableHead}>
            <Text style={[styles.th, { flex: 2 }]}>Service</Text>
            <Text style={[styles.th, styles.num, { flex: 0.6 }]}>Calls</Text>
            <Text style={[styles.th, styles.num, { flex: 0.6 }]}>Failed</Text>
            <Text style={[styles.th, styles.num, { flex: 0.6 }]}>Avg time</Text>
            <Text style={[styles.th, styles.num, { flex: 0.9 }]}>Last call</Text>
          </View>
        )}
        <PageTop paged={services} />
        {services.shown.map((s, i, all) => <ServiceRow key={s.key} s={s} wide={wide} last={i === all.length - 1 && services.pages === 1} />)}
        <Pager paged={services} noun="services" />
      </Box>

      <Box title="AI models and prices" right={<Text style={text.muted}>US$ per million tokens</Text>}>
        <PageTop paged={models} />
        {models.total ? models.shown.map((m, i, all) => <ModelRow key={m.model} m={m} last={i === all.length - 1 && models.pages === 1} />)
          : <EmptyState message="No AI model is set up. Set LLM_BASE_URL and a model in the server's .env." />}
        <Pager paged={models} noun="models" />
        <Text style={text.muted}>Costs are estimates: tokens × these prices. Check your provider’s bill for the exact amount.</Text>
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
  agents: { gap: 12 },
  agentsWide: { flexDirection: 'row', flexWrap: 'wrap' },
  agentTile: { flexGrow: 1, flexBasis: 270, maxWidth: '100%' },
  agent: { gap: 8, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineSoft, backgroundColor: colors.bg, height: '100%' },
  agentIcon: { width: 34, height: 34, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  metric: { flexGrow: 1, flexBasis: '40%', paddingVertical: 6, paddingHorizontal: 8, borderRadius: radius.sm, backgroundColor: colors.surface },
  metricValue: { fontSize: 13, fontWeight: '700', color: colors.fg },
  metricLabel: { fontSize: 11, color: colors.muted },
  small: { fontSize: 11, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  apiRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  warn: { color: colors.warn, fontWeight: '600', fontSize: 12 },
  tableHead: { flexDirection: 'row', gap: 10, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: colors.lineSoft },
  th: { fontSize: 11, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  num: { textAlign: 'right', fontSize: 13, color: colors.body },
  priceBox: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  price: { width: 70, height: 38, borderRadius: radius.sm, borderWidth: 1, borderColor: '#d9deea', paddingHorizontal: 10, fontSize: 13, color: colors.fg, backgroundColor: colors.surface },
  save: { height: 38, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: colors.accent, justifyContent: 'center' },
  saveText: { color: '#fff', fontWeight: '600', fontSize: 12 },
  error: { color: colors.danger, fontSize: 13 },
});
