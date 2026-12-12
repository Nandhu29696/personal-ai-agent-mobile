import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { DevicesCard, VitalsCard } from '@/components/health-devices';
import { PagedList } from '@/components/pager';
import { Button, Card, Pill, Row, Screen, SectionTitle, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import {
  HHMM,
  litres,
  minutesText,
  sleepWindow,
  timeOf,
  useAddLog,
  useHealthProfile,
  useLogDrafts,
  useParseHealthText,
  useStopSync,
  useSyncHealth,
  useHealthToday,
  useHealthWeek,
  useMarkDose,
  useUpdateHealthProfile,
  type Dose,
  type HealthDay,
  type HealthProfile,
  type HealthToday,
  type LogDraft,
  type MealSlot,
} from '@/core/health';
import {
  readRecent,
  requestSyncAccess,
  syncAvailability,
  SYNC_APP_NAME,
  SYNC_SOURCE,
  type SyncAvailability,
} from '@/core/health-sync';
import { DocumentsPanel } from '@/components/documents-panel';
import { useResponsive } from '@/core/responsive';
import { toast } from '@/core/toast';
import { confirmAction } from '@/core/confirm';
import { AGENTS, colors, radius, type IconName } from '@/core/theme';
import { useOneAtATime } from '@/core/use-one-at-a-time';

const ROSE = AGENTS.health.color;
const ROSE_SOFT = AGENTS.health.soft;
const BLUE = '#2a5a80';
const VIOLET = '#5d4291';
const AMBER = '#d9a441';
const AMBER_DARK = '#8a6214';

// ---- turning the agent on -------------------------------------------------------------

function Toggle({ label, note, value, onChange }: { label: string; note: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Row>
      <View style={{ flex: 1 }}>
        <Text style={text.strong}>{label}</Text>
        <Text style={text.muted}>{note}</Text>
      </View>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} trackColor={{ true: colors.accent }} />
    </Row>
  );
}

function NumberField({ label, value, onChange, suffix, wide }: {
  label: string; value: string; onChange: (v: string) => void; suffix: string; wide?: boolean;
}) {
  return (
    <View style={styles.goalField}>
      <Text style={text.muted}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
        <TextInput accessibilityLabel={label} value={value} onChangeText={(v) => onChange(v.replace(/,/g, '.').replace(/[^0-9.]/g, ''))}
          keyboardType="decimal-pad" style={[styles.goalInput, wide && { width: 72 }]} />
        <Text style={text.muted}>{suffix}</Text>
      </View>
    </View>
  );
}

function Goals({ initial, onSave, saving, cta, extra }: {
  initial: HealthProfile;
  onSave: (changes: Partial<HealthProfile>) => void;
  saving: boolean;
  cta: string;
  extra?: ReactNode;
}) {
  const [water, setWater] = useState(String(initial.water_goal_ml / 1000));
  const [sleep, setSleep] = useState(String(initial.sleep_goal_min / 60));
  const [move, setMove] = useState(String(initial.exercise_goal_min));
  const [steps, setSteps] = useState(String(initial.steps_goal));
  const [brief, setBrief] = useState(initial.include_in_brief);
  const [ai, setAi] = useState(initial.ai_tips);
  const [details, setDetails] = useState(initial.alert_details);
  const save = () => {
    const water_goal_ml = Math.round(Number(water) * 1000);
    const sleep_goal_min = Math.round(Number(sleep) * 60);
    const exercise_goal_min = Math.round(Number(move));
    if (!(water_goal_ml >= 250 && water_goal_ml <= 8000)) return toast.error('Water goal: between 0.25 and 8 litres');
    if (!(sleep_goal_min >= 180 && sleep_goal_min <= 840)) return toast.error('Sleep goal: between 3 and 14 hours');
    if (!(exercise_goal_min >= 0 && exercise_goal_min <= 600)) return toast.error('Exercise goal: up to 600 minutes');
    const steps_goal = Math.round(Number(steps));
    if (!(steps_goal >= 500 && steps_goal <= 50000)) return toast.error('Steps goal: 500 to 50,000');
    onSave({ water_goal_ml, sleep_goal_min, exercise_goal_min, steps_goal, include_in_brief: brief, ai_tips: ai, alert_details: details });
  };
  return (
    <View style={{ gap: 14 }}>
      <View style={styles.goalRow}>
        <NumberField label="Water" value={water} onChange={setWater} suffix="L a day" />
        <NumberField label="Sleep" value={sleep} onChange={setSleep} suffix="hours" />
        <NumberField label="Exercise" value={move} onChange={setMove} suffix="min a day" />
        <NumberField label="Steps" value={steps} onChange={setSteps} suffix="a day" wide />
      </View>
      <Card>
        <Toggle label="Show health in my morning brief" note="Medicines today, last night’s sleep, appointments in the next two days."
          value={brief} onChange={setBrief} />
        <Toggle label="Use AI for suggestions and typed notes"
          note="Off: suggestions come from simple rules on this server and nothing is sent to an AI model. On: the AI sees your daily totals (never medicine names or notes) for suggestions, and reads what you type to log."
          value={ai} onChange={setAi} />
        <Toggle label="Show details in alerts"
          note="Off: alerts say “Time for your medicine” or “Health appointment in 1 hour”, and the names stay in the app. Alerts can show on a locked screen, so leave this off if others see your phone."
          value={details} onChange={setDetails} />
      </Card>
      {extra}
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
        <Button label={saving ? 'Saving…' : cta} icon="checkmark" disabled={saving} onPress={save} />
      </View>
    </View>
  );
}

function PrivacyNote() {
  return (
    <View style={styles.privacy}>
      <Ionicons name="lock-closed-outline" size={18} color={colors.body} />
      <Text style={[text.muted, { flex: 1, color: colors.body }]}>
        Medicine names, notes and appointments are encrypted. Your health data is in your data export and is deleted
        with your account. Admins only see that the agent is in use. This agent gives reminders and general tips, not
        medical advice. In an emergency, call your local emergency number.
      </Text>
    </View>
  );
}

function TurnOn({ profile }: { profile: HealthProfile }) {
  const update = useUpdateHealthProfile();
  return (
    <View style={styles.consent}>
      <View style={{ flexDirection: 'row', gap: 16, alignItems: 'flex-start' }}>
        <View style={[styles.bigIcon, { backgroundColor: ROSE_SOFT }]}>
          <Ionicons name="heart-outline" size={26} color={ROSE} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.h2}>Turn on the Health agent</Text>
          <Text style={text.body}>
            Track water, meals, sleep and exercise, get reminders for medicines and appointments, and see how your week went.
          </Text>
        </View>
      </View>
      <Text style={styles.label}>Your daily goals (change them any time)</Text>
      <Goals initial={profile} saving={update.isPending} cta="Turn on"
        onSave={(changes) => update.mutate({ ...changes, enabled: true })} extra={<PrivacyNote />} />
    </View>
  );
}

// ---- today ----------------------------------------------------------------------------

function Progress({ value, goal, color }: { value: number; goal: number; color: string }) {
  const pct = goal > 0 ? Math.min(1, value / goal) : 0;
  return (
    <View style={styles.track} accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}>
      <View style={[styles.fill, { width: `${pct * 100}%`, backgroundColor: color }]} />
    </View>
  );
}

function GoalTile({ icon, color, soft, label, value, goal, note, pct }: {
  icon: IconName; color: string; soft: string; label: string; value: string; goal: string; note: string;
  pct: { value: number; goal: number };
}) {
  return (
    <Card style={styles.goalTile}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={[styles.tileIcon, { backgroundColor: soft }]}>
          <Ionicons name={icon} size={18} color={color} />
        </View>
        <Text style={[text.muted, { flex: 1 }]}>{label}</Text>
      </View>
      <Text style={styles.tileValue}>{value} <Text style={styles.tileGoal}>{goal}</Text></Text>
      <Progress value={pct.value} goal={pct.goal} color={color} />
      <Text style={[styles.tileNote, { color }]}>{note}</Text>
    </Card>
  );
}

function Goals4({ today }: { today: HealthToday }) {
  const g = today.goals;
  const taken = today.doses.filter((d) => d.status === 'taken').length;
  const nextDose = today.doses.find((d) => d.status === 'pending');
  const waterLeft = Math.max(0, g.water_goal_ml - today.water_ml);
  const moveLeft = Math.max(0, g.exercise_goal_min - today.exercise_min);
  const showSteps = !!g.sync_source || today.steps > 0;
  const stepsLeft = Math.max(0, g.steps_goal - today.steps);
  return (
    <View style={styles.tiles}>
      <GoalTile icon="water-outline" color={BLUE} soft="#dde9f3" label="Water" value={litres(today.water_ml)}
        goal={`of ${litres(g.water_goal_ml)}`} pct={{ value: today.water_ml, goal: g.water_goal_ml }}
        note={waterLeft ? `${waterLeft} ml to go` : 'Goal reached'} />
      <GoalTile icon="moon-outline" color={VIOLET} soft="#ebe4f5" label="Sleep last night" value={minutesText(today.sleep_min)}
        goal={`of ${minutesText(g.sleep_goal_min)}`} pct={{ value: today.sleep_min ?? 0, goal: g.sleep_goal_min }}
        note={today.sleep_min == null ? 'Not logged yet' : today.sleep_min < g.sleep_goal_min - 30 ? 'Short night' : 'Well rested'} />
      <GoalTile icon="walk-outline" color={colors.accentDark} soft={colors.accentSoft} label="Exercise" value={`${Math.round(today.exercise_min)} min`}
        goal={`of ${g.exercise_goal_min} min`} pct={{ value: today.exercise_min, goal: g.exercise_goal_min }}
        note={moveLeft ? `${moveLeft} min to go` : 'Goal reached'} />
      {showSteps && (
        <GoalTile icon="footsteps-outline" color={AMBER_DARK} soft="#f6ecd6" label="Steps" value={Math.round(today.steps).toLocaleString()}
          goal={`of ${g.steps_goal.toLocaleString()}`} pct={{ value: today.steps, goal: g.steps_goal }}
          note={stepsLeft ? `${Math.round(stepsLeft).toLocaleString()} to go` : 'Goal reached'} />
      )}
      <GoalTile icon="medkit-outline" color={ROSE} soft={ROSE_SOFT} label="Medicines" value={today.doses.length ? `${taken} of ${today.doses.length}` : 'None'}
        goal={today.doses.length ? 'taken' : 'today'} pct={{ value: taken, goal: today.doses.length || 1 }}
        note={nextDose ? `Next at ${timeOf(nextDose.scheduled_at)}` : today.doses.length ? 'All done for today' : 'Add one in Medicines'} />
    </View>
  );
}

type LogTab = 'water' | 'meal' | 'sleep' | 'exercise' | 'mood';
const TABS: { key: LogTab; label: string; icon: IconName }[] = [
  { key: 'water', label: 'Water', icon: 'water-outline' },
  { key: 'meal', label: 'Meal', icon: 'restaurant-outline' },
  { key: 'sleep', label: 'Sleep', icon: 'moon-outline' },
  { key: 'exercise', label: 'Exercise', icon: 'walk-outline' },
  { key: 'mood', label: 'Mood', icon: 'happy-outline' },
];
const SLOTS: MealSlot[] = ['breakfast', 'lunch', 'dinner', 'snack'];
const MOODS = ['Low', 'Meh', 'OK', 'Good', 'Great'];

function Segmented<T extends string>({ items, value, onChange, label }: {
  items: { key: T; label: string }[]; value: T; onChange: (v: T) => void; label: string;
}) {
  return (
    <View style={styles.segment} accessibilityRole="tablist" accessibilityLabel={label}>
      {items.map((i) => (
        <Pressable key={i.key} accessibilityRole="tab" accessibilityState={{ selected: i.key === value }} onPress={() => onChange(i.key)}
          style={[styles.segItem, i.key === value && styles.segOn]}>
          <Text style={[styles.segText, i.key === value && { color: colors.fg }]}>{i.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Field(props: React.ComponentProps<typeof TextInput> & { label: string }) {
  const { label, style, ...rest } = props;
  return (
    <View style={{ gap: 6, flex: 1, minWidth: 120 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={colors.muted} style={[styles.input, style]} {...rest} />
    </View>
  );
}

function QuickLog() {
  const add = useOneAtATime(useAddLog());
  const [tab, setTab] = useState<LogTab>('water');
  const [slot, setSlot] = useState<MealSlot>(() => {
    const h = new Date().getHours();
    return h < 11 ? 'breakfast' : h < 15 ? 'lunch' : h < 18 ? 'snack' : 'dinner';
  });
  const [meal, setMeal] = useState('');
  const [kcal, setKcal] = useState('');
  const [bed, setBed] = useState('23:00');
  const [wake, setWake] = useState('07:00');
  const [quality, setQuality] = useState(3);
  const [minutes, setMinutes] = useState('30');
  const [what, setWhat] = useState('');
  const [ml, setMl] = useState('');

  const busy = add.isPending;
  const logSleep = () => {
    const w = sleepWindow(bed, wake);
    if (!w) return toast.error('Use 24-hour times, like 23:00 and 07:00');
    add.mutate({ kind: 'sleep', sleep_start: w.start, logged_at: w.end, quality });
  };
  const logMeal = () => {
    if (!meal.trim()) return toast.error('Say what you ate');
    add.mutate({ kind: 'meal', meal_slot: slot, note: meal.trim(), amount: kcal ? Number(kcal) : undefined },
      { onSuccess: () => { setMeal(''); setKcal(''); } });
  };
  const logExercise = () => {
    const m = Number(minutes);
    if (!(m > 0 && m <= 600)) return toast.error('Minutes: 1 to 600');
    add.mutate({ kind: 'exercise', amount: m, note: what.trim() || undefined }, { onSuccess: () => setWhat('') });
  };

  return (
    <Card style={{ padding: 16, gap: 14 }}>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
        {TABS.map((t) => (
          <Pressable key={t.key} accessibilityRole="tab" accessibilityState={{ selected: tab === t.key }} onPress={() => setTab(t.key)}
            style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.logTab, tab === t.key && styles.logTabOn, hovered && tab !== t.key && { backgroundColor: colors.chip }]}>
            <Ionicons name={t.icon} size={16} color={tab === t.key ? '#fff' : colors.body} />
            <Text style={[styles.logTabText, tab === t.key && { color: '#fff' }]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>

      {tab === 'water' && (
        <View style={styles.inline}>
          {[250, 500, 750].map((v) => (
            <Button key={v} label={`+${v} ml`} icon="water-outline" variant="secondary" disabled={busy}
              onPress={() => add.mutate({ kind: 'water', amount: v })} />
          ))}
          <View style={styles.inline}>
            <TextInput accessibilityLabel="Other amount in ml" placeholder="Other ml" value={ml} keyboardType="number-pad"
              onChangeText={(v) => setMl(v.replace(/\D/g, ''))} style={[styles.input, { width: 110 }]} placeholderTextColor={colors.muted} />
            <Button label="Add" disabled={busy || !ml} onPress={() => add.mutate({ kind: 'water', amount: Number(ml) }, { onSuccess: () => setMl('') })} />
          </View>
        </View>
      )}

      {tab === 'meal' && (
        <View style={{ gap: 12 }}>
          <Segmented label="Meal" value={slot} onChange={setSlot}
            items={SLOTS.map((s) => ({ key: s, label: s[0].toUpperCase() + s.slice(1) }))} />
          <View style={styles.inline}>
            <Field label="What you ate" value={meal} onChangeText={setMeal} placeholder="Oats with banana, coffee" style={{ minWidth: 220 }} maxLength={500} />
            <Field label="Calories (optional)" value={kcal} onChangeText={(v) => setKcal(v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="420" />
          </View>
          <View style={{ flexDirection: 'row' }}><Button label={busy ? 'Saving…' : 'Log meal'} disabled={busy} onPress={logMeal} /></View>
        </View>
      )}

      {tab === 'sleep' && (
        <View style={{ gap: 12 }}>
          <View style={styles.inline}>
            <Field label="Went to bed" value={bed} onChangeText={setBed} placeholder="23:00" maxLength={5} />
            <Field label="Woke up" value={wake} onChangeText={setWake} placeholder="07:00" maxLength={5} />
          </View>
          {HHMM.test(bed) && HHMM.test(wake) && (() => {
            const w = sleepWindow(bed, wake);
            const mins = w ? (new Date(w.end).getTime() - new Date(w.start).getTime()) / 60000 : 0;
            return <Text style={[text.body, { color: VIOLET, fontWeight: '600' }]}>{minutesText(mins)} asleep</Text>;
          })()}
          <Segmented label="How did you sleep?" value={String(quality) as '1' | '2' | '3' | '4'} onChange={(v) => setQuality(Number(v))}
            items={['Poor', 'OK', 'Good', 'Great'].map((l, i) => ({ key: String(i + 1) as '1' | '2' | '3' | '4', label: l }))} />
          <View style={{ flexDirection: 'row' }}><Button label={busy ? 'Saving…' : 'Log sleep'} disabled={busy} onPress={logSleep} /></View>
        </View>
      )}

      {tab === 'exercise' && (
        <View style={{ gap: 12 }}>
          <View style={styles.inline}>
            <Field label="Minutes" value={minutes} onChangeText={(v) => setMinutes(v.replace(/\D/g, ''))} keyboardType="number-pad" />
            <Field label="What (optional)" value={what} onChangeText={setWhat} placeholder="Walk, run, gym…" maxLength={100} style={{ minWidth: 200 }} />
          </View>
          <View style={{ flexDirection: 'row' }}><Button label={busy ? 'Saving…' : 'Log exercise'} disabled={busy} onPress={logExercise} /></View>
        </View>
      )}

      {tab === 'mood' && (
        <View style={styles.inline}>
          {MOODS.map((m, i) => (
            <Button key={m} label={m} variant="secondary" disabled={busy} onPress={() => add.mutate({ kind: 'mood', amount: i + 1 })} />
          ))}
        </View>
      )}
    </Card>
  );
}

function DoseRow({ dose, last }: { dose: Dose; last: boolean }) {
  const mark = useMarkDose();
  const done = dose.status === 'taken';
  const missed = dose.status === 'missed';
  // On a narrow phone the buttons go under the name, so the name isn't squeezed to nothing.
  const stacked = useResponsive().width < 420;
  const actions = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      <Button label="Skip" variant="secondary" accessibilityLabel={`Skip ${dose.name}`} disabled={mark.isPending}
        onPress={() => mark.mutate({ id: dose.id, status: 'skipped' })} />
      <Button label="Taken" icon="checkmark" accessibilityLabel={`Mark ${dose.name} taken`} disabled={mark.isPending}
        onPress={() => mark.mutate({ id: dose.id, status: 'taken' })} />
    </View>
  );
  const pending = !(done || dose.status === 'skipped' || missed);
  return (
    <Row last={last}>
      <Text style={styles.time}>{timeOf(dose.scheduled_at)}</Text>
      <View style={[styles.tileIcon, { backgroundColor: done ? colors.accentSoft : ROSE_SOFT }]}>
        <Ionicons name="medkit-outline" size={17} color={done ? colors.accentDark : ROSE} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: stacked && pending ? 8 : 0 }}>
        <Text style={text.strong}>{dose.name}</Text>
        {!!dose.dose && <Text style={text.muted}>{dose.dose}</Text>}
        {stacked && pending && actions}
      </View>
      {!pending ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Pill label={done ? `Taken ${dose.taken_at ? timeOf(dose.taken_at) : ''}` : missed ? 'Missed' : 'Skipped'}
            color={done ? colors.accentDark : missed ? '#8a3220' : colors.body} bg={done ? colors.accentSoft : missed ? colors.dangerSoft : colors.chip} />
          {!missed && (
            <Pressable accessibilityRole="button" accessibilityLabel={`Undo ${dose.name}`} onPress={() => mark.mutate({ id: dose.id, status: 'pending' })}
              hitSlop={6} style={styles.undo}>
              <Ionicons name="arrow-undo-outline" size={16} color={colors.body} />
            </Pressable>
          )}
        </View>
      ) : !stacked && actions}
    </Row>
  );
}

function SleepChart({ days, goal }: { days: HealthDay[]; goal: number }) {
  const max = Math.max(goal, ...days.map((d) => d.sleep_min ?? 0)) * 1.1;
  const logged = days.filter((d) => d.sleep_min != null);
  const avg = logged.length ? logged.reduce((a, d) => a + (d.sleep_min ?? 0), 0) / logged.length : null;
  return (
    <Card style={{ padding: 18, gap: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
        <Text style={styles.cardTitle}>Sleep, last 7 days</Text>
        <Text style={text.muted}>{avg != null ? `Average ${minutesText(avg)} · goal ${minutesText(goal)}` : 'No sleep logged yet'}</Text>
      </View>
      <View style={styles.chart} accessibilityLabel={`Sleep for the last 7 days. ${logged.map((d) => `${d.date}: ${minutesText(d.sleep_min)}`).join(', ')}`}>
        <View style={[styles.goalLine, { bottom: (goal / max) * 120 }]} />
        {days.map((d) => {
          const h = d.sleep_min != null ? Math.max(4, (d.sleep_min / max) * 120) : 4;
          const short = d.sleep_min != null && d.sleep_min < Math.min(goal, 420);
          return (
            <View key={d.date} style={styles.barCol}>
              <Text style={styles.barValue}>{d.sleep_min != null ? (d.sleep_min / 60).toFixed(1) : ''}</Text>
              <View style={[styles.bar, { height: h, backgroundColor: d.sleep_min == null ? colors.lineSoft : short ? AMBER : colors.accent }]} />
              <Text style={styles.barLabel}>{new Date(`${d.date}T12:00:00`).toLocaleDateString([], { weekday: 'short' })}</Text>
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', gap: 16 }}>
        <Legend color={colors.accent} label="7 h or more" />
        <Legend color={AMBER} label="Under 7 h" />
      </View>
    </Card>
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

const TIP_ICON: Record<string, { icon: IconName; color: string; bg: string }> = {
  water: { icon: 'water-outline', color: BLUE, bg: '#dde9f3' },
  sleep: { icon: 'moon-outline', color: VIOLET, bg: '#ebe4f5' },
  exercise: { icon: 'walk-outline', color: colors.accentDark, bg: colors.accentSoft },
  weather: { icon: 'rainy-outline', color: BLUE, bg: '#dde9f3' },
  ai: { icon: 'sparkles-outline', color: VIOLET, bg: '#ebe4f5' },
};

/** Keeps a Button its natural width inside a row (Buttons grow by default). */
function Fit({ children }: { children: ReactNode }) {
  return <View style={{ flexShrink: 0 }}>{children}</View>;
}

function PlainWords({ aiOn }: { aiOn: boolean }) {
  const parse = useParseHealthText();
  const save = useLogDrafts();
  const [note, setNote] = useState('');
  const [drafts, setDrafts] = useState<(LogDraft & { keep: boolean })[]>([]);
  const read = () => {
    if (note.trim().length < 2) return;
    parse.mutate(note.trim(), {
      onSuccess: (r) => setDrafts(r.entries.map((e) => ({ ...e, keep: true }))),
      onError: (e) => toast.error(errorMessage(e)),
    });
  };
  const kept = drafts.filter((d) => d.keep);
  const logAll = () => {
    const sending = kept;
    save.mutate({
      drafts: sending.map(({ keep: _keep, ...d }) => d),
      // Each saved one leaves the list at once: after a failure, "Log" sends only the rest.
      onLogged: (i) => setDrafts((cur) => cur.filter((x) => x !== sending[i])),
    }, { onSuccess: () => { setDrafts([]); setNote(''); } });
  };
  return (
    <Card style={{ padding: 16, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name="chatbubble-ellipses-outline" size={18} color={ROSE} />
        <Text style={[styles.cardTitle, { flex: 1 }]}>Just type it</Text>
        <Text style={text.muted}>{aiOn ? 'Read by AI' : 'Read on this server'}</Text>
      </View>
      <View style={styles.inline}>
        <TextInput accessibilityLabel="What did you do today?" value={note} onChangeText={setNote} maxLength={500}
          placeholder="Drank 2 glasses of water, walked 30 min, slept 11 to 6:30" placeholderTextColor={colors.muted}
          onSubmitEditing={read} returnKeyType="go" style={[styles.input, { flex: 1, minWidth: 220 }]} />
        <Fit><Button label={parse.isPending ? 'Reading…' : 'Read it'} icon="sparkles-outline" disabled={parse.isPending || note.trim().length < 2} onPress={read} /></Fit>
      </View>
      {drafts.length > 0 && (
        <View style={{ gap: 8 }}>
          <Text style={text.muted}>Check what I found, untick anything wrong, then log it.</Text>
          {drafts.map((d, i) => (
            <Pressable key={`${d.kind}-${i}`} accessibilityRole="checkbox" accessibilityState={{ checked: d.keep }}
              onPress={() => setDrafts(drafts.map((x, j) => (j === i ? { ...x, keep: !x.keep } : x)))}
              style={styles.draft}>
              <Ionicons name={d.keep ? 'checkbox' : 'square-outline'} size={20} color={d.keep ? colors.accentDark : colors.muted} />
              <Text style={[text.body, { flex: 1 }, !d.keep && { color: colors.muted, textDecorationLine: 'line-through' }]}>{d.label}</Text>
            </Pressable>
          ))}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Fit><Button label={save.isPending ? 'Logging…' : `Log ${kept.length}`} icon="checkmark" disabled={!kept.length || save.isPending} onPress={logAll} /></Fit>
            <Fit><Button label="Cancel" variant="secondary" onPress={() => setDrafts([])} /></Fit>
          </View>
        </View>
      )}
    </Card>
  );
}

const AUTO_SYNC_EVERY_MS = 15 * 60_000;

function PhoneSync({ profile }: { profile: HealthProfile }) {
  const sync = useSyncHealth();
  const stop = useStopSync();
  const [avail, setAvail] = useState<SyncAvailability | null>(null);
  const [busy, setBusy] = useState(false);
  const autoDone = useRef(false);
  const connected = !!SYNC_SOURCE && profile.sync_source === SYNC_SOURCE;

  useEffect(() => { syncAvailability().then(setAvail); }, []);

  const run = useCallback(async (ask: boolean) => {
    if (!SYNC_SOURCE) return;
    setBusy(true);
    try {
      if (ask && !(await requestSyncAccess())) {
        toast.error(`No access was given in ${SYNC_APP_NAME}`);
        return;
      }
      const items = await readRecent(7);
      const r = await sync.mutateAsync({ source: SYNC_SOURCE, items });
      if (ask) toast.success(r.saved ? `Synced ${r.saved} records from ${SYNC_APP_NAME}` : `Connected. Nothing new in ${SYNC_APP_NAME} yet`);
    } catch (e) {
      if (ask) toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }, [sync]);

  // Quietly sync when the page opens, at most every 15 minutes.
  useEffect(() => {
    if (autoDone.current || !connected || avail !== 'available') return;
    const last = profile.last_synced_at ? Date.parse(profile.last_synced_at) : 0;
    if (Date.now() - last <= AUTO_SYNC_EVERY_MS) return;
    const id = setTimeout(() => { autoDone.current = true; run(false); }, 0);
    return () => clearTimeout(id);
  }, [connected, avail, profile.last_synced_at, run]);

  if (!SYNC_SOURCE) return null;
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name="sync-outline" size={16} color={colors.body} />
        <Text style={[text.strong, { flex: 1 }]}>Phone sync</Text>
        {connected && <Pill label="On" color={colors.accentDark} bg={colors.accentSoft} />}
      </View>
      {avail === null ? <ActivityIndicator color={colors.accent} /> : avail === 'needs_update' ? (
        <Text style={text.body}>Update Health Connect from the Play Store, then come back.</Text>
      ) : avail === 'unavailable' ? (
        <Text style={text.body}>{SYNC_APP_NAME} isn’t available on this phone, or this version of the app was built without it.</Text>
      ) : connected ? (
        <>
          <Text style={text.body}>
            Steps, sleep, workouts, water, weight, heart rate and blood oxygen come in from {SYNC_APP_NAME}.
            {profile.last_synced_at ? ` Last synced ${timeOf(profile.last_synced_at)}.` : ''}
          </Text>
          <View style={styles.inline}>
            <Fit><Button label={busy ? 'Syncing…' : 'Sync now'} icon="sync-outline" disabled={busy} onPress={() => run(true)} /></Fit>
            <Fit><Button label="Stop" variant="secondary" disabled={stop.isPending} onPress={() => stop.mutate(false)} /></Fit>
            <Fit><Button label="Stop and remove synced data" variant="secondary" disabled={stop.isPending} onPress={() => confirmAction('Stop syncing and remove synced data?',
              `Steps, sleep, workouts and other readings that came from ${SYNC_APP_NAME} are deleted. What you logged yourself stays.`,
              'Remove', () => stop.mutate(true))} /></Fit>
          </View>
        </>
      ) : (
        <>
          <Text style={text.body}>
            Bring in steps, sleep, workouts, water, weight, heart rate and blood oxygen from {SYNC_APP_NAME}, including what your
            watch records. Read only: nothing is written back, and you choose what to share.
          </Text>
          <View style={{ flexDirection: 'row' }}>
            <Button label={busy ? 'Connecting…' : `Connect ${SYNC_APP_NAME}`} icon="link-outline" disabled={busy} onPress={() => run(true)} />
          </View>
        </>
      )}
    </View>
  );
}

function Settings({ profile }: { profile: HealthProfile }) {
  const update = useUpdateHealthProfile();
  const [open, setOpen] = useState(false);
  return (
    <Card style={{ padding: 18, gap: 14 }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Ionicons name="options-outline" size={18} color={colors.body} />
        <Text style={[styles.cardTitle, { flex: 1 }]}>Goals and privacy</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.body} />
      </Pressable>
      {open && (
        <>
          <Goals initial={profile} saving={update.isPending} cta="Save" onSave={(c) => update.mutate(c)} extra={<PrivacyNote />} />
          <View style={{ flexDirection: 'row' }}>
            <Button label="Turn off the Health agent" variant="secondary" icon="power-outline"
              onPress={() => confirmAction('Turn off the Health agent?',
                'All health reminders stop, including medicine reminders. Your logs stay.',
                'Turn off', () => update.mutate({ enabled: false }))} />
          </View>
          <Text style={text.muted}>Turning it off stops all health reminders. Your logs stay until you delete your account.</Text>
        </>
      )}
    </Card>
  );
}

function Today({ profile }: { profile: HealthProfile }) {
  const { wide } = useResponsive();
  const today = useHealthToday(true);
  const week = useHealthWeek(true);
  const [tab, setTab] = useState<'today' | 'trends' | 'more'>('today');
  if (today.isLoading) return <ActivityIndicator color={colors.accent} />;
  if (!today.data) return <Text style={styles.error}>{errorMessage(today.error)}</Text>;
  const t = today.data;
  return (
    <View style={{ gap: 16 }}>
      <Goals4 today={t} />
      <View style={styles.inline}>
        <Fit><Button label="Weekly report" icon="document-text-outline" variant="secondary" onPress={() => router.push('/health/report')} /></Fit>
        <Fit><Button label="Workout plan" icon="barbell-outline" variant="secondary" onPress={() => router.push('/health/workout')} /></Fit>
        <Fit><Button label="Health records" icon="folder-open-outline" variant="secondary" onPress={() => router.push('/health/records')} /></Fit>
      </View>
      <Segmented label="Health sections" value={tab} onChange={setTab}
        items={[{ key: 'today', label: 'Today' }, { key: 'trends', label: 'Trends' }, { key: 'more', label: 'Documents and settings' }]} />
      {tab === 'today' && (
        <>
          <PlainWords aiOn={profile.ai_tips} />
          <QuickLog />
          <View style={[styles.columns, !wide && { flexDirection: 'column' }]}>
            <View style={styles.column}>
          <View style={styles.sectionHead}>
            <SectionTitle>Medicines today</SectionTitle>
            <Pressable accessibilityRole="link" onPress={() => router.push('/health/medicines')}>
              <Text style={styles.link}>Manage</Text>
            </Pressable>
          </View>
          {t.doses.length ? (
            <PagedList items={t.doses} noun="doses" render={(d, last) => <DoseRow key={d.id} dose={d} last={last} />} />
          ) : (
            <Card style={{ padding: 18, gap: 10 }}>
              <Text style={text.body}>No medicines scheduled today.</Text>
              <View style={{ flexDirection: 'row' }}>
                <Button label="Add a medicine" icon="add" variant="secondary" onPress={() => router.push('/health/medicines')} />
              </View>
            </Card>
          )}
          {t.refills.map((name, i) => (
            <View key={`${i}:${name}`} style={styles.refill}>
              <Ionicons name="alert-circle-outline" size={18} color={colors.warn} />
              <Text style={[text.body, { flex: 1, color: colors.warn }]}>{name} is running low. Time to refill.</Text>
            </View>
          ))}

          <SectionTitle>Meals today</SectionTitle>
          <Card>
            {SLOTS.map((s, i) => {
              const items = t.meals.filter((m) => m.meal_slot === s);
              const kcal = items.reduce((a, m) => a + (m.amount ?? 0), 0);
              return (
                <Row key={s} last={i === SLOTS.length - 1}>
                  <Text style={[styles.time, { width: 84 }]}>{s[0].toUpperCase() + s.slice(1)}</Text>
                  <Text style={[text.body, { flex: 1 }, !items.length && { color: colors.muted }]}>
                    {items.length ? items.map((m) => m.note).join(', ') : 'Not logged'}
                  </Text>
                  {!!kcal && <Text style={text.muted}>{kcal} kcal</Text>}
                </Row>
              );
            })}
          </Card>
            </View>
            <View style={styles.column}>
          <View style={styles.sectionHead}>
            <SectionTitle>Coming up</SectionTitle>
            <Pressable accessibilityRole="link" onPress={() => router.push('/health/medicines')}>
              <Text style={styles.link}>All appointments</Text>
            </Pressable>
          </View>
          <Card>
            {t.appointments.length ? t.appointments.map((a, i) => {
              const d = new Date(a.starts_at);
              return (
                <Row key={a.id} last={i === t.appointments.length - 1}>
                  <View style={styles.dateBox}>
                    <Text style={styles.dateMon}>{d.toLocaleDateString([], { month: 'short' }).toUpperCase()}</Text>
                    <Text style={styles.dateDay}>{d.getDate()}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={text.strong}>{a.title}</Text>
                    <Text style={text.muted}>
                      {d.toLocaleDateString([], { weekday: 'short' })} {timeOf(a.starts_at)}{a.place ? ` · ${a.place}` : ''}
                    </Text>
                  </View>
                </Row>
              );
            }) : (
              <Row last><Text style={text.body}>No appointments coming up.</Text></Row>
            )}
          </Card>

            </View>
          </View>
        </>
      )}
      {tab === 'trends' && (
        <View style={[styles.columns, !wide && { flexDirection: 'column' }]}>
          <View style={styles.column}>
          <VitalsCard vitals={t.vitals} />
          {week.data && <SleepChart days={week.data} goal={t.goals.sleep_goal_min} />}

          </View>
          <View style={styles.column}>
          <View style={styles.sectionHead}>
            <SectionTitle>Suggestions</SectionTitle>
            <Pill label="Not medical advice" color={colors.body} bg={colors.chip} />
          </View>
          <Card>
            {t.tips.length ? t.tips.map((tip, i) => {
              const look = TIP_ICON[tip.key] ?? (tip.source === 'ai' ? TIP_ICON.ai : TIP_ICON.water);
              return (
                <Row key={tip.key} last={i === t.tips.length - 1}>
                  <View style={[styles.tileIcon, { backgroundColor: look.bg }]}>
                    <Ionicons name={look.icon} size={17} color={look.color} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={text.strong}>{tip.title}</Text>
                    <Text style={text.muted}>{tip.why}</Text>
                  </View>
                  {tip.source === 'ai' && <Pill label="AI" color={VIOLET} bg="#ebe4f5" />}
                </Row>
              );
            }) : (
              <Row last><Text style={text.body}>You’re on track today. Nothing to suggest.</Text></Row>
            )}
          </Card>

          </View>
        </View>
      )}
      {tab === 'more' && (
        <View style={[styles.columns, !wide && { flexDirection: 'column' }]}>
          <View style={styles.column}>
          <DocumentsPanel category="health" title="Medical documents" />

          </View>
          <View style={styles.column}>
          <DevicesCard profile={profile} sync={Platform.OS !== 'web' ? <PhoneSync profile={profile} /> : undefined} />
            <Settings profile={profile} />
          </View>
        </View>
      )}
    </View>
  );
}

export default function Health() {
  const { wide } = useResponsive();
  const profile = useHealthProfile();
  const p = profile.data;
  return (
    <Screen width={wide ? 'full' : 'form'} back title="Health" subtitle="Health Agent"
      right={p?.enabled ? <Button label="Medicines" icon="medkit-outline" variant="secondary" onPress={() => router.push('/health/medicines')} /> : undefined}>
      {!p ? (
        profile.isError ? <Text style={styles.error}>{errorMessage(profile.error)}</Text> : <ActivityIndicator color={colors.accent} />
      ) : p.enabled ? <Today profile={p} /> : <TurnOn profile={p} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  h2: { fontSize: 20, fontWeight: '700', color: colors.fg, letterSpacing: -0.3 },
  label: { fontSize: 12, fontWeight: '600', color: colors.body },
  link: { fontSize: 13, fontWeight: '600', color: colors.accentDark },
  error: { color: colors.danger, fontSize: 13 },
  consent: { backgroundColor: colors.surface, borderRadius: radius.xl, padding: 24, gap: 18, maxWidth: 680, width: '100%', alignSelf: 'center' },
  bigIcon: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  goalRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  goalField: { flex: 1, minWidth: 140, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: 12, gap: 4, backgroundColor: colors.surface },
  goalInput: { fontSize: 19, fontWeight: '700', color: colors.fg, width: 56, paddingVertical: 2, outlineStyle: 'none' } as object,
  privacy: { flexDirection: 'row', gap: 10, padding: 14, borderRadius: radius.md, backgroundColor: colors.bg },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  goalTile: { flexGrow: 1, flexBasis: 160, padding: 16, gap: 8 },
  tileIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  tileValue: { fontSize: 20, fontWeight: '700', color: colors.fg, letterSpacing: -0.4 },
  tileGoal: { fontSize: 13, fontWeight: '500', color: colors.muted },
  tileNote: { fontSize: 12, fontWeight: '600' },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.lineSoft, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
  logTab: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: colors.line },
  logTabOn: { backgroundColor: colors.fg, borderColor: colors.fg },
  logTabText: { fontSize: 13, fontWeight: '600', color: colors.body },
  inline: { flexDirection: 'row', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' },
  input: { height: 46, borderRadius: radius.sm, borderWidth: 1, borderColor: '#d9deea', backgroundColor: colors.surface, paddingHorizontal: 14, fontSize: 14, color: colors.fg },
  segment: { flexDirection: 'row', gap: 4, padding: 4, backgroundColor: colors.chip, borderRadius: 14, alignSelf: 'flex-start', flexWrap: 'wrap' },
  segItem: { paddingHorizontal: 14, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: colors.surface },
  segText: { fontSize: 12, fontWeight: '600', color: colors.muted },
  columns: { flexDirection: 'row', gap: 20, alignItems: 'flex-start' },
  column: { flex: 1, gap: 12, minWidth: 0 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  time: { width: 76, fontSize: 13, fontWeight: '600', color: colors.body },
  undo: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.chip },
  refill: { flexDirection: 'row', gap: 10, alignItems: 'center', padding: 12, borderRadius: radius.md, backgroundColor: colors.warnSoft },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.fg },
  chart: { height: 160, flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingTop: 16 },
  goalLine: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: '#b9bfcc', marginBottom: 20 },
  barCol: { flex: 1, alignItems: 'center', gap: 4 },
  bar: { width: '100%', maxWidth: 34, borderRadius: 8 },
  barValue: { fontSize: 11, fontWeight: '600', color: colors.body },
  barLabel: { fontSize: 11, color: colors.muted, height: 16 },
  dateBox: { width: 50, height: 54, borderRadius: 14, backgroundColor: ROSE_SOFT, alignItems: 'center', justifyContent: 'center' },
  dateMon: { fontSize: 11, fontWeight: '700', color: '#7d2239', letterSpacing: 0.6 },
  draft: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: colors.bg },
  dateDay: { fontSize: 19, fontWeight: '700', color: '#7d2239', lineHeight: 21 },
});
