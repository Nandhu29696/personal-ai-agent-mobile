import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { PagedList } from '@/components/pager';
import { Button, Card, LoadError, Pill, Row, Screen, SectionTitle, text } from '@/components/ui';
import { confirmAction } from '@/core/confirm';
import {
  useAddLog,
  useDeleteLog,
  useHealthProfile,
  useMedicalInfo,
  useSaveMedicalInfo,
  useVitals,
  VITAL_KINDS,
  type BloodGroup,
  type HealthLog,
  type LogInput,
  type MedicalInfo,
  type SugarContext,
  type VitalKind,
} from '@/core/health';
import { useResponsive } from '@/core/responsive';
import { toast } from '@/core/toast';
import { AGENTS, colors, radius, type IconName } from '@/core/theme';
import { useOneAtATime } from '@/core/use-one-at-a-time';

const ROSE = AGENTS.health.color;
const ROSE_SOFT = AGENTS.health.soft;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const BLOOD_GROUPS: BloodGroup[] = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

const VITAL: Record<VitalKind, { label: string; icon: IconName; color: string; soft: string }> = {
  blood_pressure: { label: 'Blood pressure', icon: 'pulse-outline', color: '#a3324e', soft: '#f8e3e8' },
  pulse: { label: 'Pulse', icon: 'heart-outline', color: '#b5473a', soft: '#fbe6e1' },
  blood_sugar: { label: 'Blood sugar', icon: 'water-outline', color: '#5d4291', soft: '#ebe4f5' },
  temperature: { label: 'Temperature', icon: 'thermometer-outline', color: '#8a6214', soft: '#f8eed5' },
};

const CONTEXTS: { key: SugarContext; label: string }[] = [
  { key: 'fasting', label: 'Fasting' },
  { key: 'before_meal', label: 'Before a meal' },
  { key: 'after_meal', label: 'After a meal' },
  { key: 'bedtime', label: 'Bedtime' },
  { key: 'random', label: 'Any time' },
];

/** A reading as it was typed: 128/84 mmHg, 5.4 mmol/L, 98.6 °F. */
function reading(log: HealthLog): string {
  const d = log.data as Record<string, unknown>;
  switch (log.kind) {
    case 'blood_pressure':
      return `${d.systolic}/${d.diastolic} mmHg`;
    case 'pulse':
      return `${log.amount} bpm`;
    case 'blood_sugar':
      return `${d.value ?? log.amount} ${d.unit ?? 'mg/dL'}`;
    case 'temperature':
      return `${d.value ?? log.amount} °${d.unit ?? 'C'}`;
    default:
      return String(log.amount ?? '');
  }
}

function when(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

function age(birth: string): number | null {
  const b = new Date(`${birth}T12:00:00`);
  if (Number.isNaN(b.getTime())) return null;
  const now = new Date();
  let years = now.getFullYear() - b.getFullYear();
  if (now.getMonth() < b.getMonth() || (now.getMonth() === b.getMonth() && now.getDate() < b.getDate())) years -= 1;
  return years;
}

function Field(props: React.ComponentProps<typeof TextInput> & { label: string }) {
  const { label, style, ...rest } = props;
  return (
    <View style={{ gap: 6, flex: 1, minWidth: 130 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={colors.muted} style={[styles.input, style]} {...rest} />
    </View>
  );
}

function Chips<T extends string>({ items, value, onChange, label }: {
  items: { key: T; label: string }[]; value: T | null; onChange: (v: T | null) => void; label: string;
}) {
  return (
    <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {items.map((it) => {
        const on = value === it.key;
        return (
          <Pressable key={it.key} accessibilityRole="radio" aria-checked={on}
            onPress={() => onChange(on ? null : it.key)} style={[styles.chip, on && styles.chipOn]}>
            <Text style={[styles.chipText, on && { color: '#fff' }]}>{it.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Allergies and conditions: type one, press Add; tap × to remove. */
function TagList({ label, items, onChange, placeholder }: {
  label: string; items: string[]; onChange: (v: string[]) => void; placeholder: string;
}) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const v = draft.trim();
    if (!v) return;
    if (v.length > 80) return toast.error('Keep each item under 80 characters');
    if (items.length >= 20) return toast.error('Up to 20 items');
    if (!items.some((i) => i.toLowerCase() === v.toLowerCase())) onChange([...items, v]);
    setDraft('');
  };
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.wrap}>
        {items.map((i) => (
          <View key={i} style={styles.tag}>
            <Text style={styles.tagText}>{i}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${i}`} hitSlop={8} onPress={() => onChange(items.filter((x) => x !== i))}>
              <Ionicons name="close" size={15} color="#7d2239" />
            </Pressable>
          </View>
        ))}
      </View>
      <View style={[styles.wrap, { flexWrap: 'nowrap' }]}>
        <TextInput accessibilityLabel={`Add to ${label.toLowerCase()}`} value={draft} onChangeText={setDraft} onSubmitEditing={add}
          placeholder={placeholder} placeholderTextColor={colors.muted} maxLength={80} style={[styles.input, { flex: 1 }]} />
        <Button label="Add" variant="secondary" icon="add" onPress={add} />
      </View>
    </View>
  );
}

// ---- medical info -----------------------------------------------------------------------

function MedicalEdit({ initial, onDone }: { initial: MedicalInfo; onDone: () => void }) {
  const save = useOneAtATime(useSaveMedicalInfo());
  const [height, setHeight] = useState(initial.height_cm ? String(initial.height_cm) : '');
  const [birth, setBirth] = useState(initial.birth_date ?? '');
  const [group, setGroup] = useState<BloodGroup | null>(initial.blood_group);
  const [allergies, setAllergies] = useState(initial.allergies);
  const [conditions, setConditions] = useState(initial.conditions);
  const [contactName, setContactName] = useState(initial.emergency_contact?.name ?? '');
  const [contactPhone, setContactPhone] = useState(initial.emergency_contact?.phone ?? '');
  const [relation, setRelation] = useState(initial.emergency_contact?.relation ?? '');

  const submit = () => {
    const h = height ? Number(height.replace(',', '.')) : null;
    if (h != null && !(h >= 40 && h <= 250)) return toast.error('Height is in cm, 40 to 250');
    if (birth && !ISO_DATE.test(birth)) return toast.error('Date of birth: YYYY-MM-DD');
    if (!!contactName.trim() !== !!contactPhone.trim()) return toast.error('An emergency contact needs a name and a phone number');
    if (contactPhone && !/^[0-9+()\-. ]{3,30}$/.test(contactPhone.trim())) return toast.error('The phone number can have digits, spaces and + ( ) - only');
    save.mutate({
      height_cm: h,
      birth_date: birth || null,
      blood_group: group,
      allergies,
      conditions,
      emergency_contact: contactName.trim()
        ? { name: contactName.trim(), phone: contactPhone.trim(), relation: relation.trim() || null }
        : null,
    }, { onSuccess: onDone });
  };

  return (
    <View style={{ gap: 16 }}>
      <View style={styles.wrap}>
        <Field label="Height (cm)" value={height} onChangeText={(v) => setHeight(v.replace(/[^0-9.,]/g, ''))} keyboardType="decimal-pad" placeholder="170" maxLength={5} />
        <Field label="Date of birth (YYYY-MM-DD)" value={birth} onChangeText={setBirth} placeholder="1988-04-02" maxLength={10} />
      </View>
      <View style={{ gap: 8 }}>
        <Text style={styles.label}>Blood group</Text>
        <Chips label="Blood group" items={BLOOD_GROUPS.map((g) => ({ key: g, label: g }))} value={group} onChange={setGroup} />
      </View>
      <TagList label="Allergies" items={allergies} onChange={setAllergies} placeholder="Penicillin" />
      <TagList label="Ongoing conditions" items={conditions} onChange={setConditions} placeholder="Asthma" />
      <View style={{ gap: 8 }}>
        <Text style={styles.label}>Emergency contact</Text>
        <View style={styles.wrap}>
          <Field label="Name" value={contactName} onChangeText={setContactName} placeholder="Priya Shah" maxLength={100} />
          <Field label="Phone" value={contactPhone} onChangeText={setContactPhone} keyboardType="phone-pad" placeholder="+44 7700 900123" maxLength={30} />
          <Field label="Relation (optional)" value={relation} onChangeText={setRelation} placeholder="Sister" maxLength={50} />
        </View>
      </View>
      <View style={[styles.wrap, { justifyContent: 'flex-end' }]}>
        <Button label="Cancel" variant="secondary" onPress={onDone} />
        <Button label={save.isPending ? 'Saving…' : 'Save'} icon="checkmark" disabled={save.isPending} onPress={submit} />
      </View>
    </View>
  );
}

function Fact({ icon, label, children, last }: { icon: IconName; label: string; children: React.ReactNode; last?: boolean }) {
  return (
    <Row last={last}>
      <Ionicons name={icon} size={18} color={colors.muted} />
      <Text style={styles.factLabel}>{label}</Text>
      <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
    </Row>
  );
}

function Medical() {
  const info = useMedicalInfo(true);
  const [editing, setEditing] = useState(false);
  if (info.isLoading) return <ActivityIndicator color={colors.accent} />;
  if (info.isError || !info.data) return <LoadError what="your medical info" error={info.error} onRetry={() => void info.refetch()} />;
  const m = info.data;
  const empty = !m.height_cm && !m.birth_date && !m.blood_group && !m.allergies.length && !m.conditions.length && !m.emergency_contact;
  const years = m.birth_date ? age(m.birth_date) : null;
  const none = <Text style={[text.body, { color: colors.muted }]}>Not added</Text>;

  return (
    <Card style={{ padding: 18, gap: 12 }}>
      <View style={styles.cardHead}>
        <View style={[styles.icon, { backgroundColor: ROSE_SOFT }]}><Ionicons name="id-card-outline" size={20} color={ROSE} /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>Medical info</Text>
          <Text style={text.muted}>{m.updated_at ? `Updated ${new Date(m.updated_at).toLocaleDateString()}` : 'Handy to show a doctor or in an emergency'}</Text>
        </View>
        {!editing && <Button label={empty ? 'Add' : 'Edit'} icon={empty ? 'add' : 'create-outline'} variant="secondary" onPress={() => setEditing(true)} />}
      </View>
      {editing ? <MedicalEdit initial={m} onDone={() => setEditing(false)} /> : empty ? (
        <Text style={text.body}>Add your blood group, allergies, ongoing conditions and someone to call in an emergency.</Text>
      ) : (
        <View>
          <Fact icon="water-outline" label="Blood group">{m.blood_group ? <Text style={text.strong}>{m.blood_group}</Text> : none}</Fact>
          <Fact icon="alert-circle-outline" label="Allergies">
            {m.allergies.length ? <View style={styles.wrap}>{m.allergies.map((a) => <Pill key={a} label={a} color="#8a3220" bg={colors.dangerSoft} />)}</View> : none}
          </Fact>
          <Fact icon="medical-outline" label="Conditions">
            {m.conditions.length ? <View style={styles.wrap}>{m.conditions.map((c) => <Pill key={c} label={c} color={colors.body} bg={colors.chip} />)}</View> : none}
          </Fact>
          <Fact icon="body-outline" label="Height">{m.height_cm ? <Text style={text.body}>{m.height_cm} cm</Text> : none}</Fact>
          <Fact icon="calendar-outline" label="Born">
            {m.birth_date ? <Text style={text.body}>{new Date(`${m.birth_date}T12:00:00`).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' })}{years != null ? ` (${years})` : ''}</Text> : none}
          </Fact>
          <Fact icon="call-outline" label="Emergency" last>
            {m.emergency_contact ? (
              <View style={styles.contact}>
                <Text style={text.strong}>{m.emergency_contact.name}{m.emergency_contact.relation ? <Text style={text.muted}>  {m.emergency_contact.relation}</Text> : null}</Text>
                <Pressable accessibilityRole="link" accessibilityLabel={`Call ${m.emergency_contact.name}`}
                  onPress={() => void Linking.openURL(`tel:${m.emergency_contact!.phone.replace(/[^0-9+]/g, '')}`)}>
                  <Text style={styles.link}>{m.emergency_contact.phone}</Text>
                </Pressable>
              </View>
            ) : none}
          </Fact>
        </View>
      )}
    </Card>
  );
}

// ---- vitals -----------------------------------------------------------------------------

function AddReading() {
  const add = useOneAtATime(useAddLog());
  const [kind, setKind] = useState<VitalKind>('blood_pressure');
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [sugarUnit, setSugarUnit] = useState<'mg/dL' | 'mmol/L'>('mg/dL');
  const [tempUnit, setTempUnit] = useState<'C' | 'F'>('C');
  const [context, setContext] = useState<SugarContext | null>(null);
  const num = (v: string) => Number(v.replace(',', '.'));
  const clean = (v: string) => v.replace(/[^0-9.,]/g, '');

  const submit = () => {
    let body: LogInput;
    if (kind === 'blood_pressure') {
      const [sys, dia] = [num(a), num(b)];
      if (!(sys >= 60 && sys <= 260 && dia >= 30 && dia <= 160)) return toast.error('Enter both figures, like 120 and 80');
      if (dia >= sys) return toast.error('The first figure (systolic) is the higher one');
      body = { kind, systolic: Math.round(sys), diastolic: Math.round(dia) };
    } else if (kind === 'pulse') {
      if (!(num(a) >= 25 && num(a) <= 250)) return toast.error('Pulse is beats per minute, 25 to 250');
      body = { kind, amount: Math.round(num(a)) };
    } else if (kind === 'blood_sugar') {
      const [low, high] = sugarUnit === 'mmol/L' ? [1, 35] : [20, 600];
      if (!(num(a) >= low && num(a) <= high)) return toast.error(`Blood sugar in ${sugarUnit} is ${low} to ${high}`);
      body = { kind, amount: num(a), unit: sugarUnit, context: context ?? 'random' };
    } else {
      const [low, high] = tempUnit === 'F' ? [86, 113] : [30, 45];
      if (!(num(a) >= low && num(a) <= high)) return toast.error(`Temperature in °${tempUnit} is ${low} to ${high}`);
      body = { kind, amount: num(a), unit: tempUnit };
    }
    add.mutate(body, { onSuccess: () => { setA(''); setB(''); setContext(null); } });
  };

  return (
    <Card style={{ padding: 18, gap: 14 }}>
      <Text style={styles.cardTitle}>Add a reading</Text>
      <View style={styles.wrap} accessibilityRole="tablist">
        {VITAL_KINDS.map((k) => {
          const on = k === kind;
          return (
            <Pressable key={k} accessibilityRole="tab" aria-selected={on}
              onPress={() => { setKind(k); setA(''); setB(''); }}
              style={[styles.kindTab, on && { backgroundColor: VITAL[k].color, borderColor: VITAL[k].color }]}>
              <Ionicons name={VITAL[k].icon} size={15} color={on ? '#fff' : VITAL[k].color} />
              <Text style={[styles.chipText, on && { color: '#fff' }]}>{VITAL[k].label}</Text>
            </Pressable>
          );
        })}
      </View>
      {kind === 'blood_pressure' && (
        <View style={styles.wrap}>
          <Field label="Systolic (top)" value={a} onChangeText={(v) => setA(clean(v))} keyboardType="number-pad" placeholder="120" maxLength={3} />
          <Field label="Diastolic (bottom)" value={b} onChangeText={(v) => setB(clean(v))} keyboardType="number-pad" placeholder="80" maxLength={3} onSubmitEditing={submit} />
        </View>
      )}
      {kind === 'pulse' && (
        <Field label="Beats per minute" value={a} onChangeText={(v) => setA(clean(v))} keyboardType="number-pad" placeholder="64" maxLength={3} onSubmitEditing={submit} />
      )}
      {kind === 'blood_sugar' && (
        <>
          <View style={[styles.wrap, { alignItems: 'flex-end' }]}>
            <Field label={`Reading (${sugarUnit})`} value={a} onChangeText={(v) => setA(clean(v))} keyboardType="decimal-pad"
              placeholder={sugarUnit === 'mg/dL' ? '95' : '5.3'} maxLength={5} />
            <Chips label="Unit" items={[{ key: 'mg/dL' as const, label: 'mg/dL' }, { key: 'mmol/L' as const, label: 'mmol/L' }]}
              value={sugarUnit} onChange={(v) => v && setSugarUnit(v)} />
          </View>
          <View style={{ gap: 8 }}>
            <Text style={styles.label}>When was it taken?</Text>
            <Chips label="When was it taken" items={CONTEXTS} value={context} onChange={setContext} />
          </View>
        </>
      )}
      {kind === 'temperature' && (
        <View style={[styles.wrap, { alignItems: 'flex-end' }]}>
          <Field label={`Temperature (°${tempUnit})`} value={a} onChangeText={(v) => setA(clean(v))} keyboardType="decimal-pad"
            placeholder={tempUnit === 'C' ? '36.8' : '98.2'} maxLength={5} onSubmitEditing={submit} />
          <Chips label="Unit" items={[{ key: 'C' as const, label: '°C' }, { key: 'F' as const, label: '°F' }]}
            value={tempUnit} onChange={(v) => v && setTempUnit(v)} />
        </View>
      )}
      <Button label={add.isPending ? 'Saving…' : 'Save reading'} icon="checkmark" disabled={add.isPending} onPress={submit} />
    </Card>
  );
}

function Latest({ logs }: { logs: HealthLog[] }) {
  return (
    <View style={styles.tiles}>
      {VITAL_KINDS.map((k) => {
        const last = logs.find((l) => l.kind === k);
        const v = VITAL[k];
        return (
          <Card key={k} style={styles.tile}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={[styles.tileIcon, { backgroundColor: v.soft }]}><Ionicons name={v.icon} size={16} color={v.color} /></View>
              <Text style={text.muted}>{v.label}</Text>
            </View>
            <Text style={styles.tileValue}>{last ? reading(last) : '–'}</Text>
            <Text style={text.muted}>{last ? when(last.logged_at) : 'No readings yet'}</Text>
          </Card>
        );
      })}
    </View>
  );
}

function ReadingRow({ log, last }: { log: HealthLog; last: boolean }) {
  const remove = useDeleteLog();
  const v = VITAL[log.kind as VitalKind];
  const ctx = log.kind === 'blood_sugar' ? CONTEXTS.find((c) => c.key === (log.data as { context?: string }).context) : undefined;
  return (
    <Row last={last}>
      <View style={[styles.tileIcon, { backgroundColor: v.soft }]}><Ionicons name={v.icon} size={16} color={v.color} /></View>
      <View style={{ flex: 1 }}>
        <Text style={text.strong}>{reading(log)}</Text>
        <Text style={text.muted}>{v.label} · {when(log.logged_at)}{ctx && ctx.key !== 'random' ? ` · ${ctx.label}` : ''}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${v.label} ${reading(log)}`} style={styles.round}
        onPress={() => confirmAction('Remove this reading?', `${v.label}: ${reading(log)}`, 'Remove', () => remove.mutate(log.id))}>
        <Ionicons name="trash-outline" size={16} color={colors.danger} />
      </Pressable>
    </Row>
  );
}

function Vitals() {
  const vitals = useVitals(true);
  const [filter, setFilter] = useState<VitalKind | null>(null);
  if (vitals.isLoading) return <ActivityIndicator color={colors.accent} />;
  if (vitals.isError || !vitals.data) return <LoadError what="your readings" error={vitals.error} onRetry={() => void vitals.refetch()} />;
  const shown = filter ? vitals.data.filter((l) => l.kind === filter) : vitals.data;
  return (
    <View style={{ gap: 12 }}>
      <Latest logs={vitals.data} />
      <View style={styles.cardHead}>
        <Text style={[styles.cardTitle, { flex: 1 }]}>Last 90 days</Text>
      </View>
      <Chips label="Show" items={VITAL_KINDS.map((k) => ({ key: k, label: VITAL[k].label }))} value={filter} onChange={setFilter} />
      {shown.length ? (
        <PagedList items={shown} noun="readings" resetKey={filter} render={(l, last) => <ReadingRow key={l.id} log={l} last={last} />} />
      ) : (
        <Card style={{ padding: 18 }}><Text style={text.body}>No readings{filter ? ` of ${VITAL[filter].label.toLowerCase()}` : ''} yet.</Text></Card>
      )}
    </View>
  );
}

export default function Records() {
  const { wide } = useResponsive();
  const profile = useHealthProfile();
  const on = !!profile.data?.enabled;

  if (profile.data && !on) {
    return (
      <Screen width="form" back title="Health records" subtitle="Health Agent">
        <Card style={{ padding: 20, gap: 12 }}>
          <Text style={text.body}>Turn on the Health agent first.</Text>
          <View style={{ flexDirection: 'row' }}><Button label="Go to Health" onPress={() => router.push('/health')} /></View>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen width={wide ? 'full' : 'form'} back title="Health records" subtitle="Health Agent">
      {!profile.data ? <ActivityIndicator color={colors.accent} /> : (
        <>
          <View style={styles.privacy}>
            <Ionicons name="lock-closed-outline" size={18} color={colors.body} />
            <Text style={[text.muted, { flex: 1 }]}>
              Kept encrypted and only for you. Personal AI Agent doesn’t interpret readings or send them to an AI. Talk to your doctor about what they mean.
            </Text>
          </View>
          <View style={[styles.columns, !wide && { flexDirection: 'column' }]}>
            <View style={[styles.column, { flex: 3 }]}>
              <SectionTitle>Vitals</SectionTitle>
              <Vitals />
            </View>
            <View style={[styles.column, { flex: 2 }]}>
              <AddReading />
              <Medical />
            </View>
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 12, fontWeight: '600', color: colors.body },
  link: { fontSize: 14, fontWeight: '600', color: colors.accentDark },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.fg },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  columns: { flexDirection: 'row', gap: 20, alignItems: 'flex-start' },
  column: { gap: 12, minWidth: 0 },
  input: { height: 46, borderRadius: radius.sm, borderWidth: 1, borderColor: '#d9deea', backgroundColor: colors.surface, paddingHorizontal: 14, fontSize: 14, color: colors.fg },
  wrap: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' },
  chip: { height: 36, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: colors.line, justifyContent: 'center', backgroundColor: colors.surface },
  chipOn: { backgroundColor: colors.fg, borderColor: colors.fg },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.body },
  kindTab: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 12, borderRadius: 999, backgroundColor: ROSE_SOFT },
  tagText: { fontSize: 13, fontWeight: '600', color: '#7d2239' },
  icon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  factLabel: { width: 86, fontSize: 12, fontWeight: '600', color: colors.muted },
  contact: { gap: 2 },
  round: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { flexGrow: 1, flexBasis: 150, padding: 14, gap: 6 },
  tileIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  tileValue: { fontSize: 19, fontWeight: '700', color: colors.fg, letterSpacing: -0.3 },
  privacy: { flexDirection: 'row', gap: 10, padding: 14, borderRadius: radius.md, backgroundColor: colors.bg, alignItems: 'center' },
});
