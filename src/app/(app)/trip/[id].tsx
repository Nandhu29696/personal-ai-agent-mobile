import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, Share, StyleSheet, Switch, Text, View, type ViewStyle } from 'react-native';

import { dayParts, interestIcon, nightsLabel, travellersLabel } from '@/components/trip/meta';
import { PageTop, Pager, usePaged } from '@/components/pager';
import { Button, Card, Row, Screen, SectionTitle, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import { confirmAction } from '@/core/confirm';
import {
  formatTripDates,
  tripWhen,
  useDeleteTrip,
  usePackingList,
  useReplanTrip,
  useTrip,
  useTravelInterests,
  useTripForecast,
  useUpdateTrip,
  type ItineraryDay,
  type TripDetail,
  type TripForecast,
} from '@/core/queries';
import { useResponsive } from '@/core/responsive';
import { AGENTS, colors, radius, type IconName } from '@/core/theme';
import { toast } from '@/core/toast';
import { weatherIcon } from '@/core/weather-icons';

const GREEN = AGENTS.travel.color;
const GREEN_SOFT = AGENTS.travel.soft;
const STICKY = { position: 'sticky', top: 16 } as unknown as ViewStyle;

const dayLabel = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

type ForecastDay = TripForecast['days'][number];

/** Plain-text plan for sharing: no links, no booking status, no home place. */
function shareText(t: TripDetail): string {
  const b = t.budget;
  const lines = [
    `${t.city} · ${formatTripDates(t.start_date, t.end_date)}`,
    `${nightsLabel(t.nights)} · ${travellersLabel(t.travellers)}`,
    '',
    ...t.itinerary.flatMap((d, i) => [
      `Day ${i + 1} · ${dayLabel(d.date)}: ${d.title}`,
      ...dayParts(d).map((p) => `  - ${p.label}: ${p.text}`),
    ]),
    '',
    `Rough budget: ${b.symbol}${b.total_low.toLocaleString()}–${b.symbol}${b.total_high.toLocaleString()}`,
    'Planned with Personal AI Agent',
  ];
  return lines.join('\n');
}

/** Phones: the share sheet. Browsers: their share sheet where there is one (most phones),
 * otherwise copy the plan, since desktop browsers mostly have no share sheet at all. */
async function share(t: TripDetail) {
  const message = shareText(t);
  if (Platform.OS !== 'web') {
    await Share.share({ title: `Trip to ${t.city}`, message }).catch(() => {});
    return;
  }
  const nav = globalThis.navigator as (Navigator & { share?: (d: ShareData) => Promise<void> }) | undefined;
  if (nav?.share) {
    try {
      await nav.share({ title: `Trip to ${t.city}`, text: message });
      return;
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return; // closed the sheet
    }
  }
  try {
    await nav!.clipboard.writeText(message);
    toast.success('Trip plan copied');
  } catch {
    toast.error('Couldn’t copy the plan in this browser.');
  }
}

function Hero({ trip, forecast }: { trip: TripDetail; forecast: ForecastDay[] }) {
  const interests = useTravelInterests();
  const label = (key: string) => interests.data?.find((i) => i.key === key)?.label ?? key.charAt(0).toUpperCase() + key.slice(1);
  return (
    <View style={styles.hero}>
      <View style={styles.between}>
        {/* The page title already says the city; the hero gives the full place. */}
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Ionicons name="location" size={18} color="#fff" />
          <Text style={styles.heroPlace}>{trip.destination}</Text>
        </View>
        <View style={styles.inDays}><Text style={styles.inDaysText}>{tripWhen(trip)}</Text></View>
      </View>
      <View style={styles.heroChips}>
        {[
          { icon: 'calendar-outline' as IconName, label: formatTripDates(trip.start_date, trip.end_date) },
          { icon: 'moon-outline' as IconName, label: nightsLabel(trip.nights) },
          { icon: 'people-outline' as IconName, label: travellersLabel(trip.travellers) },
          ...trip.interests.slice(0, 3).map((i) => ({ icon: interestIcon(i), label: label(i) })),
        ].map((c) => (
          <View key={c.label} style={styles.heroChip}>
            <Ionicons name={c.icon} size={13} color="#fff" />
            <Text style={styles.heroChipText}>{c.label}</Text>
          </View>
        ))}
      </View>
      {forecast.length > 0 && (
        <View style={styles.strip} accessibilityLabel="Forecast for the trip">
          {forecast.slice(0, 7).map((d) => (
            <View key={d.date} style={styles.stripDay} accessibilityLabel={`${dayLabel(d.date)}: ${d.summary}, ${Math.round(d.temp_max)} degrees`}>
              <Text style={styles.stripLabel}>{dayLabel(d.date).split(' ')[0]}</Text>
              <Ionicons name={weatherIcon(d.weather_code)} size={20} color={d.severe ? '#ffd2c7' : '#fff'} />
              <Text style={styles.stripTemp}>{Math.round(d.temp_max)}°</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function DayCard({ day, index, weather, collapsible }: { day: ItineraryDay; index: number; weather?: ForecastDay; collapsible: boolean }) {
  const [open, setOpen] = useState(true);
  const parts = dayParts(day);
  const header = (
    <View style={styles.dayHead}>
      <View style={styles.dayNum}><Text style={styles.dayNumText}>{index + 1}</Text></View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.dayLabel, { color: GREEN }]}>Day {index + 1} · {dayLabel(day.date)}</Text>
        <Text style={text.strong}>{day.title}</Text>
      </View>
      {weather && (
        <View style={[styles.dayWeather, weather.severe && { backgroundColor: colors.dangerSoft }]}>
          <Ionicons name={weatherIcon(weather.weather_code)} size={16} color={weather.severe ? colors.danger : AGENTS.weather.color} />
          <Text style={[styles.dayWeatherText, weather.severe && { color: colors.danger }]}>{Math.round(weather.temp_max)}°</Text>
        </View>
      )}
      {collapsible && <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />}
    </View>
  );
  return (
    <Card>
      {collapsible ? (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`Day ${index + 1}: ${day.title}`}
          onPress={() => setOpen((v) => !v)}>
          {header}
        </Pressable>
      ) : header}
      {open && parts.length > 0 && (
        <View style={styles.timeline}>
          {parts.map((p, i) => (
            <View key={p.label} style={styles.part}>
              <View style={styles.partRail}>
                <View style={styles.partDot}><Ionicons name={p.icon} size={14} color={GREEN} /></View>
                {i < parts.length - 1 && <View style={styles.partLine} />}
              </View>
              <View style={{ flex: 1, paddingBottom: i < parts.length - 1 ? 12 : 0 }}>
                <Text style={styles.partLabel}>{p.label}</Text>
                <Text style={text.body}>{p.text}</Text>
              </View>
            </View>
          ))}
        </View>
      )}
      {weather?.severe && open && (
        <Text style={styles.severe}>Weather warning that day: {weather.summary}. Keep an indoor option ready.</Text>
      )}
    </Card>
  );
}

function Plan({ trip, forecast, collapsible }: { trip: TripDetail; forecast: ForecastDay[]; collapsible: boolean }) {
  const replan = useReplanTrip(trip.id);
  const days = usePaged(trip.itinerary);
  const byDate = new Map(forecast.map((d) => [d.date, d]));
  const again = () =>
    confirmAction('Plan the days again?', 'This replaces the current day-by-day plan with a new one.', 'Plan again', () => replan.mutate());
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.between}>
        <SectionTitle>Day by day</SectionTitle>
        <Pressable accessibilityRole="button" disabled={replan.isPending} onPress={again} hitSlop={8} style={styles.againBtn}>
          {replan.isPending ? <ActivityIndicator color={GREEN} /> : (
            <>
              <Ionicons name="refresh" size={15} color={colors.accentDark} />
              <Text style={styles.link}>Plan again</Text>
            </>
          )}
        </Pressable>
      </View>
      <PageTop paged={days} />
      {days.shown.map((d, i) => (
        <DayCard key={d.date} day={d} index={days.page * days.size + i} weather={byDate.get(d.date)} collapsible={collapsible} />
      ))}
      <Pager paged={days} noun="days" style={{ paddingHorizontal: 0 }} />
      <Text style={text.muted}>
        {trip.itinerary_generated_by === 'llm' ? 'Drafted by Personal AI Agent’s model. Check opening times.' : 'A simple plan from your interests.'}
      </Text>
    </View>
  );
}

function Bookings({ trip }: { trip: TripDetail }) {
  const update = useUpdateTrip(trip.id);
  const items = [
    { key: 'flights_booked' as const, label: 'Transport', icon: 'airplane-outline' as IconName, done: trip.flights_booked, kind: 'transport' as const },
    ...(trip.nights > 0 ? [{ key: 'stay_booked' as const, label: 'Stay', icon: 'bed-outline' as IconName, done: trip.stay_booked, kind: 'stay' as const }] : []),
  ];
  const done = items.filter((i) => i.done).length;
  return (
    <Card style={{ padding: 14, gap: 12 }}>
      <Text style={text.strong}>{done === items.length ? 'All booked' : `${done} of ${items.length} booked`}</Text>
      <View style={styles.track} accessibilityLabel={`${done} of ${items.length} booked`}>
        <View style={[styles.bar, { width: `${(done / items.length) * 100}%` }]} />
      </View>
      {items.map((item) => {
        const links = trip.links.filter((l) => l.kind === item.kind);
        return (
          <View key={item.key} style={styles.booking}>
            <View style={styles.between}>
              <Ionicons name={item.done ? 'checkmark-circle' : item.icon} size={20} color={item.done ? GREEN : colors.fg} />
              <Text style={[text.strong, { flex: 1 }]}>{item.label} {item.done ? 'booked' : 'not booked yet'}</Text>
              <Switch accessibilityLabel={`${item.label} booked`} value={item.done} trackColor={{ true: GREEN }}
                onValueChange={(v) => update.mutate({ [item.key]: v })} />
            </View>
            {!item.done && links.length > 0 && (
              <View style={styles.linkRow}>
                {links.map((l) => (
                  <Pressable key={l.url} accessibilityRole="link" accessibilityLabel={`Search ${l.name}`}
                    onPress={() => WebBrowser.openBrowserAsync(l.url)} style={styles.providerBtn}>
                    <Text style={styles.providerText}>{l.name}</Text>
                    <Ionicons name="open-outline" size={13} color={colors.accentDark} />
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        );
      })}
      <Button label="Add a booking document" icon="cloud-upload-outline" variant="secondary"
        onPress={() => router.push('/documents?category=travel&add=1')} />
      {update.isError && <Text style={styles.error}>{errorMessage(update.error)}</Text>}
      <Text style={text.muted}>
        Links open a search with your dates. Personal AI Agent never books or pays.
        {!trip.home && ' Add a home place in Weather to estimate the cost of getting there.'}
      </Text>
    </Card>
  );
}

function Forecast({ data, loading }: { data: TripForecast | undefined; loading: boolean }) {
  const days = usePaged(data?.days);
  if (loading) return <ActivityIndicator color={GREEN} />;
  let message: string | null = null;
  if (!data || data.status === 'unavailable') message = 'The forecast is unavailable right now.';
  else if (data.status === 'too_far') message = `The forecast covers 16 days. Check back from ${dayLabel(data.available_from!)}.`;
  else if (data.status === 'past') message = 'This trip has ended.';
  return (
    <Card>
      {message ? (
        <Row last><Text style={[text.body, { flex: 1 }]}>{message}</Text></Row>
      ) : (
        <>
          <PageTop paged={days} />
          {days.shown.map((d, i) => (
          <Row key={d.date} last={i === days.shown.length - 1 && days.pages === 1 && !data!.partial}>
            <Text style={[text.body, { width: 92 }]}>{dayLabel(d.date)}</Text>
            <Ionicons name={weatherIcon(d.weather_code)} size={20} color={d.severe ? colors.danger : AGENTS.weather.color} />
            <Text style={[text.body, { flex: 1 }, d.severe && { color: colors.danger, fontWeight: '600' }]}>{d.summary}</Text>
            <Text style={styles.temps}>{Math.round(d.temp_max)}° / {Math.round(d.temp_min)}°</Text>
            <Text style={[text.muted, { width: 40, textAlign: 'right' }]}>{d.rain_probability}%</Text>
          </Row>
          ))}
          <Pager paged={days} noun="days" />
        </>
      )}
      {data?.partial && <Row last><Text style={text.muted}>Later days appear as they come into range.</Text></Row>}
    </Card>
  );
}

function Budget({ trip }: { trip: TripDetail }) {
  const b = trip.budget;
  const max = Math.max(1, ...b.lines.map((l) => l.high));
  const money = (n: number) => `${b.symbol}${n.toLocaleString()}`;
  const perPerson = trip.travellers > 1
    ? `About ${money(Math.round(b.total_low / trip.travellers))}–${money(Math.round(b.total_high / trip.travellers))} each`
    : null;
  return (
    <Card style={{ padding: 14, gap: 10 }}>
      <View style={{ gap: 2 }}>
        <Text style={text.muted}>Estimated total</Text>
        <Text style={text.big}>{money(b.total_low)}–{money(b.total_high)}</Text>
        {perPerson && <Text style={text.muted}>{perPerson}</Text>}
      </View>
      {b.lines.map((l) => (
        <View key={l.category} style={{ gap: 4 }}>
          <View style={styles.between}>
            <Text style={text.body}>{l.label}</Text>
            <Text style={styles.amount}>{money(l.low)}–{money(l.high)}</Text>
          </View>
          <View style={styles.track}>
            <View style={[styles.bar, { width: `${(l.high / max) * 100}%` }]} />
          </View>
          <Text style={text.muted}>{l.basis}</Text>
        </View>
      ))}
      {b.notes.map((n) => <Text key={n} style={text.muted}>{n}</Text>)}
    </Card>
  );
}

function Packing({ trip }: { trip: TripDetail }) {
  const propose = usePackingList(trip.id);
  if (trip.state === 'past') return null;
  const status = trip.packing_status;
  if (status === 'executed') {
    return (
      <Card>
        <Row last onPress={() => router.push('/tasks')}>
          <Ionicons name="checkmark-circle" size={22} color={GREEN} />
          <Text style={[text.strong, { flex: 1 }]}>Packing list added to your tasks</Text>
          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        </Row>
      </Card>
    );
  }
  if (status === 'proposed') {
    return (
      <Card>
        <Row last onPress={() => router.push('/approvals')}>
          <Ionicons name="time-outline" size={22} color={colors.warn} />
          <View style={{ flex: 1 }}>
            <Text style={text.strong}>Packing list waiting for your OK</Text>
            <Text style={text.muted}>Review it in Approvals before it’s added to your tasks</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        </Row>
      </Card>
    );
  }
  return (
    <Card style={{ padding: 14, gap: 10 }}>
      <View style={styles.between}>
        <Ionicons name="bag-handle-outline" size={20} color={GREEN} />
        <View style={{ flex: 1 }}>
          <Text style={text.strong}>Packing list</Text>
          <Text style={text.muted}>From the forecast, trip length and your interests. You approve it first.</Text>
        </View>
      </View>
      <Button label={propose.isPending ? 'Making a list…' : 'Make packing list'} color={GREEN} variant="secondary"
        disabled={propose.isPending} onPress={() => propose.mutate(undefined, { onSuccess: () => router.push('/approvals') })} />
      {propose.isError && <Text style={styles.error}>{errorMessage(propose.error)}</Text>}
    </Card>
  );
}

export default function Trip() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { wide } = useResponsive();
  const trip = useTrip(id);
  const fc = useTripForecast(id);
  const remove = useDeleteTrip();
  const t = trip.data;

  if (!t) {
    return (
      <Screen title="Trip" back>
        {trip.isError ? <Text style={styles.error}>{errorMessage(trip.error)}</Text> : <ActivityIndicator color={GREEN} />}
      </Screen>
    );
  }

  const forecastDays = fc.data?.status === 'ok' ? fc.data.days : [];
  const confirmDelete = () =>
    confirmAction(`Delete the ${t.city} trip?`, 'Its plan and budget are removed. Tasks already added stay.', 'Delete',
      () => remove.mutate(t.id, { onSuccess: () => (router.canGoBack() ? router.back() : router.replace('/travel')) }));

  const plan = <Plan trip={t} forecast={forecastDays} collapsible={!wide} />;
  const side = (
    <>
      <SectionTitle>Bookings</SectionTitle>
      <Bookings trip={t} />
      <SectionTitle>Budget</SectionTitle>
      <Budget trip={t} />
      <SectionTitle>Forecast</SectionTitle>
      <Forecast data={fc.data} loading={fc.isLoading} />
      <Packing trip={t} />
    </>
  );

  return (
    <Screen title={t.city} subtitle={formatTripDates(t.start_date, t.end_date)} back width={wide ? 'full' : 'content'}
      right={
        <Pressable accessibilityRole="button" accessibilityLabel="Share trip plan" style={styles.iconBtn} onPress={() => share(t)}>
          <Ionicons name="share-outline" size={22} color={colors.fg} />
        </Pressable>
      }>
      <Hero trip={t} forecast={forecastDays} />
      {wide ? (
        <View style={styles.columns}>
          <View style={{ flex: 1, minWidth: 0, gap: 10 }}>{plan}</View>
          <View style={[styles.aside, STICKY]}>{side}</View>
        </View>
      ) : (
        <>
          {plan}
          {side}
        </>
      )}
      <Pressable accessibilityRole="button" onPress={confirmDelete} style={styles.delete}>
        <Ionicons name="trash-outline" size={17} color={colors.danger} />
        <Text style={styles.deleteText}>Delete trip</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 24 },
  aside: { width: 380, gap: 12 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  hero: { backgroundColor: GREEN, borderRadius: radius.lg, padding: 18, gap: 14 },
  heroPlace: { flex: 1, fontSize: 17, fontWeight: '700', color: '#fff' },
  heroChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  heroChip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 99, paddingHorizontal: 10, paddingVertical: 5 },
  heroChipText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  inDays: { backgroundColor: '#fff', borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4 },
  inDaysText: { fontSize: 11, fontWeight: '700', color: GREEN },
  strip: { flexDirection: 'row', gap: 6, backgroundColor: 'rgba(0,0,0,0.14)', borderRadius: radius.md, padding: 10 },
  stripDay: { flex: 1, alignItems: 'center', gap: 4 },
  stripLabel: { color: '#e2eed8', fontSize: 11, fontWeight: '600' },
  stripTemp: { color: '#fff', fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  dayHead: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  dayNum: { width: 34, height: 34, borderRadius: 17, backgroundColor: GREEN_SOFT, alignItems: 'center', justifyContent: 'center' },
  dayNumText: { color: GREEN, fontWeight: '700', fontSize: 14 },
  dayLabel: { fontSize: 11, fontWeight: '700' },
  dayWeather: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.lineSoft, borderRadius: 99, paddingHorizontal: 8, paddingVertical: 4 },
  dayWeatherText: { fontSize: 12, fontWeight: '700', color: colors.fg, fontVariant: ['tabular-nums'] },
  timeline: { paddingHorizontal: 14, paddingBottom: 14, paddingLeft: 20 },
  part: { flexDirection: 'row', gap: 12 },
  partRail: { alignItems: 'center', width: 28 },
  partDot: { width: 28, height: 28, borderRadius: 14, backgroundColor: GREEN_SOFT, alignItems: 'center', justifyContent: 'center' },
  partLine: { flex: 1, width: 2, backgroundColor: colors.lineSoft, marginVertical: 2 },
  partLabel: { fontSize: 11, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.4, marginTop: 6, marginBottom: 2 },
  severe: { color: colors.danger, fontSize: 12, paddingHorizontal: 14, paddingBottom: 14 },
  againBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 36 },
  booking: { gap: 8, paddingTop: 4 },
  linkRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingLeft: 30 },
  providerBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 34, paddingHorizontal: 12, borderRadius: 99, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  providerText: { fontSize: 12, fontWeight: '600', color: colors.accentDark },
  temps: { fontSize: 13, fontWeight: '600', color: colors.fg, fontVariant: ['tabular-nums'] },
  amount: { fontSize: 13, fontWeight: '600', color: colors.fg, fontVariant: ['tabular-nums'] },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.lineSoft, overflow: 'hidden' },
  bar: { height: '100%', borderRadius: 4, backgroundColor: GREEN },
  link: { color: colors.accentDark, fontWeight: '600', fontSize: 13 },
  error: { color: colors.danger, fontSize: 12 },
  delete: { minHeight: 46, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
  deleteText: { color: colors.danger, fontWeight: '600', fontSize: 14 },
});
