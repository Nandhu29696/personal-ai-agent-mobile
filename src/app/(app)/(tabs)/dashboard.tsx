import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { router, type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { AgentGrid } from '@/components/agent-grid';
import { AssistantBar } from '@/components/assistant-bar';
import { ProfileButton } from '@/components/profile-menu';
import { StatTile } from '@/components/stat-tile';
import { PagedList } from '@/components/pager';
import { Button, Card, Chip, go, IconButton, LoadError, Panel, Row, Screen, SectionTitle, Skeleton, text } from '@/components/ui';
import { VerifyEmailBanner } from '@/components/verify-banner';
import { useInTopNav } from '@/components/web-shell-shared';
import { errorMessage } from '@/core/api';
import { useAuth } from '@/core/auth-store';
import {
  formatAgo,
  formatDue,
  formatTime,
  formatTripDates,
  isAdmin,
  tripWhen,
  useAdminOverview,
  useAgenda,
  useApprovals,
  useBrief,
  useDecide,
  useEmailOverview,
  useForecast,
  useNewsFeed,
  usePlaces,
  useProposeReminder,
  useSetTaskDone,
  useTaskSummary,
  useTasks,
  useTrips,
  type Approval,
  type Task,
} from '@/core/queries';
import { greeting, useResponsive } from '@/core/responsive';
import { AGENTS, colors, radius, type AgentKey, type IconName } from '@/core/theme';
import { weatherIcon } from '@/core/weather-icons';
import { useOneAtATime } from '@/core/use-one-at-a-time';

// ---------- shared item card ----------

function ItemCard({ icon, iconColor, iconBg, title, meta, onOpen, openLabel, children }: {
  icon: IconName;
  iconColor: string;
  iconBg: string;
  title: string;
  meta?: string;
  onOpen?: () => void;
  openLabel?: string;
  children?: ReactNode;
}) {
  return (
    <Card style={styles.item}>
      <View style={styles.itemBody}>
        <View style={styles.itemTop}>
          <View style={[styles.itemIcon, { backgroundColor: iconBg }]}>
            <Ionicons name={icon} size={22} color={iconColor} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.itemTitle} numberOfLines={2}>{title}</Text>
            {!!meta && <Text style={styles.itemMeta} numberOfLines={1}>{meta}</Text>}
          </View>
          {onOpen && <IconButton label={openLabel ?? `Open ${title}`} onPress={onOpen} />}
        </View>
        {children && <View style={styles.chips}>{children}</View>}
      </View>
    </Card>
  );
}

function Empty({ icon, title, body }: { icon: IconName; title: string; body: string }) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}><Ionicons name={icon} size={24} color={colors.accent} /></View>
      <Text style={text.strong}>{title}</Text>
      <Text style={[text.muted, { textAlign: 'center' }]}>{body}</Text>
    </View>
  );
}

// ---------- Actions ----------

function TaskItem({ task }: { task: Task }) {
  const done = useSetTaskDone();
  const remind = useProposeReminder();
  const agent = (task.source_agent in AGENTS ? task.source_agent : 'task') as AgentKey;
  const overdue = !!task.due_at && new Date(task.due_at) < new Date();
  const meta = [task.due_at ? (overdue ? `Overdue · ${formatDue(task.due_at)}` : formatDue(task.due_at)) : 'No date',
    agent !== 'task' ? `from ${AGENTS[agent].short}` : null, task.priority === 'high' ? 'High priority' : null]
    .filter(Boolean).join(' · ');
  return (
    <ItemCard icon={AGENTS[agent].icon} iconColor={overdue ? colors.danger : AGENTS[agent].color}
      iconBg={overdue ? colors.dangerSoft : AGENTS[agent].soft} title={task.title} meta={meta}
      onOpen={go('/tasks')} openLabel={`Open tasks: ${task.title}`}>
      <Chip label="Mark as complete" icon="checkmark" disabled={done.isPending}
        onPress={() => done.mutate({ id: task.id, done: true })} />
      {remind.isSuccess ? (
        <Chip label="Reminder sent for approval" icon="time-outline" tone="accent" onPress={go('/approvals')} />
      ) : (
        <Chip label="Remind me" icon="notifications-outline" disabled={remind.isPending}
          onPress={() => remind.mutate({ taskId: task.id })} />
      )}
    </ItemCard>
  );
}

function ApprovalItem({ approval }: { approval: Approval }) {
  const decide = useOneAtATime(useDecide());
  const agent = (approval.agent in AGENTS ? approval.agent : 'notification') as AgentKey;
  return (
    <ItemCard icon="shield-checkmark-outline" iconColor={colors.warn} iconBg={colors.warnSoft}
      title={approval.summary} meta={`${AGENTS[agent].title} · waiting for your OK`}
      onOpen={go('/approvals')} openLabel="Open approvals">
      <Chip label="Approve" icon="checkmark" tone="accent" disabled={decide.isPending}
        onPress={() => decide.mutate({ approval, decision: 'approve' })} />
      <Chip label="Reject" icon="close" disabled={decide.isPending}
        onPress={() => decide.mutate({ approval, decision: 'reject' })} />
    </ItemCard>
  );
}

function ActionsPanel({ style }: { style?: StyleProp<ViewStyle> }) {
  const today = useTasks('today');
  const overdue = useTasks('overdue');
  const approvals = useApprovals();
  const tasks = [...(overdue.data ?? []), ...(today.data ?? [])].filter((t) => t.status === 'open');
  const waiting = approvals.data ?? [];
  const count = tasks.length + waiting.length;
  const loading = today.isLoading || overdue.isLoading || approvals.isLoading;
  const failed = [today, overdue, approvals].find((q) => q.isError);
  const shownApprovals = waiting.slice(0, 2);

  return (
    <Panel style={style} title="Actions"
      subtitle={loading ? 'Loading…' : failed ? 'Couldn’t load' : count ? `${count} ${count === 1 ? 'thing' : 'things'} to do` : 'All clear'}
      actions={<>
        <IconButton icon="add" label="Add a task" tone="surface" onPress={go('/tasks')} />
        <IconButton label="Open tasks" tone="surface" onPress={go('/tasks')} />
      </>}>
      {loading ? <Skeleton rows={3} height={48} /> : failed ? (
        <LoadError what="your tasks" error={failed.error}
          onRetry={() => { void today.refetch(); void overdue.refetch(); void approvals.refetch(); }} />
      ) : count === 0 ? (
        <Empty icon="checkmark-done-outline" title="You’re all clear" body="Nothing due or waiting for you. Add a task, or ask for help above." />
      ) : (
        <>
          {shownApprovals.map((a) => <ApprovalItem key={a.id} approval={a} />)}
          {tasks.slice(0, 4 - shownApprovals.length).map((t) => <TaskItem key={t.id} task={t} />)}
        </>
      )}
      <View style={styles.chips}>
        <Chip label="View all" icon="list-outline" onPress={go('/tasks')} />
        <Chip label="Morning brief" icon="sparkles-outline" onPress={go('/brief')} />
      </View>
    </Panel>
  );
}

// ---------- For you ----------

const TABS = ['Recent', 'News', 'Weather', 'Travel', 'Email'] as const;
type Tab = (typeof TABS)[number];

function ForYouPanel({ style }: { style?: StyleProp<ViewStyle> }) {
  const [tab, setTab] = useState<Tab>('Recent');
  const brief = useBrief();
  const news = useNewsFeed(null);
  const places = usePlaces();
  const forecast = useForecast(null, !!places.data?.length);
  const trips = useTrips();
  const email = useEmailOverview();
  const stories = news.data ?? [];
  const fc = forecast.data;
  const upcoming = (trips.data ?? []).filter((t) => t.state !== 'past');
  const e = email.data;
  const openStory = (url?: string) => (url ? () => { WebBrowser.openBrowserAsync(url); } : go('/news'));

  const weatherCard = !places.data?.length ? (
    <ItemCard icon="partly-sunny-outline" iconColor={AGENTS.weather.color} iconBg={AGENTS.weather.soft}
      title="Add a place for weather" meta="Forecasts and warnings for rain, wind, snow, ice, heat and air" onOpen={go('/weather')} />
  ) : fc ? (
    <ItemCard icon={weatherIcon(fc.current.weather_code, fc.current.is_day === false)} iconColor={AGENTS.weather.color} iconBg={AGENTS.weather.soft}
      title={`${Math.round(fc.current.temperature)}° · ${fc.current.summary} in ${fc.place.label}`}
      meta={(fc.warnings[0] ?? fc.climate?.find((w) => w.kind !== 'uv'))?.title ?? `Rain chance ${fc.current.rain_probability}% this hour`} onOpen={go('/weather')} />
  ) : null;

  const emailCard = e?.status === 'active' ? (
    <ItemCard icon="mail-outline" iconColor={AGENTS.email.color} iconBg={AGENTS.email.soft}
      title={`${e.counts.needs_reply} ${e.counts.needs_reply === 1 ? 'email needs' : 'emails need'} a reply`}
      meta={`${e.counts.bills} bills · ${e.counts.updates} updates this week`} onOpen={go('/email')} />
  ) : (
    <ItemCard icon="mail-outline" iconColor={AGENTS.email.color} iconBg={AGENTS.email.soft}
      title={e?.status === 'needs_reauth' ? 'Reconnect Gmail' : 'Connect Gmail'}
      meta="Sort, summarise and draft replies. It never sends." onOpen={go('/settings')} />
  );

  const tripCards = upcoming.length ? upcoming.slice(0, 3).map((t) => (
    <ItemCard key={t.id} icon="airplane-outline" iconColor={AGENTS.travel.color} iconBg={AGENTS.travel.soft}
      title={`${t.city} · ${tripWhen(t)}`} meta={formatTripDates(t.start_date, t.end_date)}
      onOpen={() => router.push(`/trip/${t.id}` as Href)} />
  )) : [
    <ItemCard key="plan" icon="airplane-outline" iconColor={AGENTS.travel.color} iconBg={AGENTS.travel.soft}
      title="Plan a trip" meta="Budget estimate, day plan, forecast and packing list" onOpen={go('/trip/new')} />,
  ];

  const newsCards = (n: number) => stories.slice(0, n).map((st) => (
    <ItemCard key={st.id} icon="newspaper-outline" iconColor={AGENTS.news.color} iconBg={AGENTS.news.soft}
      title={st.title} meta={`${st.sources[0]?.name ?? 'News'} · ${formatAgo(st.published_at)}`}
      onOpen={openStory(st.sources[0]?.url)} openLabel={`Read: ${st.title}`} />
  ));

  let body: ReactNode;
  if (tab === 'Recent') {
    body = (
      <>
        {brief.data && (
          <ItemCard icon="sparkles-outline" iconColor={colors.accentDark} iconBg={colors.accentSoft}
            title={brief.data.headline} meta={brief.data.sent ? 'Your morning brief' : 'Your brief so far today'} onOpen={go('/brief')} />
        )}
        {weatherCard}
        {newsCards(1)}
        {tripCards[0]}
      </>
    );
  } else if (tab === 'News') {
    body = news.isError ? <Text style={styles.error}>{errorMessage(news.error)}</Text>
      : stories.length ? newsCards(5) : <Empty icon="newspaper-outline" title="No stories right now" body="The news is fetched when you open it. Try again in a few minutes." />;
  } else if (tab === 'Weather') {
    body = (
      <>
        {weatherCard}
        {fc?.daily.slice(1, 4).map((d) => (
          <ItemCard key={d.date} icon={weatherIcon(d.weather_code)} iconColor={AGENTS.weather.color} iconBg={AGENTS.weather.soft}
            title={`${new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long' })} · ${d.summary}`}
            meta={`${Math.round(d.temp_max)}° / ${Math.round(d.temp_min)}° · ${d.precipitation_probability}% rain`} />
        ))}
      </>
    );
  } else if (tab === 'Travel') {
    body = <>{tripCards}</>;
  } else {
    body = emailCard;
  }

  return (
    <Panel style={style} title="For you" subtitle="What’s going on around you"
      actions={<IconButton label="Open your agents" tone="surface" onPress={go('/agents')} />}>
      <View style={styles.tabs} accessibilityRole="tablist">
        {TABS.map((t) => (
          <Pressable key={t} accessibilityRole="tab" accessibilityState={{ selected: tab === t }} onPress={() => setTab(t)}
            style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.tab, tab === t && styles.tabActive, hovered && tab !== t && { opacity: 0.7 }]}>
            <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>{t}</Text>
          </Pressable>
        ))}
      </View>
      {body}
    </Panel>
  );
}

// ---------- key numbers ----------

function KeyNumbers() {
  const summary = useTaskSummary();
  const approvals = useApprovals();
  const email = useEmailOverview();
  const trips = useTrips();
  const s = summary.data;
  const e = email.data;
  const next = trips.data?.find((t) => t.state !== 'past');
  const waiting = approvals.data?.length;
  return (
    <View style={styles.tiles}>
      <StatTile label="Tasks due" icon="checkbox-outline" onPress={go('/tasks')}
        value={s ? s.today_open + s.overdue : undefined}
        detail={s ? (s.overdue ? `${s.overdue} overdue` : `${s.today_done} done today`) : undefined}
        tone={s?.overdue ? 'danger' : 'default'} />
      <StatTile label="Waiting on you" icon="shield-checkmark-outline" onPress={go('/approvals')}
        value={waiting} detail={waiting ? 'Approvals' : waiting === 0 ? 'All clear' : undefined}
        tone={waiting ? 'warn' : 'default'} />
      <StatTile label="Important email" icon="mail-outline" onPress={go(e?.status === 'active' ? '/email' : '/settings')}
        value={e ? (e.status === 'active' ? e.counts.needs_reply : '–') : undefined}
        detail={e ? (e.status === 'active' ? `${e.counts.bills} bills this week` : 'Connect Gmail') : undefined} />
      <StatTile label="Next trip" icon="airplane-outline" tone="navy"
        onPress={next ? () => router.push(`/trip/${next.id}` as Href) : go('/trip/new')}
        value={trips.data ? (next?.city ?? 'None') : undefined}
        detail={trips.data ? (next ? tripWhen(next) : 'Plan one') : undefined} />
    </View>
  );
}

/** Admins see the state of the whole app at a glance, with a way into the admin panel. */
function AdminSummary() {
  const user = useAuth((s) => s.user);
  const admin = isAdmin(user);
  const overview = useAdminOverview(admin);
  if (!admin) return null;
  const o = overview.data;
  const problems = o?.health.filter((h) => h.state === 'warn' || h.state === 'down') ?? [];
  return (
    <Card style={styles.admin}>
      <View style={styles.adminIcon}><Ionicons name="shield-checkmark" size={22} color={colors.warn} /></View>
      <View style={{ flex: 1, gap: 2, minWidth: 180 }}>
        <Text style={text.strong}>Admin</Text>
        <Text style={text.muted} numberOfLines={2}>
          {o ? `${o.users} users · ${o.active_7d} active this week · ${o.new_users_7d} new · `
            + (problems.length ? `${problems.length} ${problems.length === 1 ? 'thing needs' : 'things need'} a look` : 'all systems OK')
            : overview.isError ? 'Couldn’t load the overview' : 'Loading…'}
        </Text>
      </View>
      <View style={{ flexDirection: 'row' }}>
        <Button label="Open admin" icon="arrow-forward" variant="secondary" onPress={go('/admin')} />
      </View>
    </Card>
  );
}

// ---------- screen ----------

export default function Dashboard() {
  const user = useAuth((s) => s.user);
  const { wide } = useResponsive();
  const inTopNav = useInTopNav();
  const agenda = useAgenda();
  const date = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  const firstName = (user?.display_name ?? '').split(' ')[0] || 'there';

  const schedule = [
    ...(agenda.data?.reminders ?? [])
      .filter((r) => new Date(r.remind_at).toDateString() === new Date().toDateString())
      .map((r) => ({ key: r.id, at: r.remind_at, title: r.title, note: 'Reminder' })),
    ...(agenda.data?.events ?? []).filter((ev) => !ev.all_day)
      .map((ev) => ({ key: `event-${ev.id}`, at: new Date(ev.start).toISOString(), title: ev.title, note: ev.location ? `Calendar · ${ev.location}` : 'Calendar' })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const calendar = agenda.data?.calendar_status;
  const connectCalendar = calendar === 'not_connected' || calendar === 'needs_reauth';

  return (
    <Screen>
      {!inTopNav && (
        <View style={styles.phoneTop}>
          <View style={{ flex: 1 }}><AssistantBar compact /></View>
          <ProfileButton size={48} />
        </View>
      )}

      <VerifyEmailBanner />

      <View style={[styles.hello, wide && { marginTop: 8, marginBottom: 8 }]}>
        <Text style={styles.date}>{date}</Text>
        <View style={styles.helloRow}>
          <Text style={[styles.greeting, wide && styles.greetingWide]}>{greeting()}, {firstName}</Text>
          {wide && (
            <View style={{ flexDirection: 'row' }}>
              <Button label="Open morning brief" icon="sparkles-outline" color={colors.fg} onPress={go('/brief')} />
            </View>
          )}
        </View>
      </View>

      <KeyNumbers />
      <AdminSummary />

      <View style={wide ? styles.panelsRow : styles.panelsColumn}>
        <ActionsPanel style={wide ? { flex: 1 } : undefined} />
        <ForYouPanel style={wide ? { flex: 1 } : undefined} />
      </View>

      {agenda.isError && !agenda.data ? (
        <>
          <SectionTitle>Today’s schedule</SectionTitle>
          <LoadError what="today’s schedule" error={agenda.error} onRetry={() => void agenda.refetch()} />
        </>
      ) : (schedule.length > 0 || connectCalendar) && (
        <>
          <SectionTitle>Today’s schedule</SectionTitle>
          {schedule.length > 0 && (
            <PagedList items={schedule} noun="items" render={(it, last) => (
              <Row key={it.key} last={last}>
                <Text style={styles.time}>{formatTime(it.at)}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={text.strong}>{it.title}</Text>
                  <Text style={text.muted}>{it.note}</Text>
                </View>
              </Row>
            )} />
          )}
          {connectCalendar && (
            <View style={{ flexDirection: 'row' }}>
              <Chip icon="calendar-outline" tone="accent" onPress={go('/settings')}
                label={calendar === 'needs_reauth' ? 'Reconnect Google Calendar' : 'Connect Google Calendar to see your events'} />
            </View>
          )}
        </>
      )}

      <View style={styles.sectionRow}>
        <SectionTitle>Your agents</SectionTitle>
        <Chip label="All agents" icon="grid-outline" onPress={go('/agents')} />
      </View>
      <AgentGrid />
    </Screen>
  );
}

const styles = StyleSheet.create({
  phoneTop: { flexDirection: 'row', alignItems: 'center', gap: 10, zIndex: 20 },
  hello: { gap: 4, marginTop: 4 },
  helloRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  admin: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, flexWrap: 'wrap' },
  adminIcon: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.warnSoft, alignItems: 'center', justifyContent: 'center' },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  date: { fontSize: 14, color: colors.muted },
  greeting: { fontSize: 30, fontWeight: '400', color: colors.fg, letterSpacing: -1, lineHeight: 36 },
  greetingWide: { fontSize: 43, lineHeight: 51, letterSpacing: -1.6 },
  panelsRow: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  panelsColumn: { gap: 18 },
  item: {},
  itemBody: { padding: 16, gap: 14 },
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  itemIcon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  itemTitle: { fontSize: 16, fontWeight: '500', color: colors.fg, letterSpacing: -0.2, lineHeight: 21 },
  itemMeta: { fontSize: 13, color: colors.body },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  tab: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: radius.pill },
  tabActive: { backgroundColor: colors.surface },
  tabText: { fontSize: 14, color: colors.body, fontWeight: '500' },
  tabTextActive: { color: colors.fg },
  empty: { alignItems: 'center', gap: 6, paddingVertical: 24, paddingHorizontal: 12 },
  emptyIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  time: { width: 54, fontSize: 12, color: colors.muted, fontVariant: ['tabular-nums'] },
  error: { color: colors.danger, fontSize: 12 },
});
