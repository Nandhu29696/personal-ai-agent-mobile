import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { PageTop, Pager, usePaged } from '@/components/pager';
import { AgentIcon, Button, Card, LoadError, Row, Screen, SectionTitle, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import { openLink } from '@/core/links';
import { usePushStatus } from '@/core/push';
import { useResponsive } from '@/core/responsive';
import { toast } from '@/core/toast';
import { disableWebPush, enableWebPush, webPushSupported } from '@/core/web-push';
import {
  formatAgo,
  formatDue,
  useNotifications,
  usePreferences,
  useSendTestAlert,
  useUpdatePreferences,
  useWhatsAppStart,
  useWhatsAppStop,
  useWhatsAppVerify,
  type NotificationItem,
  type Preferences,
} from '@/core/queries';
import { AGENTS, colors, type AgentKey } from '@/core/theme';
import { confirmAction } from '@/core/confirm';

const CHANNELS: { key: 'push_enabled' | 'email_enabled'; label: string; note: string }[] = [
  { key: 'push_enabled', label: 'Push notifications', note: Platform.OS === 'web' ? 'The phone app and browsers you turn on' : 'This phone' },
  { key: 'email_enabled', label: 'Email', note: 'Your sign-in email' },
];

// Same defaults as the server (app/notifications/policy.py).
const DEFAULT_ROUTING: Record<string, string[]> = {
  task: ['push', 'email'], weather: ['push'], email: ['push'], news: ['email'], brief: ['push', 'email'], health: ['push'],
};
const ROUTED: { agent: AgentKey | 'brief'; label: string }[] = [
  { agent: 'brief', label: 'Morning brief' },
  { agent: 'task', label: 'Task reminders' },
  { agent: 'weather', label: 'Weather warnings' },
  { agent: 'email', label: 'Email that needs a reply' },
  { agent: 'news', label: 'News digest' },
  { agent: 'health', label: 'Medicines and appointments' },
];
const CHANNEL_NAMES: Record<string, string> = { push: 'Push', email: 'Email', whatsapp: 'WhatsApp' };

function WhatsAppSetup({ prefs }: { prefs: Preferences }) {
  const start = useWhatsAppStart();
  const verify = useWhatsAppVerify();
  const stop = useWhatsAppStop();
  const update = useUpdatePreferences();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const err = start.error ?? verify.error ?? stop.error ?? update.error;

  if (!prefs.whatsapp_available) {
    return (
      <Row last>
        <View style={{ flex: 1 }}>
          <Text style={[text.strong, { color: colors.muted }]}>WhatsApp</Text>
          <Text style={text.muted}>Not set up on this server yet</Text>
        </View>
      </Row>
    );
  }
  if (prefs.whatsapp_verified) {
    return (
      <>
        <Row>
          <View style={{ flex: 1 }}>
            <Text style={text.strong}>WhatsApp</Text>
            <Text style={text.muted}>{prefs.whatsapp_number} · verified</Text>
          </View>
          <Switch accessibilityLabel="WhatsApp" value={prefs.whatsapp_enabled} trackColor={{ true: colors.accent }}
            onValueChange={(v) => update.mutate({ whatsapp_enabled: v })} />
        </Row>
        <Row last onPress={() => {
          if (stop.isPending) return;
          confirmAction('Stop WhatsApp alerts?', 'Your number is forgotten. To use WhatsApp again you’ll verify it again.',
            'Stop', () => stop.mutate());
        }}>
          <Text style={[text.strong, { color: colors.danger, flex: 1 }]}>Stop WhatsApp and forget my number</Text>
        </Row>
      </>
    );
  }
  return (
    <View style={{ padding: 14, gap: 8 }}>
      <Text style={text.strong}>WhatsApp</Text>
      {!start.isSuccess ? (
        <>
          <Text style={text.muted}>Get alerts on WhatsApp. We send a code to check it’s your number.</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput value={phone} onChangeText={setPhone} placeholder="+44 7700 900123" keyboardType="phone-pad"
              autoComplete="tel" style={styles.input} placeholderTextColor={colors.muted} accessibilityLabel="WhatsApp number" />
            <View style={{ width: 110 }}>
              <Button label="Send code" disabled={start.isPending || phone.length < 8} onPress={() => start.mutate(phone)} />
            </View>
          </View>
        </>
      ) : (
        <>
          <Text style={text.muted}>Enter the 6-digit code we sent to {start.data.sent_to} on WhatsApp.</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} placeholder="123456"
              keyboardType="number-pad" autoComplete="one-time-code" style={styles.input} placeholderTextColor={colors.muted}
              accessibilityLabel="Verification code" />
            <View style={{ width: 110 }}>
              <Button label="Verify" disabled={verify.isPending || code.length !== 6} onPress={() => verify.mutate(code)} />
            </View>
          </View>
          <Pressable accessibilityRole="button" hitSlop={10} onPress={() => start.reset()}><Text style={styles.link}>Use a different number</Text></Pressable>
        </>
      )}
      {err && <Text style={styles.error}>{errorMessage(err)}</Text>}
    </View>
  );
}

const QUIET_PRESETS = [
  { start: '22:00:00', end: '07:00:00' },
  { start: '23:00:00', end: '06:00:00' },
  { start: '21:00:00', end: '08:00:00' },
];

const hhmm = (t: string) => t.slice(0, 5);

function statusLine(n: NotificationItem): string {
  if (n.status === 'pending' && n.held_for_quiet_hours) return `Held for quiet hours until ${formatDue(n.deliver_after)}`;
  if (n.status === 'pending') return 'Sending…';
  if (n.status === 'skipped') return 'Not sent: every channel is off';
  const sentBy = n.channels.filter((c) => n.results[c]?.ok);
  const failed = n.channels.filter((c) => !n.results[c]?.ok);
  const parts = [];
  if (sentBy.length) parts.push(`Sent by ${sentBy.join(' and ')}`);
  if (failed.length) parts.push(`${failed.join(', ')}: ${n.results[failed[0]]?.detail ?? 'failed'}`);
  return parts.join(' · ');
}

/** Web: turn this browser's notifications on or off. Alerts then arrive even with the site closed. */
function BrowserPush() {
  const push = usePushStatus((s) => s.status);
  const [busy, setBusy] = useState(false);
  const on = !!push?.registered;
  const blocked = !webPushSupported() || (!!push?.reason && push.reason !== 'off');

  const toggle = async () => {
    setBusy(true);
    const result = on ? await disableWebPush() : await enableWebPush();
    setBusy(false);
    if (result.registered) toast.success('Browser notifications on');
    else if (on) toast.info('Browser notifications off');
    else if (result.reason !== 'off') toast.error(result.reason ?? 'Couldn’t turn on notifications');
  };

  return (
    <Card>
      <Row last>
        <View style={[styles.pushIcon, on && { backgroundColor: colors.accentSoft }]}>
          <Ionicons name={on ? 'notifications' : 'notifications-off-outline'} size={18} color={on ? colors.accent : colors.body} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={text.strong}>Browser notifications</Text>
          <Text style={text.muted}>
            {on ? 'On for this browser. Alerts show up even when the site is closed.'
              : blocked && push?.reason ? push.reason
              : 'Get alerts on this computer, even when the site is closed.'}
          </Text>
        </View>
        {webPushSupported() && (
          <View style={{ flexShrink: 0, minWidth: 132 }}><Button label={busy ? 'Working…' : on ? 'Turn off' : 'Turn on'} variant={on ? 'secondary' : 'primary'}
            icon={on ? 'notifications-off-outline' : 'notifications-outline'} disabled={busy} onPress={toggle} /></View>
        )}
      </Row>
    </Card>
  );
}

export default function Alerts() {
  const { wide } = useResponsive();
  const history = useNotifications();
  const paged = usePaged(history.data, 10);
  const prefs = usePreferences();
  const update = useUpdatePreferences();
  const test = useSendTestAlert();
  const push = usePushStatus((s) => s.status);
  const set = (changes: Partial<Preferences>) => update.mutate(changes);
  const p = prefs.data;

  return (
    <Screen width={wide ? 'full' : 'form'} back title="Alerts" subtitle="Notification Agent">
      <View style={[styles.columns, !wide && styles.columnsCompact]}>
        <View style={styles.column}>
          <SectionTitle>Recent alerts</SectionTitle>
          {history.isLoading ? (
            <ActivityIndicator color={colors.accent} />
          ) : history.isError ? (
            <LoadError what="recent alerts" error={history.error} onRetry={() => void history.refetch()} />
          ) : history.data?.length ? (
            <Card>
              <PageTop paged={paged} />
              {paged.shown.map((n, i, list) => {
                const agent = (n.source_agent in AGENTS ? n.source_agent : 'notification') as AgentKey;
                const external = !!n.link?.startsWith('https://');
                return (
                <Row key={n.id} last={i === list.length - 1 && paged.pages === 1}
                  onPress={() => (n.link ? openLink(n.link) : openLink(String(AGENTS[agent].href)))}>
                  <AgentIcon agent={agent} size={32} />
                  <View style={{ flex: 1 }}>
                    <Text style={text.strong}>{n.title}</Text>
                    <Text style={[text.muted, n.status === 'failed' && { color: colors.danger }]}>{statusLine(n)}</Text>
                  </View>
                  <Text style={styles.time}>{formatAgo(n.created_at)}</Text>
                  {external && <Ionicons name="open-outline" size={15} color={colors.muted} accessibilityLabel="Opens the article" />}
                </Row>
                );
              })}
              <Pager paged={paged} noun="alerts" />
            </Card>
          ) : (
            <Text style={text.muted}>No alerts yet. Approved reminders show up here when they fire.</Text>
          )}

          <View style={{ flexDirection: 'row' }}>
            <Button label={test.isPending ? 'Sending…' : 'Send a test alert'} icon="paper-plane-outline"
              variant="secondary" disabled={test.isPending} onPress={() => test.mutate()} />
          </View>
          {test.isError && <Text style={styles.error}>{errorMessage(test.error)}</Text>}

          {Platform.OS === 'web' ? <BrowserPush /> : push && !push.registered && (
            <View style={styles.note}>
              <Ionicons name="information-circle-outline" size={18} color={colors.body} />
              <Text style={[text.muted, { flex: 1 }]}>Push isn’t set up on this phone: {push.reason}</Text>
            </View>
          )}
        </View>

        <View style={styles.column}>
          <SectionTitle>Channels</SectionTitle>
          {!p ? (
            prefs.isError ? <Text style={styles.error}>{errorMessage(prefs.error)}</Text> : <ActivityIndicator color={colors.accent} />
          ) : (
            <>
              <Card>
                {CHANNELS.map((c) => (
                  <Row key={c.key}>
                    <View style={{ flex: 1 }}>
                      <Text style={text.strong}>{c.label}</Text>
                      <Text style={text.muted}>{c.note}</Text>
                    </View>
                    <Switch accessibilityLabel={c.label} value={p[c.key]}
                      onValueChange={(v) => set({ [c.key]: v })} trackColor={{ true: colors.accent }} />
                  </Row>
                ))}
                <WhatsAppSetup prefs={p} />
              </Card>

              <SectionTitle>What goes where</SectionTitle>
              <Card>
                {ROUTED.map((r, i) => {
                  const current = p.routing[r.agent] ?? DEFAULT_ROUTING[r.agent];
                  const toggle = (ch: string) => {
                    const next = current.includes(ch) ? current.filter((c) => c !== ch) : [...current, ch];
                    set({ routing: { ...p.routing, [r.agent]: next } });
                  };
                  return (
                    <View key={r.agent} style={[styles.route, i < ROUTED.length - 1 && styles.divider]}>
                      <Text style={text.strong}>{r.label}</Text>
                      <View style={styles.presets}>
                        {['push', 'email', 'whatsapp'].map((ch) => {
                          const on = current.includes(ch);
                          const unavailable = ch === 'whatsapp' && !p.whatsapp_verified;
                          return (
                            <Pressable key={ch} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: unavailable }}
                              disabled={unavailable} onPress={() => toggle(ch)}
                              style={[styles.preset, on && styles.presetActive, unavailable && { opacity: 0.4 }]}>
                              <Text style={[styles.presetText, on && { color: '#fff' }]}>{CHANNEL_NAMES[ch]}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  );
                })}
              </Card>

              <SectionTitle>Quiet hours</SectionTitle>
              <Card>
                <Row last={!p.quiet_hours_enabled}>
                  <Ionicons name="moon-outline" size={20} color={colors.fg} />
                  <View style={{ flex: 1 }}>
                    <Text style={text.strong}>Hold alerts overnight</Text>
                    <Text style={text.muted}>
                      {p.quiet_hours_enabled ? `${hhmm(p.quiet_start)}–${hhmm(p.quiet_end)}, sent when quiet hours end` : 'Off'}
                    </Text>
                  </View>
                  <Switch accessibilityLabel="Quiet hours" value={p.quiet_hours_enabled}
                    onValueChange={(v) => set({ quiet_hours_enabled: v })} trackColor={{ true: colors.accent }} />
                </Row>
                {p.quiet_hours_enabled && (
                  <Row last>
                    <View style={styles.presets}>
                      {QUIET_PRESETS.map((q) => {
                        const active = p.quiet_start === q.start && p.quiet_end === q.end;
                        return (
                          <Pressable key={q.start} accessibilityRole="button" accessibilityState={{ selected: active }}
                            onPress={() => set({ quiet_start: q.start, quiet_end: q.end })}
                            style={[styles.preset, active && styles.presetActive]}>
                            <Text style={[styles.presetText, active && { color: '#fff' }]}>{hhmm(q.start)}–{hhmm(q.end)}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </Row>
                )}
              </Card>
              {update.isError && <Text style={styles.error}>{errorMessage(update.error)}</Text>}
            </>
          )}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pushIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.chip },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 20 },
  columnsCompact: { flexDirection: 'column', alignItems: 'stretch' },
  column: { flex: 1, minWidth: 0, gap: 16 },
  time: { fontSize: 11, color: colors.muted, fontVariant: ['tabular-nums'] },
  note: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  preset: { minHeight: 36, paddingHorizontal: 12, borderRadius: 99, justifyContent: 'center', borderWidth: 1, borderColor: colors.line },
  presetActive: { backgroundColor: colors.fg, borderColor: colors.fg },
  presetText: { fontSize: 12, fontWeight: '600', color: colors.fg },
  error: { color: colors.danger, fontSize: 12 },
  input: { flex: 1, minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 12, fontSize: 14, color: colors.fg, backgroundColor: colors.bg },
  link: { color: colors.accentDark, fontWeight: '600', fontSize: 12 },
  route: { padding: 14, gap: 8 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.lineSoft },
});
