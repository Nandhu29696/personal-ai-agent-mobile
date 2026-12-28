import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui';
import { errorMessage } from '@/core/api';
import type { ChatCard } from '@/core/chat';
import { openLink } from '@/core/links';
import { useApprovals, useDecide, type Approval } from '@/core/queries';
import { AGENTS, colors, radius, type AgentKey } from '@/core/theme';
import { useOneAtATime } from '@/core/use-one-at-a-time';

/** What the assistant is doing while a tool runs, in plain words. */
const WORKING: Record<string, string> = {
  get_brief: 'Looking over your day', get_tasks: 'Checking your tasks', get_agenda: 'Checking your day',
  get_reminders: 'Checking your reminders', get_weather: 'Checking the weather', get_email: 'Looking at your email',
  get_news: 'Reading the news', get_trips: 'Checking your trips', get_health_today: 'Checking today’s health log',
  get_pending_approvals: 'Checking what needs your OK', log_health: 'Logging it',
  add_task: 'Adding the task', complete_task: 'Marking it done', search_documents: 'Searching your documents',
  update_weather_settings: 'Changing your weather settings', set_reminder: 'Preparing the reminder',
};

// Which agent each card belongs to (its colour and icon) and where tapping it goes.
const KINDS: Record<string, { agent: AgentKey; title: string; href: Href; icon?: keyof typeof Ionicons.glyphMap }> = {
  tasks: { agent: 'task', title: 'Tasks', href: '/tasks' },
  agenda: { agent: 'task', title: 'Your day', href: '/calendar' },
  reminders: { agent: 'task', title: 'Reminders', href: '/tasks' },
  weather: { agent: 'weather', title: 'Weather', href: '/weather' },
  places: { agent: 'weather', title: 'Weather places', href: '/weather' },
  email: { agent: 'email', title: 'Email', href: '/email' },
  news: { agent: 'news', title: 'News', href: '/news' },
  trips: { agent: 'travel', title: 'Trips', href: '/travel' },
  health: { agent: 'health', title: 'Today’s health', href: '/health' },
  brief: { agent: 'notification', title: 'Your brief', href: '/brief' },
  approvals: { agent: 'notification', title: 'Waiting for your OK', href: '/approvals' },
  documents: { agent: 'notification', title: 'Documents', href: '/documents', icon: 'document-text-outline' },
};

type Line = { text: string; sub?: string | null; url?: string | null };
const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const list = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);
const litres = (ml: unknown) => `${(Number(ml) / 1000).toFixed(1)} L`;

/** The few lines a card shows, from the card data the server sent. */
function lines(card: ChatCard): { lines: Line[]; more?: number; empty: string } {
  switch (card.kind) {
    case 'tasks': {
      const items = list(card.items);
      return { lines: items.map((t) => ({ text: str(t.title), sub: str(t.due) || null })),
        more: Number(card.total) - items.length, empty: 'Nothing here.' };
    }
    case 'agenda':
      return { lines: [...list(card.events).map((e) => ({ text: str(e.title), sub: e.all_day ? 'All day' : str(e.start).slice(11, 16) })),
        ...list(card.tasks).map((t) => ({ text: str(t.title), sub: str(t.due) }))], empty: `Nothing on ${str(card.date)}.` };
    case 'reminders':
      return { lines: list(card.items).map((r) => ({ text: str(r.title), sub: str(r.when) })), empty: 'No reminders coming up.' };
    case 'weather':
      return { lines: [{ text: `${Math.round(Number(card.temperature))}° · ${str(card.summary)}`, sub: str(card.label) },
        ...(Array.isArray(card.warnings) ? card.warnings : []).map((w) => ({ text: str(w) }))], empty: '' };
    case 'places':
      return { lines: list(card.items).map((p) => ({ text: str(p.title),
        sub: [p.main ? 'Main' : '', p.alerts ? 'Alerts on' : 'Alerts off'].filter(Boolean).join(' · ') })), empty: '' };
    case 'email':
      return { lines: list(card.items).map((m) => ({ text: str(m.subject) || '(no subject)', sub: str(m.from) })), empty: 'No emails here.' };
    case 'news':
      return { lines: list(card.items).map((s) => ({ text: str(s.title), url: str(s.url) || null })), empty: 'No stories yet.' };
    case 'trips':
      return { lines: list(card.items).map((t) => ({ text: str(t.destination).split(',')[0], sub: `${str(t.start)} – ${str(t.end)}` })), empty: 'No trips planned.' };
    case 'health':
      return { lines: [
        ...(card.logged ? [{ text: str(card.logged) }] : []),
        { text: `Water ${litres(card.water_ml)} of ${litres(card.water_goal_ml)}` },
        { text: `Exercise ${Math.round(Number(card.exercise_min))} of ${str(card.exercise_goal_min)} min` },
      ], empty: '' };
    case 'brief':
      return { lines: [{ text: str(card.headline) }], empty: '' };
    case 'documents':
      return { lines: list(card.items).map((d) => ({ text: str(d.title), sub: d.page ? `page ${str(d.page)}` : null })), empty: '' };
    case 'approvals':
      return { lines: list(card.items).map((a) => ({ text: str(a.summary) })), empty: 'Nothing is waiting.' };
    default:
      return { lines: [], empty: '' };
  }
}

export function ToolStep({ name, status, card }: { name: string; status: 'running' | 'done' | 'error'; card?: ChatCard | null }) {
  if (status === 'running') {
    return (
      <View style={styles.working} accessibilityLiveRegion="polite">
        <ActivityIndicator size="small" color={colors.muted} />
        <Text style={styles.workingText}>{WORKING[name] ?? 'Looking that up'}…</Text>
      </View>
    );
  }
  if (card?.kind === 'approval' && card.approval) return <ChatApproval shown={card.approval as Approval} />;
  if (!card || !(card.kind in KINDS)) return null;  // errors are explained in the answer
  return <ToolCard card={card} />;
}

/**
 * Something the assistant prepared that needs the user's OK (a reminder, for now). Nothing has
 * happened yet. The buttons decide on the approval's current version from the Approvals list,
 * so a card in an old conversation can't approve something that has since changed.
 */
export function ChatApproval({ shown }: { shown: Approval }) {
  const approvals = useApprovals();
  const decide = useOneAtATime(useDecide());
  const live = approvals.data?.find((a) => a.id === shown.id);
  const agent = AGENTS[(shown.agent in AGENTS ? shown.agent : 'notification') as AgentKey];
  const gone = approvals.isSuccess && !live;
  return (
    <View style={[styles.card, { borderColor: gone ? colors.line : agent.color }]} accessibilityLabel="Waiting for your OK">
      <View style={styles.head}>
        <View style={[styles.icon, { backgroundColor: agent.soft }]}>
          <Ionicons name={gone ? 'checkmark-done-outline' : 'shield-checkmark-outline'} size={14} color={agent.color} />
        </View>
        <Text style={styles.title}>{gone ? 'No longer waiting' : 'Waiting for your OK'}</Text>
      </View>
      <Text style={styles.rowText}>{(live ?? shown).summary}</Text>
      {gone ? (
        <Pressable accessibilityRole="link" onPress={() => router.push('/approvals')}>
          <Text style={styles.rowSub}>Decided or expired. See Approvals ›</Text>
        </Pressable>
      ) : (
        <>
          <Text style={styles.rowSub}>Nothing happens until you approve.</Text>
          {decide.isError && <Text style={[styles.rowSub, { color: colors.danger }]}>{errorMessage(decide.error)}</Text>}
          <View style={styles.actions}>
            <Button label="Approve" disabled={!live || decide.isPending}
              onPress={() => live && decide.mutate({ approval: live, decision: 'approve' })} />
            <Button label="Reject" variant="secondary" disabled={!live || decide.isPending}
              onPress={() => live && decide.mutate({ approval: live, decision: 'reject' })} />
          </View>
        </>
      )}
    </View>
  );
}

export function ToolCard({ card }: { card: ChatCard }) {
  const kind = KINDS[card.kind];
  const agent = AGENTS[kind.agent];
  const { lines: rows, more, empty } = lines(card);
  // A change says what happened ("Task added", "Logged"); a look-up names what it shows.
  const title = typeof card.title === 'string' ? card.title : card.kind === 'documents' ? 'From your documents' : kind.title;
  const changed = typeof card.title === 'string';
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={`Open ${kind.title}`} onPress={() => router.push(kind.href)}
      style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.card, hovered && { borderColor: agent.color }]}>
      <View style={styles.head}>
        <View style={[styles.icon, { backgroundColor: agent.soft }]}>
          <Ionicons name={changed ? 'checkmark' : (kind.icon ?? agent.icon)} size={14} color={agent.color} />
        </View>
        <Text style={styles.title}>{title}</Text>
        <Ionicons name="chevron-forward" size={14} color={colors.muted} style={{ marginLeft: 'auto' }} />
      </View>
      {rows.length ? rows.slice(0, 5).map((l, i) => (
        <Pressable key={i} disabled={!l.url} onPress={() => openLink(l.url)} accessibilityRole={l.url ? 'link' : undefined}
          style={styles.row}>
          <Text style={[styles.rowText, !!l.url && { textDecorationLine: 'underline' }]} numberOfLines={2}>{l.text}</Text>
          {!!l.sub && <Text style={styles.rowSub} numberOfLines={1}>{l.sub}</Text>}
        </Pressable>
      )) : !!empty && <Text style={styles.rowSub}>{empty}</Text>}
      {!!more && more > 0 && <Text style={styles.rowSub}>+{more} more</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  working: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  workingText: { fontSize: 12, color: colors.muted },
  card: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, backgroundColor: colors.surface, padding: 10, gap: 6, maxWidth: 420 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  icon: { width: 24, height: 24, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 12, fontWeight: '600', color: colors.fg },
  row: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  rowText: { flex: 1, fontSize: 13, color: colors.body },
  rowSub: { fontSize: 11, color: colors.muted },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
});
