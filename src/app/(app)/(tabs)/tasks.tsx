import { Ionicons } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { PageTop, Pager, usePaged } from '@/components/pager';
import { Card, Pill, Row, Screen, SectionTitle, go, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import {
  fromCalendar,
  taskWhen,
  useApprovals,
  useCreateTask,
  useProposeReminder,
  useSetTaskDone,
  useTasks,
  type Task,
  type TaskView,
} from '@/core/queries';
import { TasksDesktop } from '@/components/desktop/tasks-desktop';
import { laterToday } from '@/core/due';
import { useResponsive } from '@/core/responsive';
import { AGENTS, colors, type AgentKey } from '@/core/theme';

const VIEWS: { key: TaskView; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'someday', label: 'Someday' },
  { key: 'done', label: 'Done' },
];

type DueChoice = 'today' | 'tomorrow' | 'none';

function dueFor(choice: DueChoice): string | null {
  if (choice === 'none') return null;
  if (choice === 'today') return laterToday().at.toISOString();
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return d.toISOString();
}

function remindOptions(task: Task): { label: string; at?: string }[] {
  const tomorrow9 = new Date();
  tomorrow9.setDate(tomorrow9.getDate() + 1);
  tomorrow9.setHours(9, 0, 0, 0);
  const options: { label: string; at?: string }[] = [
    { label: task.due_at ? '1 hour before' : 'In 1 hour' }, // server default
    { label: 'Tomorrow 9:00', at: tomorrow9.toISOString() },
  ];
  if (__DEV__) options.push({ label: 'In 1 min (test)', at: new Date(Date.now() + 60_000).toISOString() });
  return options;
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress}
      style={[styles.chip, active && styles.chipActive]}>
      <Text style={[styles.chipText, active && { color: '#fff' }]}>{label}</Text>
    </Pressable>
  );
}

function TaskRow({ task, last }: { task: Task; last: boolean }) {
  const setDone = useSetTaskDone();
  const propose = useProposeReminder();
  const [open, setOpen] = useState(false);
  const done = task.status === 'done';
  const source = task.source_agent in AGENTS ? AGENTS[task.source_agent as AgentKey] : null;

  return (
    <View style={!last && styles.divider}>
      <Row last>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: done }} accessibilityLabel={task.title}
          hitSlop={10} onPress={() => setDone.mutate({ id: task.id, done: !done })}>
          <Ionicons name={done ? 'checkbox' : 'square-outline'} size={24} color={done ? colors.accent : colors.muted} />
        </Pressable>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={[text.strong, done && styles.doneText]}>{task.title}</Text>
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <Text style={text.muted}>{taskWhen(task)}{task.priority === 'high' ? ' · High' : ''}</Text>
            {fromCalendar(task) ? <Pill label="Calendar" color="#1a5fb4" bg="#e3edfb" />
              : source && <Pill label={`from ${source.short}`} color={source.color} bg={source.soft} />}
          </View>
          {fromCalendar(task) && !!task.location && <Text style={text.muted} numberOfLines={1}>{task.location}</Text>}
        </View>
        {!done && (
          <Pressable accessibilityRole="button" accessibilityLabel={`Remind me about ${task.title}`}
            onPress={() => setOpen((o) => !o)} style={styles.bell}>
            <Ionicons name={open ? 'close' : 'notifications-outline'} size={20} color={colors.accentDark} />
          </Pressable>
        )}
      </Row>
      {open && (
        <View style={styles.remind}>
          {propose.isSuccess ? (
            <Pressable accessibilityRole="link" hitSlop={8} onPress={go('/approvals')}>
              <Text style={styles.sent}>Sent for your approval. Open approvals ›</Text>
            </Pressable>
          ) : (
            <>
              <Text style={text.muted}>Remind me:</Text>
              <View style={styles.chips}>
                {remindOptions(task).map((o) => (
                  <Chip key={o.label} label={o.label} active={false}
                    onPress={() => { if (!propose.isPending) propose.mutate({ taskId: task.id, remindAt: o.at }); }} />
                ))}
              </View>
              {propose.isError && <Text style={styles.error}>{errorMessage(propose.error)}</Text>}
            </>
          )}
        </View>
      )}
    </View>
  );
}

function TaskList({ tasks, empty }: { tasks: Task[]; empty: string }) {
  const paged = usePaged(tasks, 15);
  if (!tasks.length) return <Text style={[text.muted, { paddingVertical: 4 }]}>{empty}</Text>;
  return (
    <Card>
      <PageTop paged={paged} />
      {paged.shown.map((t, i) => <TaskRow key={t.id} task={t} last={i === paged.shown.length - 1 && paged.pages === 1} />)}
      <Pager paged={paged} noun="tasks" />
    </Card>
  );
}

export default function Tasks() {
  // Wide web windows get the desktop layout; phones and narrow windows keep this one.
  const { wide } = useResponsive();
  return wide ? <TasksDesktop /> : <TasksMobile />;
}

function TasksMobile() {
  const [view, setView] = useState<TaskView>('today');
  const [title, setTitle] = useState('');
  const [due, setDue] = useState<DueChoice>('today');
  const tasks = useTasks(view);
  const overdue = useTasks('overdue');
  const approvals = useApprovals();
  const create = useCreateTask();
  // Enter skips the disabled button, and two quick presses both come before isPending
  // updates: a ref is set at once, so the second press doesn't add the task twice.
  const adding = useRef(false);

  const add = () => {
    const trimmed = title.trim();
    if (!trimmed || adding.current) return;
    adding.current = true;
    create.mutate({ title: trimmed, due_at: dueFor(due) },
      { onSuccess: () => setTitle(''), onSettled: () => { adding.current = false; } });
  };
  const pending = approvals.data?.length ?? 0;

  return (
    <Screen title="Tasks">
      {pending > 0 && (
        <Pressable accessibilityRole="button" onPress={go('/approvals')} style={styles.banner}>
          <Ionicons name="shield-checkmark-outline" size={20} color="#5c4400" />
          <Text style={styles.bannerText}>{pending} {pending === 1 ? 'action needs' : 'actions need'} your OK</Text>
          <Ionicons name="chevron-forward" size={18} color="#5c4400" />
        </Pressable>
      )}

      <Card style={{ padding: 12, gap: 10 }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput value={title} onChangeText={setTitle} placeholder="Add a task" onSubmitEditing={add}
            returnKeyType="done" style={styles.input} placeholderTextColor={colors.muted} accessibilityLabel="New task title" />
          <Pressable accessibilityRole="button" accessibilityLabel="Add task" onPress={add} disabled={create.isPending}
            accessibilityState={{ disabled: !title.trim() || create.isPending, busy: create.isPending }}
            style={[styles.add, (!title.trim() || create.isPending) && { opacity: 0.5 }]}>
            {create.isPending ? <ActivityIndicator color="#fff" /> : <Ionicons name="add" size={24} color="#fff" />}
          </Pressable>
        </View>
        <View style={styles.chips}>
          <Chip label={laterToday().label} active={due === 'today'} onPress={() => setDue('today')} />
          <Chip label="Tomorrow 9:00" active={due === 'tomorrow'} onPress={() => setDue('tomorrow')} />
          <Chip label="No date" active={due === 'none'} onPress={() => setDue('none')} />
        </View>
        {create.isError && <Text style={styles.error}>{errorMessage(create.error)}</Text>}
      </Card>

      <View style={styles.chips}>
        {VIEWS.map((v) => <Chip key={v.key} label={v.label} active={view === v.key} onPress={() => setView(v.key)} />)}
        <Pressable accessibilityRole="link" onPress={go('/calendar')} style={styles.calLink}>
          <Ionicons name="calendar-number-outline" size={16} color="#1a5fb4" />
          <Text style={styles.calLinkText}>Calendar</Text>
        </Pressable>
      </View>

      {view === 'today' && !!overdue.data?.length && (
        <>
          <SectionTitle tone="danger">Overdue</SectionTitle>
          <TaskList tasks={overdue.data} empty="" />
        </>
      )}

      {tasks.isLoading ? (
        <ActivityIndicator color={colors.accent} />
      ) : tasks.isError ? (
        <Text style={styles.error}>{errorMessage(tasks.error)}</Text>
      ) : (
        <>
          {view === 'today' && <SectionTitle>Today</SectionTitle>}
          <TaskList tasks={tasks.data ?? []} empty={view === 'done' ? 'Nothing finished yet.' : 'Nothing here. Add a task above.'} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  calLink: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 12, borderRadius: 99, backgroundColor: '#e3edfb' },
  calLinkText: { fontSize: 13, fontWeight: '600', color: '#1a5fb4' },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.lineSoft },
  doneText: { textDecorationLine: 'line-through', color: colors.muted },
  bell: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentSoft },
  remind: { paddingHorizontal: 14, paddingBottom: 12, gap: 8 },
  sent: { color: colors.accentDark, fontWeight: '600', fontSize: 13 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 36, paddingHorizontal: 12, borderRadius: 99, justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  chipActive: { backgroundColor: colors.fg, borderColor: colors.fg },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.fg },
  input: { flex: 1, minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14, fontSize: 14, color: colors.fg, backgroundColor: colors.bg },
  add: { width: 46, height: 46, borderRadius: 12, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 14, backgroundColor: colors.warnSoft },
  bannerText: { flex: 1, fontSize: 14, fontWeight: '600', color: '#5c4400' },
  error: { color: colors.danger, fontSize: 12 },
});
