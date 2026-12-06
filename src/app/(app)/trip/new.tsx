import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type ViewStyle } from 'react-native';

import { DateField } from '@/components/trip/date-field';
import { STYLES, addDays, fromIso, interestIcon, iso, nightsLabel, travellersLabel } from '@/components/trip/meta';
import { Button, Card, Screen, SectionTitle, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import { formatTripDates, useCreateTrip, usePlaceSearch, useTravelInterests, type BudgetStyle, type PlaceSearchResult } from '@/core/queries';
import { useResponsive } from '@/core/responsive';
import { AGENTS, colors, radius, type IconName } from '@/core/theme';
import { useOneAtATime } from '@/core/use-one-at-a-time';

const GREEN = AGENTS.travel.color;
const GREEN_SOFT = AGENTS.travel.soft;
// The web keeps the summary in view while the form scrolls.
const STICKY = { position: 'sticky', top: 16 } as unknown as ViewStyle;

function quickStarts(): { label: string; date: Date }[] {
  const today = new Date();
  const toFriday = (5 - today.getDay() + 7) % 7 || 7;
  return [
    { label: 'Next weekend', date: addDays(today, toFriday) },
    { label: 'In 2 weeks', date: addDays(today, 14) },
    { label: 'In a month', date: addDays(today, 30) },
  ];
}

function Chip({ label, icon, active, onPress }: { label: string; icon?: IconName; active: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress}
      style={[styles.chip, active && { backgroundColor: GREEN, borderColor: GREEN }]}>
      {icon && <Ionicons name={icon} size={15} color={active ? '#fff' : GREEN} />}
      <Text style={[styles.chipText, active && { color: '#fff' }]}>{label}</Text>
    </Pressable>
  );
}

function Stepper({ label, value, min, max, shown, onChange }: {
  label: string; value: number; min: number; max: number; shown: string; onChange: (v: number) => void;
}) {
  return (
    <View style={styles.between}>
      <View style={{ flex: 1 }}>
        <Text style={text.strong}>{label}</Text>
        <Text style={text.muted}>{shown}</Text>
      </View>
      <View style={styles.stepper}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Fewer ${label.toLowerCase()}`} disabled={value <= min}
          onPress={() => onChange(value - 1)} style={[styles.stepBtn, value <= min && { opacity: 0.4 }]}>
          <Ionicons name="remove" size={20} color={colors.fg} />
        </Pressable>
        <Text style={styles.stepValue} accessibilityLabel={`${label}: ${value}`}>{value}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`More ${label.toLowerCase()}`} disabled={value >= max}
          onPress={() => onChange(value + 1)} style={[styles.stepBtn, value >= max && { opacity: 0.4 }]}>
          <Ionicons name="add" size={20} color={colors.fg} />
        </Pressable>
      </View>
    </View>
  );
}

function Destination({ place, onPick }: { place: PlaceSearchResult | null; onPick: (p: PlaceSearchResult | null) => void }) {
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  // Search as you type, once typing pauses, so each keystroke isn't a request.
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 350);
    return () => clearTimeout(timer);
  }, [query]);
  const search = usePlaceSearch(debounced, !place);
  const settled = debounced === query.trim();

  if (place) {
    return (
      <Card style={styles.picked}>
        <View style={styles.pin}><Ionicons name="location" size={20} color={GREEN} /></View>
        <Text style={[text.strong, { flex: 1 }]}>{place.name}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Change destination" onPress={() => onPick(null)} hitSlop={8}>
          <Text style={styles.link}>Change</Text>
        </Pressable>
      </Card>
    );
  }
  const results = debounced.length >= 2 ? search.data ?? [] : [];
  return (
    <Card style={{ padding: 14, gap: 8 }}>
      <View>
        <Ionicons name="search" size={18} color={colors.muted} style={styles.searchIcon} />
        <TextInput value={query} onChangeText={setQuery} returnKeyType="search" autoCorrect={false}
          placeholder="Search a city or region" placeholderTextColor={colors.muted}
          style={[styles.input, { paddingLeft: 40 }]} accessibilityLabel="Destination" />
        {search.isFetching && <ActivityIndicator color={GREEN} style={styles.searchSpinner} />}
      </View>
      {search.isError && <Text style={styles.error}>{errorMessage(search.error)}</Text>}
      {results.map((r) => (
        <Pressable key={`${r.name}|${r.latitude},${r.longitude}`} accessibilityRole="button" accessibilityLabel={`Choose ${r.name}`}
          onPress={() => onPick(r)}
          style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.result, hovered && { backgroundColor: GREEN_SOFT }]}>
          <Ionicons name="location-outline" size={18} color={GREEN} />
          <Text style={[text.body, { flex: 1 }]}>{r.name}</Text>
        </Pressable>
      ))}
      {settled && debounced.length >= 2 && search.isSuccess && results.length === 0 && (
        <Text style={text.muted}>No places match “{debounced}”. Try the nearest city.</Text>
      )}
    </Card>
  );
}

const STEPS = ['Checking the forecast', 'Drafting your days', 'Estimating the budget'];

/** Planning takes a few seconds (the model writes the days), so show it's working. */
function Planning() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 2000);
    return () => clearInterval(timer);
  }, []);
  return (
    <View style={{ gap: 8 }} accessibilityLiveRegion="polite" accessibilityLabel="Planning your trip">
      {STEPS.map((label, i) => (
        <View key={label} style={styles.stepRow}>
          {i < step ? <Ionicons name="checkmark-circle" size={18} color={GREEN} />
            : i === step ? <ActivityIndicator size="small" color={GREEN} />
              : <Ionicons name="ellipse-outline" size={18} color={colors.line} />}
          <Text style={[text.body, i > step && { color: colors.muted }]}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

export default function NewTrip() {
  const { wide } = useResponsive();
  const params = useLocalSearchParams<{ name?: string; lat?: string; lon?: string; tz?: string; cc?: string }>();
  const [place, setPlace] = useState<PlaceSearchResult | null>(
    params.name && params.lat && params.lon
      ? { name: params.name, latitude: Number(params.lat), longitude: Number(params.lon), timezone: params.tz ?? 'UTC', country_code: params.cc ?? null }
      : null,
  );
  const today = iso(new Date());
  const [start, setStart] = useState(iso(addDays(new Date(), 14)));
  const [nights, setNights] = useState(3);
  const [travellers, setTravellers] = useState(2);
  const [style, setStyle] = useState<BudgetStyle>('mid');
  const [interests, setInterests] = useState<string[]>([]);
  const [notes, setNotes] = useState('');

  const allInterests = useTravelInterests();
  const create = useOneAtATime(useCreateTrip());
  const startDate = fromIso(start);
  const tooEarly = startDate !== null && start < today;
  const end = startDate ? iso(addDays(startDate, nights)) : null;
  const canCreate = !!place && !!startDate && !tooEarly && !create.isPending;

  const submit = () => {
    if (!place || !startDate || !end || create.isPending) return;
    create.mutate(
      {
        destination: place.name, country_code: place.country_code ?? null, latitude: place.latitude,
        longitude: place.longitude, timezone: place.timezone, start_date: start,
        end_date: end, travellers, budget_style: style, interests, notes: notes.trim(),
      },
      { onSuccess: (trip) => router.replace(`/trip/${trip.id}`) },
    );
  };

  const form = (
    <View style={{ gap: 14 }}>
      <SectionTitle>Where to?</SectionTitle>
      <Destination place={place} onPick={setPlace} />

      <SectionTitle>When</SectionTitle>
      <Card style={{ padding: 14, gap: 14 }}>
        <View style={styles.wrap}>
          {quickStarts().map((q) => (
            <Chip key={q.label} label={q.label} icon="flash-outline" active={start === iso(q.date)} onPress={() => setStart(iso(q.date))} />
          ))}
        </View>
        <View style={styles.between}>
          <Text style={text.strong}>Leaving</Text>
          <DateField label="Start date" value={start} min={today} onChange={setStart} />
        </View>
        {tooEarly && <Text style={styles.error}>That date has passed.</Text>}
        <Stepper label="Nights" value={nights} min={0} max={29} onChange={setNights}
          shown={end ? `${nightsLabel(nights)} · ${formatTripDates(start, end)}` : nightsLabel(nights)} />
        <Stepper label="Travellers" value={travellers} min={1} max={12} onChange={setTravellers} shown={travellersLabel(travellers)} />
      </Card>

      <SectionTitle>Travel style</SectionTitle>
      <View style={[styles.styles, wide && { flexDirection: 'row' }]} accessibilityRole="radiogroup">
        {STYLES.map((s) => {
          const active = style === s.key;
          return (
            <Pressable key={s.key} accessibilityRole="radio" accessibilityState={{ checked: active }} accessibilityLabel={s.label}
              onPress={() => setStyle(s.key)} style={[styles.styleCard, wide && { flex: 1 }, active && styles.styleActive]}>
              <Ionicons name={s.icon} size={22} color={active ? GREEN : colors.muted} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={text.strong}>{s.label}</Text>
                <Text style={text.muted}>{s.note}</Text>
              </View>
              {active && <Ionicons name="checkmark-circle" size={20} color={GREEN} />}
            </Pressable>
          );
        })}
      </View>

      <SectionTitle>What do you enjoy?</SectionTitle>
      <Card style={{ padding: 14, gap: 12 }}>
        <View style={styles.wrap}>
          {(allInterests.data ?? []).map((i) => (
            <Chip key={i.key} label={i.label} icon={interestIcon(i.key)} active={interests.includes(i.key)}
              onPress={() => setInterests((cur) => (cur.includes(i.key) ? cur.filter((x) => x !== i.key) : [...cur, i.key]))} />
          ))}
        </View>
        <TextInput value={notes} onChangeText={setNotes} placeholder="Anything else? e.g. vegetarian, slow mornings"
          placeholderTextColor={colors.muted} style={[styles.input, { minHeight: 70, textAlignVertical: 'top', paddingTop: 10 }]}
          multiline maxLength={500} accessibilityLabel="Notes for the plan" />
      </Card>
    </View>
  );

  const summary = (
    <Card style={styles.summary}>
      <Text style={styles.summaryTitle}>{place ? place.name : 'Choose a destination'}</Text>
      <View style={{ gap: 8 }}>
        <SummaryLine icon="calendar-outline" label={end ? `${formatTripDates(start, end)} · ${nightsLabel(nights)}` : 'Pick a date'} />
        <SummaryLine icon="people-outline" label={travellersLabel(travellers)} />
        <SummaryLine icon={STYLES.find((s) => s.key === style)!.icon} label={STYLES.find((s) => s.key === style)!.label} />
        {interests.length > 0 && (
          <SummaryLine icon="heart-outline"
            label={(allInterests.data ?? []).filter((i) => interests.includes(i.key)).map((i) => i.label).join(', ')} />
        )}
      </View>
      {create.isPending ? <Planning /> : (
        <Button label="Plan this trip" icon="airplane-outline" color={GREEN} disabled={!canCreate} onPress={submit} />
      )}
      {create.isError && <Text style={styles.error} accessibilityRole="alert">{errorMessage(create.error)}</Text>}
      <Text style={text.muted}>Personal AI Agent drafts a day-by-day plan and a budget estimate. Nothing is booked.</Text>
    </Card>
  );

  return (
    <Screen width={wide ? 'content' : 'form'} title="Plan a trip" back>
      {wide ? (
        <View style={styles.columns}>
          <View style={{ flex: 1, minWidth: 0 }}>{form}</View>
          <View style={[styles.aside, STICKY]}>{summary}</View>
        </View>
      ) : (
        <>
          {form}
          {summary}
        </>
      )}
    </Screen>
  );
}

function SummaryLine({ icon, label }: { icon: IconName; label: string }) {
  return (
    <View style={styles.stepRow}>
      <Ionicons name={icon} size={17} color={GREEN} />
      <Text style={[text.body, { flex: 1 }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 22 },
  aside: { width: 340, marginTop: 30 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 38, paddingHorizontal: 12, borderRadius: 99, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.fg },
  input: { minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 12, fontSize: 15, color: colors.fg, backgroundColor: colors.surface },
  searchIcon: { position: 'absolute', left: 14, top: 14, zIndex: 1 },
  searchSpinner: { position: 'absolute', right: 12, top: 13 },
  result: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 8, borderRadius: 10 },
  picked: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  pin: { width: 40, height: 40, borderRadius: 20, backgroundColor: GREEN_SOFT, alignItems: 'center', justifyContent: 'center' },
  link: { color: colors.accentDark, fontWeight: '600', fontSize: 13 },
  error: { color: colors.danger, fontSize: 13 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stepBtn: { width: 44, height: 44, borderRadius: 12, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  stepValue: { width: 36, textAlign: 'center', fontSize: 16, fontWeight: '700', color: colors.fg, fontVariant: ['tabular-nums'] },
  styles: { gap: 10 },
  styleCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  styleActive: { borderColor: GREEN, backgroundColor: GREEN_SOFT },
  summary: { padding: 16, gap: 14 },
  summaryTitle: { fontSize: 18, fontWeight: '700', color: colors.fg },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
