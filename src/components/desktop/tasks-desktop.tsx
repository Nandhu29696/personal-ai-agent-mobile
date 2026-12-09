import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { PageTop, Pager, usePaged } from '@/components/pager';
import { StatTile } from '@/components/stat-tile';
import { Button, Card, Chip, Pill, Screen, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import {
  formatDue,
  fromCalendar,
  taskWhen,
  useBulkTasks,
  useCreateTask,
  useDeleteTask,
  useProposeReminder,
  useTaskSummary,
  useTasks,
  useUpdateTask,
  type Task,
  type TaskView,
} from '@/core/queries';
import { laterToday } from '@/core/due';
import { useResponsive, XL_MIN } from '@/core/responsive';
import { AGENTS, colors, radius, shadow, type AgentKey } from '@/core/theme';

/** Desktop web layout for Tasks: views | table | detail. The phone layout is in app/(app)/(tabs)/tasks.tsx. */

const VIEWS: { key: TaskView; label: string; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [
  { key: 'today', label: 'Today', icon: 'sunny-outline' },
  { key: 'overdue', label: 'Overdue', icon: 'alert-circle-outline' },
  { key: 'upcoming', label: 'Upcoming', icon: 'calendar-outline' },
  { key: 'someday', label: 'Someday', icon: 'albums-outline' },
  { key: 'done', label: 'Done', icon: 'checkmark-done-outline' },
];
const PRIORITIES: Task['priority'][] = ['high', 'normal', 'low'];
const CAL = { color: '#1a5fb4', soft: '#e3edfb' };
const PRIORITY_TONE: Record<Task['priority'], { color: string; bg: string; label: string }> = {
  high: { color: colors.danger, bg: colors.dangerSoft, label: 'High' },
  normal: { color: colors.body, bg: colors.chip, label: 'Normal' },
  low: { color: colors.muted, bg: colors.lineSoft, label: 'Low' },
};

function at(day: 'today' | 'tomorrow' | 'week', hour: number): string {
  const d = new Date();
  if (day === 'tomorrow') d.setDate(d.getDate() + 1);
  if (day === 'week') d.setDate(d.getDate() + 7);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}
/** Built when shown, so "later today" is still ahead of now (see laterToday). */
const dueChoices = (): { label: string; value: () => string | null }[] => [
  { label: laterToday().label, value: () => laterToday().at.toISOString() },
  { label: 'Tomorrow 9:00', value: () => at('tomorrow', 9) },
  { label: 'Next week', value: () => at('week', 9) },
  { label: 'No date', value: () => null },
];

const isTyping = () => {
  const el = (globalThis as { document?: Document }).document?.activeElement;
  return !!el && ['INPUT', 'TEXTAREA'].includes(el.tagName);
};

function Check({ on, onPress, label }: { on: boolean; onPress: () => void; label: string }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label}
      onPress={onPress} hitSlop={6} style={[styles.check, on && styles.checkOn]}>
      {on && <Ionicons name="checkmark" size={14} color="#fff" />}
    </Pressable>
  );
}

function QuickAdd({ inputRef }: { inputRef: React.RefObject<ComponentRef<typeof TextInput> | null> }) {
  const create = useCreateTask();
  const [title, setTitle] = useState('');
  const [due, setDue] = useState(0);
  const [priority, setPriority] = useState<Task['priority']>('normal');
  const [focused, setFocused] = useState(false);
  // Enter skips the disabled button, and two quick presses both come before isPending
  // updates: a ref is set at once, so the second press doesn't add the task twice.
  const adding = useRef(false);
  const add = () => {
    if (!title.trim() || adding.current) return;
    adding.current = true;
    create.mutate({ title: title.trim(), due_at: dueChoices()[due].value(), priority },
      { onSuccess: () => setTitle(''), onSettled: () => { adding.current = false; } });
  };
  return (
    <Card style={styles.quick}>
      <View style={styles.quickRow}>
        <View style={[styles.quickField, focused && styles.quickFieldFocused]}>
          <Ionicons name="add" size={20} color={focused ? colors.accent : colors.muted} />
          <TextInput ref={inputRef} value={title} onChangeText={setTitle} onSubmitEditing={add} placeholder="Add a task…"
            placeholderTextColor={colors.muted} style={styles.quickInput} accessibilityLabel="New task title"
            onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} />
          {!title && <View style={styles.kbd}><Text style={styles.kbdText}>N</Text></View>}
        </View>
        <View style={styles.addBtn}>
          <Button label={create.isPending ? 'Adding…' : 'Add task'} icon="add" disabled={!title.trim() || create.isPending} onPress={add} />
        </View>
      </View>
      <View style={styles.quickOptions}>
        <Text style={styles.optLabel}>Due</Text>
        {dueChoices().map((d, i) => (
          <Chip key={d.label} label={d.label} icon={due === i ? 'checkmark' : undefined} tone={due === i ? 'accent' : 'default'} selected={due === i} onPress={() => setDue(i)} />
        ))}
        <View style={styles.sep} />
        <Text style={styles.optLabel}>Priority</Text>
        {PRIORITIES.map((p) => (
          <Chip key={p} label={PRIORITY_TONE[p].label} icon={priority === p ? 'checkmark' : undefined} tone={priority === p ? 'accent' : 'default'} selected={priority === p} onPress={() => setPriority(p)} />
        ))}
      </View>
      {create.isError && <Text style={styles.error}>{errorMessage(create.error)}</Text>}
    </Card>
  );
}

function Detail({ task, onClose, onChanged }: { task: Task; onClose: () => void; onChanged: (t: Task) => void }) {
  const updateTask = useUpdateTask();
  // Each change hands back the saved task, so the panel stays open (and up to date) even
  // when the change moves the task out of the list on screen (completed, or a new due date).
  const update = { ...updateTask, mutate: (v: Parameters<typeof updateTask.mutate>[0]) => updateTask.mutate(v, { onSuccess: onChanged }) };
  const remove = useDeleteTask();
  const remind = useProposeReminder();
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes ?? '');
  const cal = fromCalendar(task);
  const dirty = title.trim() !== task.title || notes !== (task.notes ?? '');
  const done = task.status === 'done';

  return (
    <Card style={styles.detail}>
      <View style={styles.detailHead}>
        <Text style={styles.detailLabel}>Task</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close task" onPress={onClose} hitSlop={8}>
          <Ionicons name="close" size={22} color={colors.fg} />
        </Pressable>
      </View>
      {cal ? (
        <>
          <Text style={styles.detailTitle}>{task.title}</Text>
          <Text style={text.body}>{taskWhen(task)}{task.location ? `
${task.location}` : ''}</Text>
          <View style={styles.calNote}>
            <Ionicons name="calendar-outline" size={16} color={CAL.color} />
            <Text style={[text.muted, { flex: 1 }]}>From Google Calendar. Change or cancel it there and this task follows.</Text>
          </View>
        </>
      ) : (
      <TextInput value={title} onChangeText={setTitle} style={styles.detailTitle} accessibilityLabel="Task title" multiline />
      )}
      <TextInput value={notes} onChangeText={setNotes} placeholder="Notes" placeholderTextColor={colors.muted}
        style={styles.notes} multiline accessibilityLabel="Task notes" />
      {dirty && (
        <Button label={update.isPending ? 'Saving…' : 'Save changes'} disabled={!title.trim() || update.isPending}
          onPress={() => update.mutate({ id: task.id, title: title.trim(), notes: notes || null })} />
      )}

      {!cal && (
        <>
          <Text style={styles.detailLabel}>Due · {task.due_at ? formatDue(task.due_at) : 'no date'}</Text>
          <View style={styles.wrap}>
            {dueChoices().map((d) => (
              <Chip key={d.label} label={d.label} onPress={() => update.mutate({ id: task.id, due_at: d.value() })} />
            ))}
          </View>
        </>
      )}
      <Text style={styles.detailLabel}>Priority</Text>
      <View style={styles.wrap}>
        {PRIORITIES.map((p) => (
          <Chip key={p} label={PRIORITY_TONE[p].label} tone={task.priority === p ? 'accent' : 'default'} selected={task.priority === p}
            icon={task.priority === p ? 'checkmark' : undefined} onPress={() => update.mutate({ id: task.id, priority: p })} />
        ))}
      </View>

      <View style={styles.detailActions}>
        <Chip label={done ? 'Mark as open' : 'Mark as complete'} icon={done ? 'refresh' : 'checkmark'} tone="accent"
          onPress={() => update.mutate({ id: task.id, done: !done })} />
        {!done && (remind.isSuccess
          ? <Chip label="Reminder sent for approval" icon="time-outline" onPress={() => router.push('/approvals')} />
          : <Chip label="Remind me" icon="notifications-outline" disabled={remind.isPending} onPress={() => remind.mutate({ taskId: task.id })} />)}
        <Chip label="Delete" icon="trash-outline" tone="danger" onPress={() => {
          if (globalThis.confirm?.(`Delete “${task.title}”?`)) remove.mutate(task.id, { onSuccess: onClose });
        }} />
      </View>
      {(update.error || remove.error || remind.error) && (
        <Text style={styles.error}>{errorMessage(update.error ?? remove.error ?? remind.error)}</Text>
      )}
      {!cal && (
        <Text style={text.muted}>
          {AGENTS[(task.source_agent in AGENTS ? task.source_agent : 'task') as AgentKey].title}
          {task.source_agent === 'user' ? ' · added by you' : ''}
        </Text>
      )}
    </Card>
  );
}

export function TasksDesktop() {
  const params = useLocalSearchParams<{ view?: string; task?: string }>();
  const view = (VIEWS.some((v) => v.key === params.view) ? params.view : 'today') as TaskView;
  const tasks = useTasks(view);
  const summary = useTaskSummary();
  const bulk = useBulkTasks();
  const update = useUpdateTask();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const rows = useMemo(() => tasks.data ?? [], [tasks.data]);
  // The open task: from this list, else the last saved copy (a change can move it out of
  // this view; the panel shouldn't vanish while you're working on it).
  const [kept, setKept] = useState<Task | null>(null);
  const listed = rows.find((t) => t.id === params.task) ?? null;
  if (listed && listed !== kept) setKept(listed);
  const open = listed ?? (params.task && kept?.id === params.task ? kept : null);
  // Fit the table to the window: drop the less important columns before anything is cut off.
  const { width } = useResponsive();
  const cols = {
    from: !open && width >= 1100,
    due: !open || width >= 1100,
    priority: !open || width >= 1440,
    narrowDue: !!open || width < XL_MIN,
  };
  const narrow = width < 1100;
  const s = summary.data;
  const counts: Partial<Record<TaskView, number>> = s ? {
    today: s.today_open, overdue: s.overdue, upcoming: s.upcoming, someday: s.someday, done: s.today_done,
  } : {};

  const setView = (v: TaskView) => { setSelected(new Set()); router.setParams({ view: v, task: undefined }); };
  const openTask = (id?: string) => router.setParams({ task: id });
  const toggle = (id: string) => setSelected((cur) => {
    const next = new Set(cur);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const paged = usePaged(rows, undefined, view);
  const pageRows = paged.shown;
  // "Select all" picks the rows on this page.
  const allOn = pageRows.length > 0 && pageRows.every((t) => selected.has(t.id));

  useEffect(() => {
    const doc = (globalThis as { document?: Document }).document;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'n' && !e.ctrlKey && !e.metaKey && !isTyping()) { e.preventDefault(); input.current?.focus(); }
      if (e.key === 'Escape' && !isTyping()) router.setParams({ task: undefined });
    };
    doc?.addEventListener('keydown', onKey);
    return () => doc?.removeEventListener('keydown', onKey);
  }, []);

  return (
    <Screen width="full" title="Tasks" subtitle={s ? `${s.today_open} due today · ${s.overdue} overdue · ${s.upcoming} upcoming` : undefined}>
      <View style={styles.tiles}>
        <StatTile label="Due today" icon="sunny-outline" value={s?.today_open} detail={s ? `${s.today_done} done today` : undefined}
          tone={view === 'today' ? 'accent' : 'default'} onPress={() => setView('today')} />
        <StatTile label="Overdue" icon="alert-circle-outline" value={s?.overdue} detail={s?.overdue ? 'Needs attention' : 'All caught up'}
          tone={s?.overdue ? 'danger' : 'default'} onPress={() => setView('overdue')} />
        <StatTile label="Upcoming" icon="calendar-outline" value={s?.upcoming} detail="Next 7 days and later" onPress={() => setView('upcoming')} />
        <StatTile label="Someday" icon="albums-outline" value={s?.someday} detail="No date yet" onPress={() => setView('someday')} />
      </View>

      <View style={styles.layout}>
        <View style={[styles.side, narrow && styles.sideNarrow]}>
          <View accessibilityRole="tablist" accessibilityLabel="Task views" style={{ gap: 4 }}>
          {VIEWS.map((v) => {
            const active = v.key === view;
            return (
              <Pressable key={v.key} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => setView(v.key)}
                style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.sideItem, active && styles.sideActive, hovered && !active && styles.sideHover]}>
                <Ionicons name={v.icon} size={18} color={v.key === 'overdue' && counts.overdue ? colors.danger : active ? colors.fg : colors.body} />
                <Text style={[styles.sideText, active && { color: colors.fg, fontWeight: '600' }]}>{v.label}</Text>
                {counts[v.key] !== undefined && (
                  <View style={[styles.sideCount, v.key === 'overdue' && !!counts.overdue && styles.sideCountDanger, active && styles.sideCountActive]}>
                    <Text style={[styles.sideCountText, v.key === 'overdue' && !!counts.overdue && { color: colors.danger }]}>{counts[v.key]}</Text>
                  </View>
                )}
              </Pressable>
            );
          })}
          </View>
          <Pressable accessibilityRole="link" onPress={() => router.push('/calendar')}
            style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.sideItem, styles.sideLink, hovered && styles.sideHover]}>
            <Ionicons name="calendar-number-outline" size={18} color={colors.body} />
            <Text style={styles.sideText}>Calendar</Text>
            <Ionicons name="arrow-forward" size={15} color={colors.muted} style={{ transform: [{ rotate: '-45deg' }] }} />
          </Pressable>
        </View>

        <View style={styles.main}>
          <QuickAdd inputRef={input} />

          {selected.size > 0 && (
            <View style={styles.bulk}>
              <Text style={styles.bulkText}>{selected.size} selected</Text>
              {view !== 'done' && (
                <Chip label="Mark complete" icon="checkmark" tone="accent" disabled={bulk.isPending}
                  onPress={() => bulk.mutate({ ids: [...selected], action: 'done' }, { onSettled: () => setSelected(new Set()) })} />
              )}
              <Chip label="Delete" icon="trash-outline" tone="danger" disabled={bulk.isPending} onPress={() => {
                if (globalThis.confirm?.(`Delete ${selected.size} task${selected.size > 1 ? 's' : ''}?`)) {
                  if (params.task && selected.has(params.task)) openTask(undefined);
                  bulk.mutate({ ids: [...selected], action: 'delete' }, { onSettled: () => setSelected(new Set()) });
                }
              }} />
              <Chip label="Clear" onPress={() => setSelected(new Set())} />
            </View>
          )}

          <Card>
            <PageTop paged={paged} />
            <View style={styles.tableHead}>
              <Text style={styles.tableTitle}>{VIEWS.find((v) => v.key === view)?.label}</Text>
              <Text style={text.muted}>{tasks.data ? `${rows.length} ${rows.length === 1 ? 'task' : 'tasks'}` : ''}</Text>
            </View>
            <View style={[styles.tr, styles.th]}>
              <Check on={allOn} label="Select all" onPress={() => setSelected(allOn ? new Set() : new Set(pageRows.map((t) => t.id)))} />
              <Text style={[styles.thText, { flex: 1 }]}>Task</Text>
              {cols.due && <Text style={[styles.thText, styles.colDue, cols.narrowDue && styles.colDueNarrow]}>Due</Text>}
              {cols.priority && <Text style={[styles.thText, styles.colPri]}>Priority</Text>}
              {cols.from && <Text style={[styles.thText, styles.colFrom]}>From</Text>}
              <View style={styles.colAct} />
            </View>
            {tasks.isLoading ? (
              <View style={styles.emptyRow}><ActivityIndicator color={colors.accent} /></View>
            ) : tasks.isError ? (
              <View style={styles.emptyRow}><Text style={styles.error}>{errorMessage(tasks.error)}</Text></View>
            ) : !rows.length ? (
              <View style={styles.emptyRow}>
                <Ionicons name="checkmark-done-outline" size={28} color={colors.accent} />
                <Text style={text.strong}>{view === 'done' ? 'Nothing completed yet' : 'Nothing here'}</Text>
                <Text style={text.muted}>{view === 'done' ? 'Completed tasks show up here.' : 'Add a task above, or press N.'}</Text>
              </View>
            ) : pageRows.map((t) => {
              const overdue = t.status === 'open' && !!t.due_at && new Date(t.due_at) < new Date();
              const agent = (t.source_agent in AGENTS ? t.source_agent : 'task') as AgentKey;
              const isOpen = open?.id === t.id;
              return (
                // The row itself is not a button (it holds three real ones: select, open and complete);
                // clicking its empty space still opens the task.
                <Pressable key={t.id} onPress={() => openTask(isOpen ? undefined : t.id)} focusable={false}
                  style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.tr, styles.row,
                    { borderLeftColor: t.priority === 'high' && t.status === 'open' ? colors.danger : 'transparent' },
                    (hovered || isOpen) && styles.rowHover, isOpen && styles.rowOpen]}>
                  <Check on={selected.has(t.id)} label={`Select ${t.title}`} onPress={() => toggle(t.id)} />
                  <View style={{ flex: 1, gap: 2, minWidth: 140 }}>
                    <Pressable accessibilityRole="button" accessibilityLabel={isOpen ? `Close ${t.title}` : `Open ${t.title}`}
                      accessibilityState={{ expanded: isOpen }} onPress={() => openTask(isOpen ? undefined : t.id)}>
                      <Text style={[styles.title, t.status === 'done' && styles.doneText]} numberOfLines={1}>{t.title}</Text>
                    </Pressable>
                    {fromCalendar(t) ? (
                      !!t.location && <Text style={text.muted} numberOfLines={1}>{t.location}</Text>
                    ) : !!t.notes && <Text style={text.muted} numberOfLines={1}>{t.notes}</Text>}
                  </View>
                  {cols.due && <View style={[styles.colDue, cols.narrowDue && styles.colDueNarrow]}>
                    {overdue ? (
                      <View style={styles.overdue}>
                        <Ionicons name="alert-circle" size={13} color={colors.danger} />
                        <Text style={styles.overdueText} numberOfLines={1}>{taskWhen(t)}</Text>
                      </View>
                    ) : <Text style={styles.cell} numberOfLines={1}>{t.due_at ? taskWhen(t) : '—'}</Text>}
                  </View>}
                  {cols.priority && <View style={styles.colPri}>
                    <Pill label={PRIORITY_TONE[t.priority].label} color={PRIORITY_TONE[t.priority].color} bg={PRIORITY_TONE[t.priority].bg} />
                  </View>}
                  {cols.from && (
                    <View style={[styles.colFrom, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
                      <View style={[styles.fromIcon, { backgroundColor: fromCalendar(t) ? CAL.soft : AGENTS[agent].soft }]}>
                        <Ionicons name={fromCalendar(t) ? 'calendar-outline' : AGENTS[agent].icon} size={13}
                          color={fromCalendar(t) ? CAL.color : AGENTS[agent].color} />
                      </View>
                      <Text style={styles.cell} numberOfLines={1}>
                        {fromCalendar(t) ? 'Calendar' : t.source_agent === 'user' ? 'You' : AGENTS[agent].short}
                      </Text>
                    </View>
                  )}
                  <View style={styles.colAct}>
                    <Pressable accessibilityRole="button" accessibilityLabel={t.status === 'done' ? `Reopen ${t.title}` : `Complete ${t.title}`}
                      onPress={() => update.mutate({ id: t.id, done: t.status !== 'done' }, { onSuccess: (saved) => { if (saved.id === params.task) setKept(saved); } })} hitSlop={6}
                      style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.rowBtn, hovered && { backgroundColor: colors.accentSoft }]}>
                      <Ionicons name={t.status === 'done' ? 'arrow-undo-outline' : 'checkmark'} size={17} color={colors.accentDark} />
                    </Pressable>
                  </View>
                </Pressable>
              );
            })}
            <Pager paged={paged} noun="tasks" />
          </Card>
        </View>

        {open && <View style={[styles.detailCol, width < XL_MIN && styles.detailColNarrow]}><Detail key={open.id} task={open} onClose={() => openTask(undefined)} onChanged={setKept} /></View>}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  layout: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  side: { width: 210, gap: 4 },
  sideNarrow: { width: 176 },
  sideItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 11, borderRadius: radius.md },
  sideActive: { backgroundColor: colors.surface, ...shadow.card },
  sideHover: { backgroundColor: 'rgba(255,255,255,0.55)' },
  sideLink: { marginTop: 8, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.8)', borderRadius: 0, paddingTop: 14 },
  calNote: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', padding: 10, borderRadius: radius.sm, backgroundColor: CAL.soft },
  sideText: { flex: 1, fontSize: 14, color: colors.body },
  sideCount: { minWidth: 26, paddingHorizontal: 7, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.7)', alignItems: 'center' },
  sideCountActive: { backgroundColor: colors.chip },
  sideCountDanger: { backgroundColor: colors.dangerSoft },
  sideCountText: { fontSize: 11, fontWeight: '600', color: colors.body, fontVariant: ['tabular-nums'] },
  main: { flex: 1, gap: 14, minWidth: 0 },
  quick: { padding: 16, gap: 14 },
  quickRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  quickField: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 16, borderRadius: radius.pill, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
  quickFieldFocused: { borderColor: colors.accent, backgroundColor: colors.surface },
  quickInput: { flex: 1, fontSize: 15, color: colors.fg, paddingVertical: 10, outlineStyle: 'none' } as object,
  kbd: { borderWidth: 1, borderColor: '#c9cfdc', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 1 },
  kbdText: { fontSize: 11, color: colors.muted, fontWeight: '600' },
  addBtn: { width: 150, flexDirection: 'row' },
  quickOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  optLabel: { fontSize: 11, fontWeight: '600', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6, marginRight: 2 },
  sep: { width: 1, height: 24, backgroundColor: colors.line, marginHorizontal: 4 },
  bulk: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, paddingLeft: 16, borderRadius: radius.pill, backgroundColor: colors.surface },
  bulkText: { fontSize: 13, fontWeight: '600', color: colors.fg, marginRight: 6 },
  tableHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12 },
  tableTitle: { fontSize: 19, fontWeight: '600', color: colors.fg, letterSpacing: -0.3 },
  tr: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, borderLeftWidth: 3, borderLeftColor: 'transparent' },
  th: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.lineSoft, backgroundColor: 'rgba(242,244,249,0.6)' },
  thText: { fontSize: 11, fontWeight: '600', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  row: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.lineSoft },
  overdue: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.dangerSoft },
  overdueText: { fontSize: 12, fontWeight: '600', color: colors.danger },
  fromIcon: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  rowHover: { backgroundColor: colors.bg },
  rowOpen: { backgroundColor: colors.accentSoft },
  title: { fontSize: 14, fontWeight: '500', color: colors.fg },
  doneText: { color: colors.muted, textDecorationLine: 'line-through' },
  cell: { fontSize: 13, color: colors.body },
  colDue: { width: 225 },
  colDueNarrow: { width: 150 },
  colPri: { width: 84 },
  colFrom: { width: 96 },
  colAct: { width: 36, alignItems: 'flex-end' },
  rowBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  check: { width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, borderColor: '#b9c0cc', alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  emptyRow: { alignItems: 'center', gap: 6, paddingVertical: 36 },
  detailCol: { width: 340 },
  detailColNarrow: { width: 300 },
  detail: { padding: 18, gap: 12 },
  detailHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  detailLabel: { fontSize: 11, fontWeight: '600', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  detailTitle: { fontSize: 19, fontWeight: '600', color: colors.fg, padding: 0 },
  notes: { minHeight: 90, fontSize: 14, lineHeight: 21, color: colors.body, backgroundColor: colors.bg, borderRadius: radius.sm, padding: 12, textAlignVertical: 'top' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  detailActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  error: { color: colors.danger, fontSize: 12 },
});
