import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { FormModal } from '@/components/form-modal';
import { PagedList } from '@/components/pager';
import { Button, Card, LoadError, Pill, Row, Screen, SectionTitle, text } from '@/components/ui';
import {
  HHMM,
  timeOf,
  useAddAppointment,
  useAddMedication,
  useAppointments,
  useDeleteAppointment,
  useDeleteMedication,
  useHealthProfile,
  useMedications,
  useUpdateAppointment,
  useUpdateMedication,
  type Appointment,
  type AppointmentKind,
  type DayMark,
  type Medication,
} from '@/core/health';
import { useResponsive } from '@/core/responsive';
import { toast } from '@/core/toast';
import { AGENTS, colors, radius } from '@/core/theme';
import { confirmAction } from '@/core/confirm';
import { useOneAtATime } from '@/core/use-one-at-a-time';

const ROSE = AGENTS.health.color;
const ROSE_SOFT = AGENTS.health.soft;
const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const KINDS: { key: AppointmentKind; label: string; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [
  { key: 'checkup', label: 'Check-up', icon: 'medkit-outline' },
  { key: 'test', label: 'Test or scan', icon: 'flask-outline' },
  { key: 'dental', label: 'Dental', icon: 'happy-outline' },
  { key: 'eye', label: 'Eye', icon: 'eye-outline' },
  { key: 'other', label: 'Other', icon: 'calendar-outline' },
];

const confirm = (title: string, message: string, onYes: () => void) => confirmAction(title, message, 'Remove', onYes);

function schedule(m: Medication): string {
  const days = m.weekdays.length === 7 ? 'Every day'
    : m.weekdays.join() === '0,1,2,3,4' ? 'Mon to Fri'
      : m.weekdays.map((d) => DAY_NAMES[d]).join(', ');
  const until = m.end_date ? ` · until ${new Date(`${m.end_date}T12:00:00`).toLocaleDateString([], { day: 'numeric', month: 'short' })}` : '';
  return `${days} at ${m.times.join(', ')}${until}`;
}

const MARK: Record<DayMark['status'], { bg: string; fg: string; sign: string; label: string }> = {
  taken: { bg: colors.accent, fg: '#fff', sign: '✓', label: 'taken' },
  late: { bg: colors.warnSoft, fg: colors.warn, sign: 'L', label: 'taken late' },
  missed: { bg: colors.dangerSoft, fg: '#8a3220', sign: '×', label: 'missed' },
  skipped: { bg: colors.chip, fg: colors.body, sign: 'S', label: 'skipped' },
  pending: { bg: ROSE_SOFT, fg: '#7d2239', sign: '•', label: 'due' },
  none: { bg: colors.bg, fg: colors.muted, sign: '–', label: 'not scheduled' },
};

function Field(props: React.ComponentProps<typeof TextInput> & { label: string }) {
  const { label, style, ...rest } = props;
  return (
    <View style={{ gap: 6, flex: 1, minWidth: 130 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={colors.muted} style={[styles.input, style]} {...rest} />
    </View>
  );
}

function Detail({ icon, text: value }: { icon: React.ComponentProps<typeof Ionicons>['name']; text: string }) {
  return (
    <View style={styles.detail}>
      <Ionicons name={icon} size={14} color={colors.muted} />
      <Text style={[text.muted, { flexShrink: 1 }]}>{value}</Text>
    </View>
  );
}

/** What it's for, who prescribed it, and how to take it: edited in place on the card. */
function MedicineDetails({ med, onDone }: { med: Medication; onDone: () => void }) {
  const update = useOneAtATime(useUpdateMedication());
  const [purpose, setPurpose] = useState(med.purpose ?? '');
  const [instructions, setInstructions] = useState(med.instructions ?? '');
  const [by, setBy] = useState(med.prescribed_by ?? '');
  const save = () => update.mutate({
    id: med.id,
    changes: { purpose: purpose.trim() || null, instructions: instructions.trim() || null, prescribed_by: by.trim() || null },
  }, { onSuccess: onDone });
  return (
    <View style={styles.editBox}>
      <View style={styles.wrap}>
        <Field label="What it’s for" value={purpose} onChangeText={setPurpose} placeholder="Blood pressure" maxLength={120} />
        <Field label="How to take it" value={instructions} onChangeText={setInstructions} placeholder="With food" maxLength={200} />
        <Field label="Prescribed by" value={by} onChangeText={setBy} placeholder="Dr Rao" maxLength={120} />
      </View>
      <View style={[styles.wrap, { justifyContent: 'flex-end' }]}>
        <Button label="Cancel" variant="secondary" onPress={onDone} />
        <Button label={update.isPending ? 'Saving…' : 'Save details'} icon="checkmark" disabled={update.isPending} onPress={save} />
      </View>
    </View>
  );
}

function MedicationCard({ med }: { med: Medication }) {
  const update = useUpdateMedication();
  const remove = useDeleteMedication();
  const [count, setCount] = useState('');
  const [editing, setEditing] = useState(false);
  const stock = med.pills_left;
  const pct = stock != null ? Math.min(1, stock / Math.max(stock, (med.refill_at ?? 0) * 4, 30)) : 0;
  return (
    <Card style={[styles.medCard, !med.active && { opacity: 0.7 }]}>
      <View style={styles.medHead}>
        <View style={[styles.icon, { backgroundColor: med.active ? ROSE_SOFT : colors.chip }]}>
          <Ionicons name="medkit-outline" size={20} color={med.active ? ROSE : colors.body} />
        </View>
        <View style={{ flex: 1, minWidth: 160 }}>
          <Text style={styles.medName}>{med.name}{med.dose ? <Text style={text.muted}>  {med.dose}</Text> : null}</Text>
          <Text style={text.muted}>{schedule(med)}</Text>
          {(med.purpose || med.instructions || med.prescribed_by) && (
            <View style={styles.details}>
              {!!med.purpose && <Detail icon="information-circle-outline" text={`For ${med.purpose}`} />}
              {!!med.instructions && <Detail icon="restaurant-outline" text={med.instructions} />}
              {!!med.prescribed_by && <Detail icon="person-outline" text={`Prescribed by ${med.prescribed_by}`} />}
            </View>
          )}
        </View>
        {!med.active && <Pill label="Paused" color={colors.body} bg={colors.chip} />}
        {med.needs_refill && med.active && <Pill label="Refill soon" color={colors.warn} bg={colors.warnSoft} />}
        <Pressable accessibilityRole="button" accessibilityLabel={`Edit details of ${med.name}`}
          onPress={() => setEditing(!editing)} style={styles.round}>
          <Ionicons name={editing ? 'close' : 'create-outline'} size={17} color={colors.body} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={med.active ? `Pause ${med.name}` : `Resume ${med.name}`}
          onPress={() => update.mutate({ id: med.id, changes: { active: !med.active } })} style={styles.round}>
          <Ionicons name={med.active ? 'pause-outline' : 'play-outline'} size={17} color={colors.body} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${med.name}`} style={styles.round}
          onPress={() => confirm(`Remove ${med.name}?`, 'Its reminders and dose history are deleted too.', () => remove.mutate(med.id))}>
          <Ionicons name="trash-outline" size={17} color={colors.danger} />
        </Pressable>
      </View>

      {editing && <MedicineDetails med={med} onDone={() => setEditing(false)} />}

      <View style={styles.medBody}>
        <View style={{ gap: 8, flex: 1, minWidth: 220 }}>
          <Text style={text.muted}>Last 7 days</Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {med.last_7_days.map((d) => {
              const m = MARK[d.status];
              const day = new Date(`${d.date}T12:00:00`).toLocaleDateString([], { weekday: 'short' });
              return (
                <View key={d.date} accessibilityLabel={`${day}: ${m.label}`} style={[styles.dayMark, { backgroundColor: m.bg }]}>
                  <Text style={[styles.daySign, { color: m.fg }]}>{m.sign}</Text>
                </View>
              );
            })}
          </View>
        </View>
        <View style={{ gap: 8, flex: 1, minWidth: 220 }}>
          <Text style={text.muted}>{stock == null ? 'Pill count not tracked' : `${stock} left${med.refill_at != null ? ` · warn at ${med.refill_at}` : ''}`}</Text>
          {stock != null && (
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${pct * 100}%`, backgroundColor: med.needs_refill ? '#d9a441' : colors.accent }]} />
            </View>
          )}
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <TextInput accessibilityLabel={`Pills left for ${med.name}`} placeholder="New count" value={count}
              onChangeText={(v) => setCount(v.replace(/\D/g, ''))} keyboardType="number-pad"
              style={[styles.input, { width: 120, height: 40 }]} placeholderTextColor={colors.muted} />
            <Button label="Update count" variant="secondary" disabled={!count || update.isPending}
              onPress={() => update.mutate({ id: med.id, changes: { pills_left: Number(count) } }, { onSuccess: () => setCount('') })} />
          </View>
        </View>
      </View>
    </Card>
  );
}

function AddMedication({ onDone }: { onDone?: () => void }) {
  const add = useOneAtATime(useAddMedication());
  const [name, setName] = useState('');
  const [dose, setDose] = useState('');
  const [times, setTimes] = useState<string[]>(['08:00']);
  const [newTime, setNewTime] = useState('');
  const [days, setDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [pills, setPills] = useState('');
  const [warnAt, setWarnAt] = useState('');
  const [end, setEnd] = useState('');
  const [missed, setMissed] = useState(true);
  const [purpose, setPurpose] = useState('');
  const [instructions, setInstructions] = useState('');
  const [by, setBy] = useState('');

  const addTime = () => {
    if (!HHMM.test(newTime)) return toast.error('Use a 24-hour time, like 08:00 or 20:30');
    setTimes([...new Set([...times, newTime])].sort());
    setNewTime('');
  };
  const save = () => {
    if (!name.trim()) return toast.error('Add the medicine’s name');
    if (!times.length) return toast.error('Add at least one time');
    if (!days.length) return toast.error('Pick at least one day');
    if (end && !ISO_DATE.test(end)) return toast.error('End date: YYYY-MM-DD, or leave it empty');
    add.mutate({
      name: name.trim(), dose: dose.trim() || null, times, weekdays: days,
      end_date: end || null, pills_left: pills ? Number(pills) : null, refill_at: warnAt ? Number(warnAt) : null,
      missed_alert: missed, purpose: purpose.trim() || null, instructions: instructions.trim() || null,
      prescribed_by: by.trim() || null,
    }, {
      onSuccess: () => {
        setName(''); setDose(''); setTimes(['08:00']); setPills(''); setWarnAt(''); setEnd('');
        setPurpose(''); setInstructions(''); setBy('');
        onDone?.();
      },
    });
  };

  return (
    <View style={{ gap: 16 }}>
      <Field label="Name" value={name} onChangeText={setName} placeholder="Vitamin D" maxLength={120} />
      <Field label="Dose, as on the label" value={dose} onChangeText={setDose} placeholder="1 tablet" maxLength={120} />
      <View style={styles.wrap}>
        <Field label="What it’s for (optional)" value={purpose} onChangeText={setPurpose} placeholder="Blood pressure" maxLength={120} />
        <Field label="How to take it (optional)" value={instructions} onChangeText={setInstructions} placeholder="With food" maxLength={200} />
      </View>
      <Field label="Prescribed by (optional)" value={by} onChangeText={setBy} placeholder="Dr Rao" maxLength={120} />
      <View style={{ gap: 8 }}>
        <Text style={styles.label}>Times</Text>
        <View style={styles.wrap}>
          {times.map((t) => (
            <View key={t} style={styles.timeChip}>
              <Text style={styles.timeChipText}>{t}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${t}`} hitSlop={8}
                onPress={() => setTimes(times.filter((x) => x !== t))}>
                <Ionicons name="close" size={15} color={colors.accentDark} />
              </Pressable>
            </View>
          ))}
          <TextInput accessibilityLabel="Add a time" placeholder="HH:MM" value={newTime} onChangeText={setNewTime}
            onSubmitEditing={addTime} maxLength={5} style={[styles.input, { width: 90, height: 38 }]} placeholderTextColor={colors.muted} />
          <Button label="Add time" variant="secondary" onPress={addTime} />
        </View>
      </View>
      <View style={{ gap: 8 }}>
        <Text style={styles.label}>Days</Text>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {DAYS.map((d, i) => {
            const on = days.includes(i);
            return (
              <Pressable key={DAY_NAMES[i]} accessibilityRole="checkbox" accessibilityLabel={DAY_NAMES[i]} aria-checked={on}
                onPress={() => setDays(on ? days.filter((x) => x !== i) : [...days, i].sort())}
                style={[styles.day, on && styles.dayOn]}>
                <Text style={[styles.dayText, on && { color: '#fff' }]}>{d}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={styles.wrap}>
        <Field label="Pills left (optional)" value={pills} onChangeText={(v) => setPills(v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="30" />
        <Field label="Warn me at" value={warnAt} onChangeText={(v) => setWarnAt(v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="5" />
      </View>
      <Field label="Last day (optional, YYYY-MM-DD)" value={end} onChangeText={setEnd} placeholder="2026-12-13" maxLength={10} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Switch accessibilityLabel="Remind me if I haven’t marked a dose after 1 hour" value={missed} onValueChange={setMissed}
          trackColor={{ true: colors.accent }} />
        <Text style={[text.body, { flex: 1 }]}>Remind me if I haven’t marked a dose after 1 hour</Text>
      </View>
      <Text style={text.muted}>Reminders only. Always follow the dose your doctor or pharmacist gave you.</Text>
      <Button label={add.isPending ? 'Saving…' : 'Save medicine'} icon="checkmark" disabled={add.isPending} onPress={save} />
    </View>
  );
}

function AppointmentRow({ appt, last }: { appt: Appointment; last: boolean }) {
  const update = useUpdateAppointment();
  const remove = useDeleteAppointment();
  const d = new Date(appt.starts_at);
  const upcoming = appt.status === 'upcoming';
  const kind = KINDS.find((k) => k.key === appt.kind) ?? KINDS[KINDS.length - 1];
  const who = [appt.doctor, appt.specialty].filter(Boolean).join(' · ');
  return (
    <Row last={last}>
      <View style={[styles.dateBox, !upcoming && { backgroundColor: colors.chip }]} accessibilityLabel={kind.label}>
        <Text style={[styles.dateMon, !upcoming && { color: colors.body }]}>{d.toLocaleDateString([], { month: 'short' }).toUpperCase()}</Text>
        <Text style={[styles.dateDay, !upcoming && { color: colors.body }]}>{d.getDate()}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[text.strong, appt.status === 'cancelled' && { textDecorationLine: 'line-through' }]}>{appt.title}</Text>
        <Text style={text.muted}>
          {d.toLocaleDateString([], { weekday: 'short' })} {timeOf(appt.starts_at)}{appt.place ? ` · ${appt.place}` : ''}
          {!upcoming ? ` · ${appt.status === 'done' ? 'Done' : 'Cancelled'}` : ''}
        </Text>
        {(!!who || appt.kind !== 'other') && (
          <View style={styles.detail}>
            <Ionicons name={kind.icon} size={14} color={colors.muted} />
            <Text style={[text.muted, { flexShrink: 1 }]}>{[appt.kind !== 'other' ? kind.label : null, who || null].filter(Boolean).join(' · ')}</Text>
          </View>
        )}
        {!!appt.phone && (
          <Pressable accessibilityRole="link" accessibilityLabel={`Call ${appt.doctor ?? appt.title}`}
            onPress={() => void Linking.openURL(`tel:${appt.phone!.replace(/[^0-9+]/g, '')}`)} style={styles.detail}>
            <Ionicons name="call-outline" size={14} color={colors.accentDark} />
            <Text style={styles.phone}>{appt.phone}</Text>
          </Pressable>
        )}
        {!!appt.notes && <Text style={text.muted}>{appt.notes}</Text>}
      </View>
      {upcoming ? (
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Mark ${appt.title} as done`} style={styles.round}
            onPress={() => update.mutate({ id: appt.id, changes: { status: 'done' } })}>
            <Ionicons name="checkmark" size={17} color={colors.accentDark} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Cancel ${appt.title}`} style={styles.round}
            onPress={() => confirmAction(`Cancel ${appt.title}?`, 'Its reminders stop.', 'Cancel appointment',
              () => update.mutate({ id: appt.id, changes: { status: 'cancelled' } }))}>
            <Ionicons name="close" size={17} color={colors.body} />
          </Pressable>
        </View>
      ) : (
        <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${appt.title}`} style={styles.round}
          onPress={() => confirm(`Remove ${appt.title}?`, 'This can’t be undone.', () => remove.mutate(appt.id))}>
          <Ionicons name="trash-outline" size={17} color={colors.danger} />
        </Pressable>
      )}
    </Row>
  );
}

function AddAppointment({ onDone }: { onDone?: () => void }) {
  const add = useOneAtATime(useAddAppointment());
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [place, setPlace] = useState('');
  const [notes, setNotes] = useState('');
  const [doctor, setDoctor] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [phone, setPhone] = useState('');
  const [kind, setKind] = useState<AppointmentKind>('other');
  const save = () => {
    if (!title.trim()) return toast.error('What is the appointment?');
    if (phone.trim() && !/^[0-9+()\-. ]{3,30}$/.test(phone.trim())) return toast.error('The phone number can have digits, spaces and + ( ) - only');
    if (!ISO_DATE.test(date) || !HHMM.test(time)) return toast.error('Date as YYYY-MM-DD and time as HH:MM');
    const [y, mo, da] = date.split('-').map(Number);
    const [h, mi] = time.split(':').map(Number);
    const starts = new Date(y, mo - 1, da, h, mi);
    if (Number.isNaN(starts.getTime())) return toast.error('That date doesn’t exist');
    add.mutate({
      title: title.trim(), starts_at: starts.toISOString(), place: place.trim() || undefined, notes: notes.trim() || undefined,
      doctor: doctor.trim() || undefined, specialty: specialty.trim() || undefined, phone: phone.trim() || undefined, kind,
    }, {
      onSuccess: () => {
        setTitle(''); setDate(''); setTime(''); setPlace(''); setNotes('');
        setDoctor(''); setSpecialty(''); setPhone(''); setKind('other');
        onDone?.();
      },
    });
  };
  return (
    <View style={{ gap: 14 }}>
      <Field label="What" value={title} onChangeText={setTitle} placeholder="Dentist check-up" maxLength={120} />
      <View style={{ gap: 8 }}>
        <Text style={styles.label}>Type</Text>
        <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel="Type">
          {KINDS.map((k) => {
            const on = kind === k.key;
            return (
              <Pressable key={k.key} accessibilityRole="radio" aria-checked={on} onPress={() => setKind(k.key)}
                style={[styles.kindChip, on && styles.kindChipOn]}>
                <Ionicons name={k.icon} size={14} color={on ? '#fff' : colors.body} />
                <Text style={[styles.kindText, on && { color: '#fff' }]}>{k.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={styles.wrap}>
        <Field label="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} placeholder="2026-12-05" maxLength={10} />
        <Field label="Time (HH:MM)" value={time} onChangeText={setTime} placeholder="10:30" maxLength={5} />
      </View>
      <View style={styles.wrap}>
        <Field label="Doctor or clinic (optional)" value={doctor} onChangeText={setDoctor} placeholder="Dr Mehta" maxLength={120} />
        <Field label="Speciality (optional)" value={specialty} onChangeText={setSpecialty} placeholder="Dentistry" maxLength={80} />
      </View>
      <View style={styles.wrap}>
        <Field label="Where (optional)" value={place} onChangeText={setPlace} maxLength={200} />
        <Field label="Phone (optional)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+44 20 7946 0000" maxLength={30} />
      </View>
      <Field label="Notes (optional)" value={notes} onChangeText={setNotes} placeholder="No food after 10 pm" maxLength={500} />
      <Text style={text.muted}>You’ll get a reminder the evening before and an hour before.</Text>
      <Button label={add.isPending ? 'Saving…' : 'Save appointment'} icon="calendar-outline" disabled={add.isPending} onPress={save} />
    </View>
  );
}

function SectionHead({ title, addLabel, onAdd }: { title: string; addLabel: string; onAdd: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <SectionTitle>{title}</SectionTitle>
      <View style={{ minWidth: 150 }}><Button label={addLabel} icon="add" onPress={onAdd} /></View>
    </View>
  );
}

export default function Medicines() {
  const { wide } = useResponsive();
  const profile = useHealthProfile();
  const on = !!profile.data?.enabled;
  const meds = useMedications(on);
  const appts = useAppointments(on);
  const [adding, setAdding] = useState<'medicine' | 'appointment' | null>(null);

  if (profile.data && !on) {
    return (
      <Screen width="form" back title="Medicines" subtitle="Health Agent">
        <Card style={{ padding: 20, gap: 12 }}>
          <Text style={text.body}>Turn on the Health agent first.</Text>
          <View style={{ flexDirection: 'row' }}><Button label="Go to Health" onPress={() => router.push('/health')} /></View>
        </Card>
      </Screen>
    );
  }

  const taken = meds.data?.flatMap((m) => m.last_7_days).filter((d) => d.status === 'taken' || d.status === 'late').length ?? 0;
  const scheduled = meds.data?.flatMap((m) => m.last_7_days).filter((d) => d.status !== 'none' && d.status !== 'pending').length ?? 0;
  const upcoming = appts.data?.filter((a) => a.status === 'upcoming').length ?? 0;

  return (
    <Screen width={wide ? 'full' : 'form'} back title="Medicines & appointments" subtitle="Health Agent">
      {meds.data && (
        <Text style={text.body}>
          {scheduled ? `Last 7 days: taken on ${taken} of ${scheduled} days with doses` : 'No dose history yet'} · {upcoming} appointment{upcoming === 1 ? '' : 's'} coming up
        </Text>
      )}
      <View style={[styles.columns, !wide && { flexDirection: 'column' }]}>
        <View style={[styles.column, { flex: 1 }]}>
          <SectionHead title="Medicines" addLabel="Add a medicine" onAdd={() => setAdding('medicine')} />
          {meds.isLoading ? <ActivityIndicator color={colors.accent} />
            : meds.isError ? <LoadError what="your medicines" error={meds.error} onRetry={() => void meds.refetch()} />
              : meds.data?.length ? <PagedList items={meds.data} noun="medicines" card={false} render={(m) => <MedicationCard key={m.id} med={m} />} />
                : <Card style={{ padding: 18 }}><Text style={text.body}>No medicines yet. Add one to get reminders.</Text></Card>}
          {!!meds.data?.length && (
            <View style={styles.legend}>
              {(['taken', 'late', 'missed', 'skipped'] as const).map((k) => (
                <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View style={[styles.legendBox, { backgroundColor: MARK[k].bg }]} />
                  <Text style={text.muted}>{MARK[k].label[0].toUpperCase() + MARK[k].label.slice(1)}</Text>
                </View>
              ))}
            </View>
          )}

          <SectionHead title="Appointments" addLabel="Add an appointment" onAdd={() => setAdding('appointment')} />
          {appts.isLoading ? <ActivityIndicator color={colors.accent} />
            : appts.isError ? <LoadError what="your appointments" error={appts.error} onRetry={() => void appts.refetch()} />
            : appts.data?.length ? (
              <PagedList items={appts.data} noun="appointments" render={(a, last) => <AppointmentRow key={a.id} appt={a} last={last} />} />
            ) : <Card style={{ padding: 18 }}><Text style={text.body}>No appointments yet.</Text></Card>}
        </View>
      </View>
      <FormModal visible={adding === 'medicine'} title="Add a medicine" onClose={() => setAdding(null)}>
        <AddMedication onDone={() => setAdding(null)} />
      </FormModal>
      <FormModal visible={adding === 'appointment'} title="Add an appointment" onClose={() => setAdding(null)}>
        <AddAppointment onDone={() => setAdding(null)} />
      </FormModal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 12, fontWeight: '600', color: colors.body },
  error: { color: colors.danger, fontSize: 13 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.fg },
  columns: { flexDirection: 'row', gap: 20, alignItems: 'flex-start' },
  column: { gap: 12, minWidth: 0 },
  input: { height: 46, borderRadius: radius.sm, borderWidth: 1, borderColor: '#d9deea', backgroundColor: colors.surface, paddingHorizontal: 14, fontSize: 14, color: colors.fg },
  wrap: { flexDirection: 'row', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' },
  medCard: { padding: 18, gap: 16 },
  medHead: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  medName: { fontSize: 16, fontWeight: '700', color: colors.fg },
  medBody: { flexDirection: 'row', gap: 20, flexWrap: 'wrap' },
  icon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  round: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  dayMark: { flex: 1, maxWidth: 36, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  daySign: { fontSize: 12, fontWeight: '700' },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.lineSoft, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
  legend: { flexDirection: 'row', gap: 16, flexWrap: 'wrap' },
  legendBox: { width: 14, height: 14, borderRadius: 4 },
  timeChip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 12, borderRadius: 999, backgroundColor: colors.accentSoft },
  timeChipText: { fontSize: 13, fontWeight: '600', color: colors.accentDark },
  day: { flex: 1, height: 40, borderRadius: 12, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  dayOn: { backgroundColor: colors.fg, borderColor: colors.fg },
  dayText: { fontSize: 12, fontWeight: '600', color: colors.fg },
  dateBox: { width: 50, height: 54, borderRadius: 14, backgroundColor: ROSE_SOFT, alignItems: 'center', justifyContent: 'center' },
  dateMon: { fontSize: 11, fontWeight: '700', color: '#7d2239', letterSpacing: 0.6 },
  dateDay: { fontSize: 19, fontWeight: '700', color: '#7d2239', lineHeight: 21 },
  details: { gap: 3, marginTop: 4 },
  detail: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  phone: { fontSize: 13, fontWeight: '600', color: colors.accentDark },
  editBox: { gap: 12, padding: 14, borderRadius: radius.md, backgroundColor: colors.bg },
  kindChip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  kindChipOn: { backgroundColor: colors.fg, borderColor: colors.fg },
  kindText: { fontSize: 12, fontWeight: '600', color: colors.body },
});
