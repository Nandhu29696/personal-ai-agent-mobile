import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { router, useLocalSearchParams } from 'expo-router';

import { PageTop, Pager, usePaged } from '@/components/pager';
import { InboxWindow } from '@/components/inbox-window';
import { Button, Card, Chip, go, LoadError, Pill, Screen, Skeleton, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import { connectService } from '@/core/connect';
import {
  formatAgo,
  refreshConnectedData,
  useDraftReply,
  useEmailMessages,
  useEmailOverview,
  useIntegrations,
  useSaveDraft,
  useAutoSyncEmail,
  useSyncEmail,
  useTasksFromThread,
  useThreadSummary,
  type Draft,
  type EmailCategory,
  type EmailMessage,
  type EmailOverview,
  type MailService,
} from '@/core/queries';
import { useResponsive } from '@/core/responsive';
import { AGENTS, colors, radius } from '@/core/theme';

const PURPLE = AGENTS.email.color;
const COUNTS: { key: EmailCategory; label: string }[] = [
  { key: 'needs_reply', label: 'Need reply' },
  { key: 'bills', label: 'Bills' },
  { key: 'updates', label: 'Updates' },
  { key: 'low_priority', label: 'Low priority' },
];
const TAGS: Record<EmailCategory, string> = {
  needs_reply: 'Needs reply', bills: 'Bill', updates: 'Update', low_priority: 'Low', other: 'Other',
};

const MAIL: { service: MailService; name: string; provider: string; icon: 'logo-google' | 'logo-microsoft' }[] = [
  { service: 'gmail', name: 'Gmail', provider: 'Google', icon: 'logo-google' },
  { service: 'outlook', name: 'Outlook', provider: 'Microsoft', icon: 'logo-microsoft' },
];
const mailName = (service: MailService | undefined) => (service === 'outlook' ? 'Outlook' : 'Gmail');

/** "Gmail · Outlook · checked 2 min ago" */
function inboxSubtitle(o: EmailOverview | undefined): string {
  const names = (o?.mailboxes ?? []).filter((m) => m.status === 'active').map((m) => m.name);
  const when = o?.last_sync_at ? `checked ${formatAgo(o.last_sync_at)}` : 'first sync in progress';
  return [...(names.length ? names : ['Email']), when].join(' · ');
}

/** Connect (or reconnect) Gmail or Outlook: a button for each mailbox this server is set up
 * for that isn't working yet. Until the list of connections loads, the first-time card offers
 * both, and a working inbox offers none. */
function MailboxButtons({ compact = false }: { compact?: boolean }) {
  const qc = useQueryClient();
  const integrations = useIntegrations();
  const [busy, setBusy] = useState<MailService | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const status = (service: MailService) => integrations.data?.find((i) => i.service === service)?.status;
  const shown = MAIL.filter((m) => {
    const st = status(m.service);
    return st ? st === 'not_connected' || st === 'needs_reauth' : !compact;
  });
  const connect = async (service: MailService) => {
    setBusy(service);
    try {
      const outcome = await connectService(service);
      setMessage(outcome.ok ? 'Connected. Your recent email is being sorted…' : outcome.message);
      await refreshConnectedData(qc);
    } catch (e) {
      setMessage(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };
  if (!shown.length && !message) return null;
  return (
    <View style={{ gap: 8 }}>
      <View style={[styles.actions, { flexWrap: 'wrap', marginTop: 0 }]}>
        {shown.map((m) => {
          const reconnect = status(m.service) === 'needs_reauth';
          return (
            <Button key={m.service} icon={m.icon} color={PURPLE} variant={compact && !reconnect ? 'secondary' : undefined}
              label={busy === m.service ? `Opening ${m.provider}…` : `${reconnect ? 'Reconnect' : compact ? 'Add' : 'Connect'} ${m.name}`}
              disabled={!!busy} onPress={() => void connect(m.service)} />
          );
        })}
      </View>
      {message && <Text style={text.muted}>{message}</Text>}
    </View>
  );
}

function ConnectMailbox({ overview }: { overview: EmailOverview | undefined }) {
  const reconnect = overview?.status === 'needs_reauth';
  return (
    <Card style={{ padding: 16, gap: 10 }}>
      <Ionicons name="mail-outline" size={28} color={PURPLE} />
      <Text style={text.strong}>{reconnect ? 'Reconnect your email' : 'Connect your email'}</Text>
      <Text style={text.body}>
        Gmail, Outlook.com or a work Microsoft 365 mailbox. Personal AI Agent reads your recent email, sorts it,
        summarises threads and drafts replies. It saves drafts only when you approve, and it never sends email.
      </Text>
      <MailboxButtons />
    </Card>
  );
}

/** While one mailbox works: say which other one needs reconnecting, or offer to add it. */
function MailboxNotice({ overview }: { overview: EmailOverview | undefined }) {
  const broken = (overview?.mailboxes ?? []).filter((m) => m.status === 'needs_reauth');
  return (
    <View style={{ gap: 6 }}>
      {broken.map((m) => (
        <Text key={m.service} style={styles.error}>{m.name} needs reconnecting: its access was revoked or expired.</Text>
      ))}
      <MailboxButtons compact />
    </View>
  );
}

function ThreadPanel({ message, aiEnabled }: { message: EmailMessage; aiEnabled: boolean }) {
  const where = mailName(message.source);
  const summary = useThreadSummary(message.thread_id);
  const makeTasks = useTasksFromThread();
  const draftReply = useDraftReply();
  const saveDraft = useSaveDraft();
  const [draft, setDraft] = useState<Draft | null>(null);

  return (
    <View style={styles.panel}>
      {summary.isLoading ? (
        <ActivityIndicator color={PURPLE} />
      ) : summary.isError ? (
        <Text style={styles.error}>{errorMessage(summary.error)}</Text>
      ) : summary.data && (
        <>
          <Text style={[styles.label, { color: PURPLE }]}>
            {summary.data.generated_by === 'llm' ? 'Thread summary' : 'Latest messages'}
          </Text>
          {summary.data.summary.map((line, i) => <Text key={`${i}:${line}`} style={text.body}>•  {line}</Text>)}
          {!!summary.data.action_items.length && (
            <>
              <Text style={[styles.label, { color: PURPLE, marginTop: 4 }]}>To do</Text>
              {summary.data.action_items.map((a, i) => (
                <Text key={`${i}:${a.title}`} style={text.body}>☐  {a.title}{a.due_hint ? ` (${a.due_hint})` : ''}</Text>
              ))}
            </>
          )}
        </>
      )}

      {makeTasks.isSuccess ? (
        <Pressable accessibilityRole="link" hitSlop={8} onPress={go('/approvals')}><Text style={styles.ok}>Sent {makeTasks.data.length} task(s) for your approval ›</Text></Pressable>
      ) : null}
      {saveDraft.isSuccess ? (
        <Pressable accessibilityRole="link" hitSlop={8} onPress={go('/approvals')}><Text style={styles.ok}>Draft sent for your approval. Once approved it’s saved in {where} Drafts ›</Text></Pressable>
      ) : null}
      {(makeTasks.isError || draftReply.isError || saveDraft.isError) && (
        <Text style={styles.error}>{errorMessage(makeTasks.error ?? draftReply.error ?? saveDraft.error)}</Text>
      )}

      {draft && !saveDraft.isSuccess ? (
        <View style={{ gap: 8 }}>
          <Text style={text.muted}>To {draft.to} · {draft.subject}</Text>
          <TextInput value={draft.body} onChangeText={(body) => setDraft({ ...draft, body })} multiline
            style={styles.draft} accessibilityLabel="Reply draft" textAlignVertical="top" />
          <View style={styles.actions}>
            <Button label={`Save to ${where} drafts`} color={PURPLE} disabled={saveDraft.isPending || !draft.body.trim()}
              onPress={() => saveDraft.mutate(draft)} />
            <Button label="Discard" variant="secondary" onPress={() => setDraft(null)} />
          </View>
        </View>
      ) : !saveDraft.isSuccess && (
        <View style={styles.actions}>
          {!!summary.data?.action_items.length && !makeTasks.isSuccess && (
            <Button label={`Make ${summary.data.action_items.length} task${summary.data.action_items.length > 1 ? 's' : ''}`}
              variant="secondary" disabled={makeTasks.isPending} onPress={() => makeTasks.mutate(message.thread_id)} />
          )}
          <Button label={draftReply.isPending ? 'Drafting…' : 'Draft reply'} variant="secondary" disabled={draftReply.isPending}
            onPress={() => draftReply.mutate({ threadId: message.thread_id }, { onSuccess: setDraft })} />
        </View>
      )}
      {!aiEnabled && <Text style={text.muted}>Summaries and drafts get smarter once an AI model is set up on the server.</Text>}
    </View>
  );
}

export default function Email() {
  // Wide web windows get three panes; phones and narrow windows keep this layout.
  const { wide } = useResponsive();
  return wide ? <EmailDesktop /> : <EmailMobile />;
}

const NAV: { key: EmailCategory | 'all'; label: string; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [
  { key: 'needs_reply', label: 'Need reply', icon: 'arrow-undo-outline' },
  { key: 'bills', label: 'Bills', icon: 'receipt-outline' },
  { key: 'updates', label: 'Updates', icon: 'notifications-outline' },
  { key: 'low_priority', label: 'Low priority', icon: 'arrow-down-circle-outline' },
  { key: 'all', label: 'All mail', icon: 'mail-outline' },
];

// Below this the reader would be squeezed to a sliver: the groups go above the list instead.
const EMAIL_SIDEBAR_MIN = 1180;

function EmailDesktop() {
  const { width } = useResponsive();
  const compact = width < EMAIL_SIDEBAR_MIN;
  const params = useLocalSearchParams<{ category?: string; m?: string }>();
  const overview = useEmailOverview();
  const connected = overview.data?.status === 'active';
  const nav = (NAV.some((n) => n.key === params.category) ? params.category : 'needs_reply') as EmailCategory | 'all';
  const messages = useEmailMessages(nav === 'all' ? null : nav, connected, (overview.data?.sync_interval_minutes ?? 5) * 60_000);
  const sync = useSyncEmail();
  const o = overview.data;
  const autoSyncing = useAutoSyncEmail(o);
  const list = messages.data ?? [];
  // The reader never sits empty: with nothing picked, the newest message is open.
  const open = list.find((m) => m.gmail_id === params.m) ?? (compact ? null : list[0] ?? null);
  const paged = usePaged(list, undefined, nav);
  const several = (o?.mailboxes?.length ?? 0) > 1;

  if (overview.isLoading || !connected) {
    return (
      <Screen title="Email" subtitle="Email Agent">
        {overview.isLoading ? <ActivityIndicator color={PURPLE} />
          : overview.isError ? <Text style={styles.error}>{errorMessage(overview.error)}</Text>
          : <View style={{ maxWidth: 560 }}><ConnectMailbox overview={o} /></View>}
      </Screen>
    );
  }

  return (
    <Screen title="Email" subtitle={inboxSubtitle(o)}
      right={<Chip label={sync.isPending || autoSyncing ? 'Checking…' : 'Check now'} icon="refresh" disabled={sync.isPending || autoSyncing} onPress={() => sync.mutate()} />}>
      <View style={[desk.layout, compact && desk.layoutCompact]}>
        <View style={[desk.side, compact && desk.sideCompact]}>
          <View accessibilityRole="tablist" accessibilityLabel="Mail folders"
            style={compact ? { flexDirection: 'row', flexWrap: 'wrap', gap: 6 } : { gap: 4 }}>
          {NAV.map((n) => {
            const active = n.key === nav;
            const count = n.key === 'all' ? undefined : o?.counts[n.key];
            return (
              <Pressable key={n.key} accessibilityRole="tab" accessibilityState={{ selected: active }}
                onPress={() => router.setParams({ category: n.key, m: undefined })}
                style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [desk.sideItem, compact && desk.sideItemCompact, active && desk.sideActive, hovered && !active && desk.sideHover]}>
                <Ionicons name={n.icon} size={18} color={active ? PURPLE : colors.body} />
                <Text style={[desk.sideText, compact && { flex: 0 }, active && { color: colors.fg, fontWeight: '600' }]}>{n.label}</Text>
                {count !== undefined && <Text style={desk.sideCount}>{count}</Text>}
              </Pressable>
            );
          })}
          </View>
          {o?.last_error && <Text style={[styles.error, { paddingHorizontal: 14 }]}>Last check failed: {o.last_error}</Text>}
          {!compact && <View style={{ paddingHorizontal: 14 }}><MailboxNotice overview={o} /></View>}
          {!compact && <InboxWindow overview={o} />}
        </View>

        <View style={[desk.panes, compact && desk.panesCompact]}>
        <Card style={[desk.list, compact && desk.listCompact]}>
          <PageTop paged={paged} />
          {messages.isLoading ? (
            <View style={{ padding: 12 }}><Skeleton rows={6} height={64} /></View>
          ) : messages.isError ? (
            <View style={{ padding: 14 }}><LoadError what="your email" error={messages.error} onRetry={() => void messages.refetch()} /></View>
          ) : !list.length ? (
            <View style={desk.empty}>
              <Ionicons name="mail-open-outline" size={28} color={PURPLE} />
              <Text style={text.strong}>Nothing here</Text>
              <Text style={text.muted}>{nav === 'all' ? `No email from the last ${o?.sync_days ?? 14} days yet.` : 'Nothing in this group from the last week.'}</Text>
            </View>
          ) : paged.shown.map((m) => {
            const active = open?.gmail_id === m.gmail_id;
            return (
              <Pressable key={m.gmail_id} accessibilityRole="button" accessibilityState={{ selected: active }}
                onPress={() => router.setParams({ m: m.gmail_id })}
                style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [desk.item, hovered && desk.itemHover, active && desk.itemActive]}>
                <View style={desk.itemTop}>
                  {m.is_unread && <View style={desk.dot} />}
                  <Text style={[desk.from, m.is_unread && { fontWeight: '700' }]} numberOfLines={1}>{m.from_name ?? m.from_addr}</Text>
                  <Text style={text.muted}>{several ? `${mailName(m.source)} · ` : ''}{formatAgo(m.received_at)}</Text>
                </View>
                <Text style={desk.subject} numberOfLines={1}>{m.subject || '(no subject)'}</Text>
                <Text style={text.muted} numberOfLines={2}>{m.snippet}</Text>
              </Pressable>
            );
          })}
          <Pager paged={paged} noun="emails" />
        </Card>

        <Card style={desk.reader}>
          {open ? (
            <View style={{ gap: 12 }}>
              <View style={{ gap: 6, paddingHorizontal: 18, paddingTop: 18 }}>
                <Pill label={TAGS[open.category]} color={PURPLE} bg={AGENTS.email.soft} />
                <Text style={desk.readerSubject}>{open.subject || '(no subject)'}</Text>
                <Text style={text.body}>
                  {open.from_name ?? open.from_addr}{open.from_name && open.from_addr ? ` · ${open.from_addr}` : ''} · {formatAgo(open.received_at)}
                </Text>
                <Text style={[text.muted, { marginTop: 4 }]}>{open.snippet}</Text>
              </View>
              <View style={{ paddingTop: 4 }}><ThreadPanel key={open.thread_id} message={open} aiEnabled={!!o?.ai_enabled} /></View>
            </View>
          ) : (
            <View style={desk.empty}>
              <Ionicons name="reader-outline" size={30} color={PURPLE} />
              <Text style={text.strong}>Select an email</Text>
              <Text style={text.muted}>Its summary, to-dos and a reply draft appear here. Personal AI Agent never sends email.</Text>
            </View>
          )}
        </Card>
        </View>
      </View>
      {compact && <Card style={{ maxWidth: 420, padding: 14, gap: 10 }}><MailboxNotice overview={o} /><InboxWindow overview={o} /></Card>}
    </Screen>
  );
}

function EmailMobile() {
  const overview = useEmailOverview();
  const [category, setCategory] = useState<EmailCategory | null>('needs_reply');
  const [open, setOpen] = useState<string | null>(null);
  const connected = overview.data?.status === 'active';
  const messages = useEmailMessages(category, connected, (overview.data?.sync_interval_minutes ?? 5) * 60_000);
  const sync = useSyncEmail();
  const o = overview.data;
  const autoSyncing = useAutoSyncEmail(o);
  const paged = usePaged(messages.data, undefined, category);
  const several = (o?.mailboxes?.length ?? 0) > 1;

  return (
    <Screen
      title="Email"
      subtitle={connected ? inboxSubtitle(o) : 'Email Agent'}
      right={connected && (
        <Pressable accessibilityRole="button" accessibilityLabel="Check for new email" disabled={sync.isPending || autoSyncing}
          accessibilityState={{ busy: sync.isPending || autoSyncing }} onPress={() => sync.mutate()} style={styles.iconBtn}>
          {sync.isPending || autoSyncing ? <ActivityIndicator color={PURPLE} /> : <Ionicons name="refresh" size={22} color={colors.fg} />}
        </Pressable>
      )}
    >
      {overview.isLoading ? (
        <Skeleton rows={4} height={64} />
      ) : overview.isError ? (
        <Text style={styles.error}>{errorMessage(overview.error)}</Text>
      ) : !connected ? (
        <ConnectMailbox overview={o} />
      ) : (
        <>
          <View style={styles.counts}>
            {COUNTS.map((c) => {
              const active = category === c.key;
              return (
                <Pressable key={c.key} accessibilityRole="button" accessibilityState={{ selected: active }}
                  onPress={() => setCategory(active ? null : c.key)}
                  style={[styles.count, active && { backgroundColor: PURPLE, borderColor: PURPLE }]}>
                  <Text style={[text.big, active && { color: '#fff' }]}>{o?.counts[c.key] ?? 0}</Text>
                  <Text style={[styles.countLabel, active && { color: '#fff' }]}>{c.label}</Text>
                </Pressable>
              );
            })}
          </View>
          {o?.last_error && <Text style={styles.error}>Last check failed: {o.last_error}</Text>}

          {messages.isLoading ? (
            <Skeleton rows={5} height={72} />
          ) : messages.isError ? (
            <LoadError what="your email" error={messages.error} onRetry={() => void messages.refetch()} />
          ) : !messages.data?.length ? (
            <Text style={text.muted}>{category ? 'Nothing in this group from the last week.' : `No email from the last ${o?.sync_days ?? 14} days yet.`}</Text>
          ) : (
            <Card>
              <PageTop paged={paged} />
              {paged.shown.map((m, i) => {
                const expanded = open === m.gmail_id;
                return (
                  <View key={m.gmail_id} style={(i < paged.shown.length - 1 || paged.pages > 1) && styles.divider}>
                    <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
                      onPress={() => setOpen(expanded ? null : m.gmail_id)} style={styles.message}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <View style={styles.between}>
                          <Text style={[text.strong, m.is_unread && { fontWeight: '700' }]} numberOfLines={1}>{m.from_name ?? m.from_addr}</Text>
                          <Text style={text.muted}>{several ? `${mailName(m.source)} · ` : ''}{formatAgo(m.received_at)}</Text>
                        </View>
                        <Text style={text.body} numberOfLines={1}>{m.subject || '(no subject)'}</Text>
                        {!expanded && <Text style={text.muted} numberOfLines={1}>{m.snippet}</Text>}
                      </View>
                      {!category && <Pill label={TAGS[m.category]} color={colors.body} bg={colors.lineSoft} />}
                    </Pressable>
                    {expanded && <ThreadPanel message={m} aiEnabled={!!o?.ai_enabled} />}
                  </View>
                );
              })}
              <Pager paged={paged} noun="emails" />
            </Card>
          )}
          <MailboxNotice overview={o} />
          <Card><InboxWindow overview={o} /></Card>
          <Text style={[text.muted, { textAlign: 'center' }]}>Personal AI Agent reads and drafts. It never sends email.</Text>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  counts: { flexDirection: 'row', gap: 6 },
  count: { flex: 1, padding: 8, borderRadius: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  countLabel: { fontSize: 11, color: colors.muted },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.lineSoft },
  message: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  between: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  panel: { paddingHorizontal: 14, paddingBottom: 14, gap: 6 },
  label: { fontSize: 11, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 6 },
  draft: { minHeight: 120, borderRadius: 12, borderWidth: 1, borderColor: '#cbbde3', padding: 12, fontSize: 13, lineHeight: 19, color: colors.fg, backgroundColor: colors.bg },
  ok: { color: colors.accentDark, fontWeight: '600', fontSize: 13, marginTop: 4 },
  error: { color: colors.danger, fontSize: 12 },
});

const desk = StyleSheet.create({
  layout: { flexDirection: 'row', gap: 18, alignItems: 'flex-start' },
  layoutCompact: { flexDirection: 'column', alignItems: 'stretch', gap: 12 },
  panes: { flex: 1, minWidth: 0, flexDirection: 'row', gap: 18, alignItems: 'flex-start' },
  panesCompact: { gap: 14 },
  side: { width: 190, gap: 4 },
  sideCompact: { width: 'auto', flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  sideItemCompact: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, gap: 8 },
  sideItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 11, borderRadius: radius.md },
  sideActive: { backgroundColor: colors.surface },
  sideHover: { backgroundColor: 'rgba(255,255,255,0.55)' },
  sideText: { flex: 1, fontSize: 14, color: colors.body },
  sideCount: { fontSize: 12, color: colors.muted, fontVariant: ['tabular-nums'] },
  list: { width: 360 },
  listCompact: { width: '38%', minWidth: 280, maxWidth: 360 },
  item: { paddingHorizontal: 16, paddingVertical: 13, gap: 3, borderBottomWidth: 1, borderBottomColor: colors.lineSoft },
  itemHover: { backgroundColor: colors.bg },
  itemActive: { backgroundColor: AGENTS.email.soft },
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: PURPLE },
  from: { flex: 1, fontSize: 14, fontWeight: '500', color: colors.fg },
  subject: { fontSize: 13, color: colors.fg },
  reader: { flex: 1, minWidth: 0, minHeight: 420 },
  readerSubject: { fontSize: 20, fontWeight: '600', color: colors.fg, letterSpacing: -0.3 },
  empty: { alignItems: 'center', gap: 6, paddingVertical: 48, paddingHorizontal: 20 },
});
