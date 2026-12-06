import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { PageTop, Pager, usePaged } from '@/components/pager';
import { Card, Chip, Screen, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import { useResponsive } from '@/core/responsive';
import {
  formatAgo,
  formatTime,
  fromCalendar,
  useCalendar,
  useCalendarSettings,
  useCalendarSync,
  type CalendarEvent,
  type Task,
} from '@/core/queries';
import { AGENTS, colors, radius } from '@/core/theme';

/** Month view of Google Calendar events and your own dated tasks. */

const EVENT = { color: '#1a5fb4', soft: '#e3edfb' };
const TASK = AGENTS.task;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

type Item = { key: string; kind: 'event' | 'task'; title: string; time: string; sort: number; place?: string | null; done?: boolean };

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** An all-day event's date ("2026-12-05") as a local date, not UTC midnight. */
const localDate = (s: string) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };

/** Monday on or before the 1st, for a 6-week grid. */
function gridStart(month: Date) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  return addDays(first, -((first.getDay() + 6) % 7));
}

function byDay(events: CalendarEvent[], tasks: Task[]): Map<string, Item[]> {
  const out = new Map<string, Item[]>();
  const put = (d: Date, item: Item) => {
    const k = dayKey(d);
    out.set(k, [...(out.get(k) ?? []), item]);
  };
  for (const e of events) {
    if (e.all_day) {
      // All-day events can span days; the end date is exclusive.
      const first = localDate(e.start);
      const end = e.end ? localDate(e.end) : addDays(first, 1);
      let d = first;
      do {
        put(d, { key: `${e.id}-${dayKey(d)}`, kind: 'event', title: e.title, time: 'All day', sort: 0, place: e.location });
        d = addDays(d, 1);
      } while (d < end);
    } else {
      const start = new Date(e.start);
      put(start, { key: e.id, kind: 'event', title: e.title, time: `${formatTime(e.start)}–${formatTime(e.end)}`,
        sort: start.getTime(), place: e.location });
    }
  }
  for (const t of tasks) {
    if (!t.due_at) continue;
    const due = new Date(t.due_at);
    // Calendar copies only come back when Google can't be read; show them as the events they are.
    const cal = fromCalendar(t);
    const time = cal && t.notes === 'All day' ? 'All day' : t.ends_at ? `${formatTime(t.due_at)}–${formatTime(t.ends_at)}` : formatTime(t.due_at);
    put(due, { key: t.id, kind: cal ? 'event' : 'task', title: t.title, time, sort: due.getTime(), place: t.location,
      done: !cal && t.status === 'done' });
  }
  for (const list of out.values()) list.sort((a, b) => a.sort - b.sort);
  return out;
}

function ItemRow({ item }: { item: Item }) {
  const tone = item.kind === 'event' ? EVENT : TASK;
  return (
    <View style={styles.item}>
      <View style={[styles.bar, { backgroundColor: tone.color }]} />
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={[text.strong, item.done && styles.done]} numberOfLines={2}>{item.title}</Text>
        <Text style={text.muted} numberOfLines={1}>
          {item.time}{item.place ? ` · ${item.place}` : ''}{item.kind === 'task' ? ' · Task' : ''}
        </Text>
      </View>
    </View>
  );
}

export default function CalendarScreen() {
  const { wide } = useResponsive();
  const today = new Date();
  const [month, setMonth] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [selected, setSelected] = useState(new Date(today.getFullYear(), today.getMonth(), today.getDate()));
  const start = useMemo(() => gridStart(month), [month]);
  const end = useMemo(() => addDays(start, 42), [start]);
  const cal = useCalendar(start, end);
  const sync = useCalendarSync();
  const settings = useCalendarSettings();
  const items = useMemo(() => byDay(cal.data?.events ?? [], cal.data?.tasks ?? []), [cal.data]);
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const status = cal.data?.status;
  const connected = status === 'connected';
  const dayItems = items.get(dayKey(selected)) ?? [];
  const dayPaged = usePaged(dayItems, undefined, dayKey(selected));

  const moveMonth = (n: number) => {
    const next = new Date(month.getFullYear(), month.getMonth() + n, 1);
    setMonth(next);
    // The day panel follows: today if it's in that month, otherwise the 1st. (Keeping the old
    // day would say "Nothing planned" for a day the new month's data doesn't cover.)
    const inMonth = today.getFullYear() === next.getFullYear() && today.getMonth() === next.getMonth();
    setSelected(inMonth ? new Date(today.getFullYear(), today.getMonth(), today.getDate()) : next);
  };
  const goToday = () => {
    setMonth(new Date(today.getFullYear(), today.getMonth(), 1));
    setSelected(new Date(today.getFullYear(), today.getMonth(), today.getDate()));
  };

  const dayPanel = (
    <Card style={styles.dayPanel}>
      <Text style={styles.dayTitle}>
        {selected.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
      </Text>
      <PageTop paged={dayPaged} />
      {dayItems.length ? dayPaged.shown.map((it) => <ItemRow key={it.key} item={it} />)
        : <Text style={text.muted}>Nothing planned.</Text>}
      <Pager paged={dayPaged} noun="items" style={{ paddingHorizontal: 0 }} />
    </Card>
  );

  return (
    <Screen title="Calendar" subtitle="Google Calendar and your tasks" width="full"
      right={connected ? (
        <Chip label={sync.isPending ? 'Syncing…' : 'Sync now'} icon="sync-outline" disabled={sync.isPending} onPress={() => sync.mutate()} />
      ) : undefined}>

      {status && !connected && (
        <Card style={styles.banner}>
          <Ionicons name="calendar-outline" size={22} color={EVENT.color} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={text.strong}>
              {status === 'needs_reauth' ? 'Reconnect Google Calendar' : status === 'error' ? 'Couldn’t read your calendar' : 'Connect Google Calendar'}
            </Text>
            <Text style={text.muted}>
              {status === 'error' ? 'Showing your tasks only. Try again in a minute.'
                : 'Your meetings and activities will appear here and in your tasks. Read-only: nothing in your calendar is changed.'}
            </Text>
          </View>
          {status !== 'error' && status !== 'not_configured' && (
            <Chip label={status === 'needs_reauth' ? 'Reconnect' : 'Connect'} tone="accent" onPress={() => router.push('/settings?section=connections')} />
          )}
        </Card>
      )}

      {connected && cal.data && (
        <View style={styles.syncRow}>
          <Switch value={cal.data.sync_to_tasks} disabled={settings.isPending}
            onValueChange={(v) => settings.mutate({ sync_to_tasks: v })}
            trackColor={{ true: colors.accent, false: colors.line }} accessibilityLabel="Add calendar events to my tasks" />
          <Text style={[text.body, { flex: 1 }]}>
            Add calendar events to my tasks
            <Text style={text.muted}>
              {cal.data.sync_to_tasks
                ? ` · next 30 days, checked every 15 min${cal.data.synced_at ? ` · last ${formatAgo(cal.data.synced_at)}` : ''}`
                : ' · off'}
            </Text>
          </Text>
        </View>
      )}

      <View style={[styles.layout, wide && styles.layoutWide]}>
        <Card style={styles.monthCard}>
          <View style={styles.monthHead}>
            <Text style={styles.monthTitle}>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text>
            {cal.isFetching && <ActivityIndicator color={colors.accent} />}
            <View style={{ flexDirection: 'row', gap: 6, marginLeft: 'auto' }}>
              <Chip label="Today" onPress={goToday} />
              <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => moveMonth(-1)} hitSlop={6} style={styles.arrow}>
                <Ionicons name="chevron-back" size={18} color={colors.fg} />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => moveMonth(1)} hitSlop={6} style={styles.arrow}>
                <Ionicons name="chevron-forward" size={18} color={colors.fg} />
              </Pressable>
            </View>
          </View>
          <View style={styles.week}>
            {WEEKDAYS.map((w) => <Text key={w} style={styles.weekday}>{wide ? w : w[0]}</Text>)}
          </View>
          <View style={styles.grid}>
            {days.map((d) => {
              const list = items.get(dayKey(d)) ?? [];
              const inMonth = d.getMonth() === month.getMonth();
              const isToday = dayKey(d) === dayKey(today);
              const isSel = dayKey(d) === dayKey(selected);
              return (
                <Pressable key={dayKey(d)} accessibilityRole="button"
                  accessibilityLabel={`${d.toDateString()}, ${list.length} item${list.length === 1 ? '' : 's'}`}
                  onPress={() => setSelected(d)}
                  style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [
                    styles.cell, wide ? styles.cellWide : styles.cellPhone, isSel && styles.cellSel, hovered && !isSel && styles.cellHover]}>
                  <View style={[styles.num, isToday && styles.numToday]}>
                    <Text style={[styles.numText, !inMonth && styles.faded, isToday && { color: '#fff' }]}>{d.getDate()}</Text>
                  </View>
                  {wide ? (
                    <>
                      {list.slice(0, 3).map((it) => {
                        const tone = it.kind === 'event' ? EVENT : TASK;
                        return (
                          <Text key={it.key} numberOfLines={1} style={[styles.chip, { backgroundColor: tone.soft, color: tone.color }, it.done && styles.done]}>
                            {it.time !== 'All day' ? `${it.time.split('–')[0]} ` : ''}{it.title}
                          </Text>
                        );
                      })}
                      {list.length > 3 && <Text style={styles.more}>+{list.length - 3} more</Text>}
                    </>
                  ) : (
                    <View style={styles.dots}>
                      {list.slice(0, 3).map((it) => (
                        <View key={it.key} style={[styles.dot, { backgroundColor: it.kind === 'event' ? EVENT.color : TASK.color }]} />
                      ))}
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
          <View style={styles.legend}>
            <View style={[styles.dot, { backgroundColor: EVENT.color }]} /><Text style={text.muted}>Calendar event</Text>
            <View style={[styles.dot, { backgroundColor: TASK.color, marginLeft: 10 }]} /><Text style={text.muted}>Your task</Text>
          </View>
          {cal.isError && <Text style={styles.error}>{errorMessage(cal.error)}</Text>}
        </Card>
        <View style={wide ? styles.side : undefined}>{dayPanel}</View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  syncRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  layout: { gap: 14 },
  layoutWide: { flexDirection: 'row', alignItems: 'flex-start' },
  monthCard: { flex: 1, padding: 14, gap: 8, minWidth: 0 },
  // Wraps on narrow phones: "September 2026" plus the buttons is wider than 320px allows.
  monthHead: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap', rowGap: 8 },
  monthTitle: { fontSize: 19, fontWeight: '600', color: colors.fg, letterSpacing: -0.3, flexShrink: 1 },
  arrow: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.chip },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontSize: 11, fontWeight: '600', color: colors.muted, textTransform: 'uppercase' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, padding: 4, gap: 2, borderRadius: radius.sm },
  cellWide: { minHeight: 96, borderTopWidth: 1, borderTopColor: colors.lineSoft, borderRadius: 0 },
  cellPhone: { minHeight: 50, alignItems: 'center' },
  cellSel: { backgroundColor: colors.accentSoft },
  cellHover: { backgroundColor: colors.bg },
  num: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  numToday: { backgroundColor: colors.accent },
  numText: { fontSize: 12, fontWeight: '600', color: colors.fg },
  faded: { color: '#b4bac6' },
  chip: { fontSize: 11, fontWeight: '600', paddingHorizontal: 5, paddingVertical: 2, borderRadius: 5, overflow: 'hidden' },
  more: { fontSize: 11, color: colors.muted, paddingHorizontal: 5 },
  dots: { flexDirection: 'row', gap: 3 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 4 },
  side: { width: 320 },
  dayPanel: { padding: 14, gap: 10 },
  dayTitle: { fontSize: 15, fontWeight: '600', color: colors.fg },
  item: { flexDirection: 'row', gap: 10 },
  bar: { width: 4, borderRadius: 2 },
  done: { textDecorationLine: 'line-through', opacity: 0.6 },
  error: { color: colors.danger, fontSize: 12 },
});
