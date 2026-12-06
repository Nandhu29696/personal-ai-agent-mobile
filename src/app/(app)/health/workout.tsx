import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { PagedList } from '@/components/pager';
import { Button, Card, Row, Screen, SectionTitle, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import { HHMM, timeOf, useProposeWorkout, type WorkoutGoal, type WorkoutProposal } from '@/core/health';
import { toast } from '@/core/toast';
import { colors, radius } from '@/core/theme';

const GOALS: { key: WorkoutGoal; label: string; note: string }[] = [
  { key: 'general', label: 'Feel fitter', note: 'Walks, a bodyweight circuit and stretching' },
  { key: 'strength', label: 'Get stronger', note: 'Upper, lower and full-body sessions' },
  { key: 'endurance', label: 'Build stamina', note: 'Easy, interval and longer steady sessions' },
  { key: 'flexibility', label: 'Move better', note: 'Yoga, mobility and stretching' },
];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function Choice({ on, label, note, onPress }: { on: boolean; label: string; note?: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={onPress}
      style={[styles.choice, on && styles.choiceOn]}>
      <Text style={[text.strong, on && { color: colors.accentDark }]}>{label}</Text>
      {!!note && <Text style={text.muted}>{note}</Text>}
    </Pressable>
  );
}

function Proposed({ p }: { p: WorkoutProposal }) {
  return (
    <View style={{ gap: 12 }}>
      <Card style={{ padding: 18, gap: 10 }}>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Ionicons name="shield-checkmark-outline" size={20} color={colors.accentDark} />
          <Text style={[text.strong, { flex: 1 }]}>Waiting for your approval</Text>
        </View>
        <Text style={text.body}>{p.summary}. Nothing is added until you approve it.</Text>
        <View style={{ flexDirection: 'row' }}>
          <Button label="Open Approvals" icon="arrow-forward" onPress={() => router.push('/approvals')} />
        </View>
      </Card>
      <SectionTitle>Sessions</SectionTitle>
      <PagedList items={p.sessions} noun="sessions" render={(s, last) => (
        <Row key={s.due_at} last={last}>
          <Text style={[text.muted, { width: 110 }]}>
            {new Date(s.due_at).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}
          </Text>
          <Text style={[text.body, { flex: 1 }]}>{s.title}</Text>
          <Text style={text.muted}>{timeOf(s.due_at)} · {s.minutes} min</Text>
        </Row>
      )} />
    </View>
  );
}

export default function WorkoutPlan() {
  const propose = useProposeWorkout();
  const [goal, setGoal] = useState<WorkoutGoal>('general');
  const [days, setDays] = useState<number[]>([0, 2, 4]);
  const [time, setTime] = useState('18:00');
  const [minutes, setMinutes] = useState('30');
  const [weeks, setWeeks] = useState(4);
  const [proposal, setProposal] = useState<WorkoutProposal | null>(null);

  const submit = () => {
    if (!days.length) return toast.error('Pick at least one day');
    if (!HHMM.test(time)) return toast.error('Time is 24-hour, like 18:00');
    const m = Number(minutes);
    if (!(m >= 10 && m <= 120)) return toast.error('Minutes: 10 to 120');
    propose.mutate({ goal, days, time, minutes: m, weeks }, {
      onSuccess: setProposal,
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  return (
    <Screen width="form" back title="Workout plan" subtitle="Health Agent">
      {proposal ? <Proposed p={proposal} /> : (
        <View style={{ gap: 18 }}>
          <Text style={text.body}>
            Pick a goal and when you can train. I’ll build a simple plan and send it to Approvals; once you approve, the
            sessions appear in your tasks. If rain is forecast on a workout day, I’ll suggest an indoor session.
          </Text>
          <SectionTitle>Goal</SectionTitle>
          <View style={styles.grid} accessibilityRole="radiogroup">
            {GOALS.map((g) => <Choice key={g.key} on={goal === g.key} label={g.label} note={g.note} onPress={() => setGoal(g.key)} />)}
          </View>
          <SectionTitle>Days</SectionTitle>
          <View style={styles.days}>
            {DAYS.map((d, i) => {
              const on = days.includes(i);
              return (
                <Pressable key={d} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
                  onPress={() => setDays(on ? days.filter((x) => x !== i) : [...days, i].sort())}
                  style={[styles.day, on && styles.dayOn]}>
                  <Text style={[styles.dayText, on && { color: '#fff' }]}>{d}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.fields}>
            <View style={styles.field}>
              <Text style={styles.label}>Time</Text>
              <TextInput accessibilityLabel="Time" value={time} onChangeText={setTime} maxLength={5} placeholder="18:00"
                placeholderTextColor={colors.muted} style={styles.input} />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Minutes to start with</Text>
              <TextInput accessibilityLabel="Minutes" value={minutes} onChangeText={(v) => setMinutes(v.replace(/\D/g, ''))}
                keyboardType="number-pad" style={styles.input} />
            </View>
          </View>
          <SectionTitle>How many weeks</SectionTitle>
          <View style={styles.days}>
            {[2, 4, 6, 8].map((w) => (
              <Pressable key={w} accessibilityRole="radio" accessibilityState={{ checked: weeks === w }} onPress={() => setWeeks(w)}
                style={[styles.day, { width: 64 }, weeks === w && styles.dayOn]}>
                <Text style={[styles.dayText, weeks === w && { color: '#fff' }]}>{w}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={text.muted}>Sessions get 5 minutes longer each week, up to 15 extra. General fitness ideas, not medical advice: go at your own pace and stop if anything hurts.</Text>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
            <Button label={propose.isPending ? 'Building…' : 'Build plan'} icon="barbell-outline" disabled={propose.isPending} onPress={submit} />
          </View>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  choice: { flexGrow: 1, flexBasis: 220, padding: 14, gap: 4, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  choiceOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  day: { width: 52, height: 42, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  dayOn: { backgroundColor: colors.fg, borderColor: colors.fg },
  dayText: { fontSize: 13, fontWeight: '600', color: colors.body },
  fields: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  field: { flex: 1, minWidth: 140, gap: 6 },
  label: { fontSize: 12, fontWeight: '600', color: colors.body },
  input: { height: 46, borderRadius: radius.sm, borderWidth: 1, borderColor: '#d9deea', backgroundColor: colors.surface, paddingHorizontal: 14, fontSize: 14, color: colors.fg },
});
