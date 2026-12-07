import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { Button, Card, LoadError, Row, Screen, SectionTitle, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import { currentPlace, LocationError, locationPermission, type LocationPermission } from '@/core/location';
import { useResponsive } from '@/core/responsive';
import {
  searchPlaces,
  useAddPlace,
  useClimateWatch,
  useDeletePlace,
  useForecast,
  usePlaces,
  useSetClimateWatch,
  useUpdatePlace,
  type Forecast,
  type PlaceSearchResult,
} from '@/core/queries';
import { AGENTS, colors } from '@/core/theme';
import { isNight, weatherIcon } from '@/core/weather-icons';
import { confirmAction } from '@/core/confirm';
import { useOneAtATime } from '@/core/use-one-at-a-time';

const BLUE = AGENTS.weather.color;
const CLIMATE_ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  heatwave: 'thermometer-outline', extreme_heat: 'thermometer-outline', cold_wave: 'snow-outline',
  uv: 'sunny-outline', air_quality: 'leaf-outline',
};
// US AQI bands: good, moderate, sensitive, unhealthy, very unhealthy, hazardous.
const AQI_COLORS: [number, string][] = [[50, '#2e7d32'], [100, '#b58900'], [150, '#d9822b'], [200, '#c62828'], [300, '#7b1fa2'], [Infinity, '#6d1b2f']];
const aqiColor = (v: number) => AQI_COLORS.find(([top]) => v <= top)![1];
const hhmm = (iso?: string | null) => (iso ? iso.slice(11, 16) : '–');

/** Air quality, UV and daylight at the place. */
function AirAndSun({ fc }: { fc: Forecast }) {
  const air = fc.air;
  const uv = fc.current.uv_max;
  const items = [
    air?.us_aqi != null && (
      <View key="aqi" style={styles.fact}>
        <View style={[styles.dot, { backgroundColor: aqiColor(air.us_aqi) }]} />
        <View style={{ flex: 1 }}>
          <Text style={text.strong}>Air {air.us_aqi}</Text>
          <Text style={text.muted}>{air.label}{air.peak_aqi != null && air.peak_aqi > air.us_aqi + 10 ? ` · up to ${air.peak_aqi} later` : ''}</Text>
        </View>
      </View>
    ),
    uv != null && (
      <View key="uv" style={styles.fact}>
        <Ionicons name="sunny-outline" size={18} color={uv >= 8 ? '#c62828' : uv >= 6 ? '#d9822b' : BLUE} />
        <View style={{ flex: 1 }}>
          <Text style={text.strong}>UV {Math.round(uv)}</Text>
          <Text style={text.muted}>{uv >= 11 ? 'Extreme' : uv >= 8 ? 'Very high' : uv >= 6 ? 'High' : uv >= 3 ? 'Moderate' : 'Low'} today</Text>
        </View>
      </View>
    ),
    fc.current.sunrise && (
      <View key="sun" style={styles.fact}>
        <Ionicons name="partly-sunny-outline" size={18} color={BLUE} />
        <View style={{ flex: 1 }}>
          <Text style={text.strong}>{hhmm(fc.current.sunrise)} – {hhmm(fc.current.sunset)}</Text>
          <Text style={text.muted}>Sunrise – sunset</Text>
        </View>
      </View>
    ),
  ].filter(Boolean);
  if (!items.length) return null;
  return <Card style={styles.facts}>{items}</Card>;
}

/** The daily climate-news heads-up switch (one setting for the account, not per place). */
function ClimateWatchCard() {
  const watch = useClimateWatch();
  const set = useSetClimateWatch();
  const on = set.isPending ? !!set.variables : (watch.data?.enabled ?? true);
  return (
    <>
      <SectionTitle>Climate watch</SectionTitle>
      <Card>
        <Row last>
          <Ionicons name="earth-outline" size={20} color={BLUE} />
          <View style={{ flex: 1 }}>
            <Text style={text.strong}>Climate news alerts</Text>
            <Text style={text.muted}>
              At most once a day: heatwaves, floods, wildfires, record heat and global-warming news. Stories that name your place come first.
            </Text>
          </View>
          <Switch accessibilityLabel="Climate news alerts" value={on} disabled={watch.isLoading} trackColor={{ true: colors.accent }}
            onValueChange={(v) => set.mutate(v)} />
        </Row>
      </Card>
    </>
  );
}

/** Finds the device's town (asking permission first) and saves it as a place. */
function useAddMyLocation() {
  const add = useOneAtATime(useAddPlace());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (label: string, onDone?: () => void) => {
    setBusy(true);
    setError(null);
    try {
      const place = await currentPlace();
      await add.mutateAsync({ ...place, label });
      onDone?.();
    } catch (e) {
      setError(e instanceof LocationError ? e.message : errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const save = async (place: PlaceSearchResult, label: string) => {
    setBusy(true);
    setError(null);
    try {
      await add.mutateAsync({ ...place, label });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return { run, save, busy, error };
}

/** When location is blocked: the biggest town in the device's time zone ("Asia/Kolkata" is Kolkata), as a one-tap guess. */
function useZoneGuess(enabled: boolean): PlaceSearchResult | null {
  const [guess, setGuess] = useState<PlaceSearchResult | null>(null);
  useEffect(() => {
    if (!enabled || guess) return;
    let zone = '';
    try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* no guess */ }
    const city = zone.split('/').pop()?.replace(/_/g, ' ');
    if (!city || /^(UTC|GMT|Etc)/i.test(zone)) return;
    let live = true;
    searchPlaces(city).then((r) => { if (live && r[0]) setGuess(r[0]); }).catch(() => {});
    return () => { live = false; };
  }, [enabled, guess]);
  return guess;
}

function MyLocationRow({ busy, onPress }: { busy: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Use my current location" disabled={busy} onPress={onPress} style={styles.result}>
      {busy ? <ActivityIndicator size="small" color={BLUE} /> : <Ionicons name="locate" size={18} color={BLUE} />}
      <Text style={[text.body, { flex: 1, color: BLUE, fontWeight: '600' }]}>{busy ? 'Finding your location…' : 'Use my current location'}</Text>
    </Pressable>
  );
}

/** First visit: set weather up from where the user is, with their permission, or search instead. */
function SetUpFromLocation({ onSearch }: { onSearch: () => void }) {
  const mine = useAddMyLocation();
  const [permission, setPermission] = useState<LocationPermission | null>(null);
  const tried = useRef(false);
  useEffect(() => {
    // Set it up on arrival: straight away when already allowed, or by asking the browser or
    // phone for permission. Only a blocked location waits for the person.
    locationPermission().then((p) => {
      setPermission(p);
      if ((p === 'granted' || p === 'prompt') && !tried.current) {
        tried.current = true;
        mine.run('Home');
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const blocked = permission === 'denied' || permission === 'unavailable' || (!!mine.error && !mine.busy);
  const guess = useZoneGuess(blocked && !mine.busy);
  return (
    <Card style={{ padding: 16, gap: 10 }}>
      <Text style={text.strong}>Weather for where you are</Text>
      <Text style={text.body}>
        Personal AI Agent warns you about heavy rain, strong wind, snow, ice, heatwaves and unhealthy air there. The page background follows its sky too.
      </Text>
      <Text style={text.muted}>
        Your location is read once, when you allow it, and only your town is saved. It isn’t tracked, and you can remove the place any time.
      </Text>
      {mine.busy ? (
        <View style={[styles.result, { justifyContent: 'center' }]} accessibilityLiveRegion="polite">
          <ActivityIndicator size="small" color={BLUE} />
          <Text style={text.muted}>Finding your location…</Text>
        </View>
      ) : (
        <View style={{ gap: 8, alignSelf: 'stretch' }}>
          {!blocked && <Button label="Use my location" icon="locate" onPress={() => mine.run('Home')} />}
          <Button label={blocked ? 'Search for your town' : 'Search for a town instead'} icon={blocked ? 'search' : undefined}
            variant={blocked ? 'primary' : 'secondary'} onPress={onSearch} />
        </View>
      )}
      {blocked && !mine.busy && guess && (
        <Button label={`Use ${guess.name.split(',')[0]} (from your time zone)`} icon="location-outline" variant="secondary"
          onPress={() => mine.save(guess, 'Home')} />
      )}
      {blocked && !mine.error && (
        <Text style={text.muted}>
          {permission === 'unavailable' ? 'This device can’t share its location.' : 'Location is turned off for this app. Allow it in your settings to use it, or search for your town.'}
        </Text>
      )}
      {!!mine.error && <Text style={styles.error}>{mine.error}</Text>}
    </Card>
  );
}

function AddPlace({ onDone }: { onDone: () => void }) {
  const [query, setQuery] = useState('');
  const [label, setLabel] = useState('Home');
  const [results, setResults] = useState<PlaceSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const add = useOneAtATime(useAddPlace());
  const mine = useAddMyLocation();

  const search = async () => {
    if (query.trim().length < 2) return;
    setSearching(true);
    setError(null);
    try {
      setResults(await searchPlaces(query.trim()));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSearching(false);
    }
  };

  return (
    <Card style={{ padding: 14, gap: 10 }}>
      <Text style={text.strong}>Add a place</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {['Home', 'Work', 'Trip'].map((l) => (
          <Pressable key={l} accessibilityRole="button" accessibilityState={{ selected: label === l }} onPress={() => setLabel(l)}
            style={[styles.chip, label === l && { backgroundColor: colors.fg, borderColor: colors.fg }]}>
            <Text style={[styles.chipText, label === l && { color: '#fff' }]}>{l}</Text>
          </Pressable>
        ))}
      </View>
      <MyLocationRow busy={mine.busy} onPress={() => mine.run(label, onDone)} />
      {!!mine.error && <Text style={styles.error}>{mine.error}</Text>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput value={query} onChangeText={setQuery} onSubmitEditing={search} placeholder="Town or city"
          placeholderTextColor={colors.muted} returnKeyType="search" style={styles.input} accessibilityLabel="Search for a place" />
        <Pressable accessibilityRole="button" accessibilityLabel="Search" onPress={search} style={styles.searchBtn}>
          {searching ? <ActivityIndicator color="#fff" /> : <Ionicons name="search" size={20} color="#fff" />}
        </Pressable>
      </View>
      {error && <Text style={styles.error}>{error}</Text>}
      {results.map((r) => (
        <Pressable key={`${r.latitude},${r.longitude}`} accessibilityRole="button" disabled={add.isPending}
          onPress={() => add.mutate({ ...r, label }, { onSuccess: onDone })} style={styles.result}>
          <Ionicons name="location-outline" size={18} color={BLUE} />
          <Text style={[text.body, { flex: 1 }]}>{r.name}</Text>
          <Text style={[text.muted, { color: BLUE, fontWeight: '600' }]}>Add</Text>
        </Pressable>
      ))}
      {add.isError && <Text style={styles.error}>{errorMessage(add.error)}</Text>}
      <Button label="Cancel" variant="secondary" onPress={onDone} />
    </Card>
  );
}

export default function Weather() {
  const { wide } = useResponsive();
  const places = usePlaces();
  const [chosen, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const update = useUpdatePlace();
  const remove = useDeletePlace();

  const list = places.data ?? [];
  // Fall back to the first (primary) place when nothing valid is selected.
  const selected = list.some((p) => p.id === chosen) ? chosen : (list[0]?.id ?? null);
  const place = list.find((p) => p.id === selected);
  const fc = useForecast(place?.id, !!place);

  const temps = fc.data?.daily ?? [];
  const lo = Math.min(...temps.map((d) => d.temp_min));
  const span = Math.max(1, Math.max(...temps.map((d) => d.temp_max)) - lo);
  const placeOptions = list.map((p) => {
    const active = p.id === selected;
    return (
      <Pressable key={p.id} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={() => setSelected(p.id)}
        style={[wide ? styles.placeOption : styles.chip, active && { backgroundColor: BLUE, borderColor: BLUE }]}>
        <Text style={[wide ? styles.placeOptionText : styles.chipText, active && { color: '#fff' }]}>{p.label} · {p.name.split(',')[0]}</Text>
      </Pressable>
    );
  });

  return (
    <Screen width={wide ? 'full' : 'content'} back title="Weather" subtitle="Weather Agent"
      right={!adding && (
        <Pressable accessibilityRole="button" accessibilityLabel="Add a place" onPress={() => setAdding(true)} style={styles.iconBtn}>
          <Ionicons name="add" size={24} color={colors.fg} />
        </Pressable>
      )}>
      {adding && <AddPlace onDone={() => setAdding(false)} />}

      {places.isLoading ? (
        <ActivityIndicator color={BLUE} />
      ) : places.isError ? (
        // Not the first-run setup: that would add Home again on top of places we couldn't load.
        <LoadError what="your places" error={places.error} onRetry={() => void places.refetch()} />
      ) : !list.length ? (
        !adding && <SetUpFromLocation onSearch={() => setAdding(true)} />
      ) : (
        <>
          <View style={[styles.weatherLayout, wide && styles.weatherLayoutWide]}>
            <View style={[styles.placeRail, wide && styles.placeRailWide]}>
              {wide && <Text style={styles.railTitle}>Places</Text>}
              {wide ? (
                <View style={styles.placeOptions}>{placeOptions}</View>
              ) : (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {placeOptions}
                </ScrollView>
              )}
            </View>

            <View style={[styles.forecastMain, wide && styles.forecastMainWide]}>
              {fc.isLoading ? (
                <ActivityIndicator color={BLUE} />
              ) : fc.isError ? (
                <Text style={styles.error}>{errorMessage(fc.error)}</Text>
              ) : fc.data && (
                <>
                  <View style={styles.now}>
                    <View style={{ gap: 2, flex: 1 }}>
                      <Text style={styles.temp}>{Math.round(fc.data.current.temperature)}°</Text>
                      <Text style={text.strong}>{fc.data.current.summary}</Text>
                      <Text style={text.muted}>
                        Feels like {Math.round(fc.data.current.feels_like)}° · wind {Math.round(fc.data.current.wind_speed)} km/h · rain {fc.data.current.rain_probability}%
                      </Text>
                    </View>
                    <Ionicons name={weatherIcon(fc.data.current.weather_code, fc.data.current.is_day === false)} size={84} color={BLUE} />
                  </View>

                  {fc.data.warnings.map((w) => (
                    <View key={`${w.kind}:${w.title}`} style={[styles.warning, w.urgent && { backgroundColor: colors.dangerSoft }]}>
                      <Ionicons name="warning-outline" size={20} color={w.urgent ? '#8a3220' : '#5c4400'} />
                      <View style={{ flex: 1 }}>
                        <Text style={[text.strong, { color: w.urgent ? '#8a3220' : '#5c4400' }]}>{w.title}</Text>
                        <Text style={[text.muted, { color: w.urgent ? '#8a3220' : '#5c4400' }]}>
                          {place?.alerts_enabled ? 'You get an alert for this.' : 'Alerts are off for this place.'}
                        </Text>
                      </View>
                    </View>
                  ))}

                  {(fc.data.climate ?? []).map((w) => (
                    <View key={`${w.kind}:${w.title}`} style={[styles.warning, w.urgent && { backgroundColor: colors.dangerSoft }]}>
                      <Ionicons name={CLIMATE_ICON[w.kind] ?? 'warning-outline'} size={20} color={w.urgent ? '#8a3220' : '#5c4400'} />
                      <View style={{ flex: 1 }}>
                        <Text style={[text.strong, { color: w.urgent ? '#8a3220' : '#5c4400' }]}>{w.title}</Text>
                        <Text style={[text.muted, { color: w.urgent ? '#8a3220' : '#5c4400' }]}>
                          {w.kind === 'uv' ? 'Shown here only, no alert.' : place?.alerts_enabled ? 'You get an alert for this.' : 'Alerts are off for this place.'}
                        </Text>
                      </View>
                    </View>
                  ))}

                  <AirAndSun fc={fc.data} />

                  <Card style={styles.hourly}>
                    {fc.data.hourly.slice(0, 6).map((h, i) => (
                      <View key={h.time} style={styles.hour}>
                        <Text style={text.muted}>{i === 0 ? 'Now' : h.time.slice(11, 16)}</Text>
                        <Ionicons name={weatherIcon(h.weather_code, isNight(h.time, fc.data.current.sunrise, fc.data.current.sunset))} size={20} color={BLUE} />
                        <Text style={text.strong}>{Math.round(h.temperature)}°</Text>
                        <Text style={[styles.rain, { color: BLUE }]}>{h.precipitation_probability}%</Text>
                      </View>
                    ))}
                  </Card>

                  <Card style={{ paddingHorizontal: 14, paddingVertical: 4 }}>
                    {fc.data.daily.map((d, i) => (
                      <View key={d.date} style={[styles.day, i < fc.data.daily.length - 1 && styles.divider]}>
                        <Text style={[text.strong, { width: 52 }]}>
                          {i === 0 ? 'Today' : new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' })}
                        </Text>
                        <Ionicons name={weatherIcon(d.weather_code)} size={18} color={BLUE} />
                        <Text style={[text.muted, { width: 30, textAlign: 'right' }]}>{Math.round(d.temp_min)}°</Text>
                        <View style={styles.track}>
                          <View style={[styles.range, { left: `${((d.temp_min - lo) / span) * 100}%`, width: `${Math.max(4, ((d.temp_max - d.temp_min) / span) * 100)}%` }]} />
                        </View>
                        <Text style={[text.strong, { width: 30 }]}>{Math.round(d.temp_max)}°</Text>
                      </View>
                    ))}
                  </Card>
                </>
              )}
            </View>
          </View>

          {place && (
            <>
              <SectionTitle>{place.label}</SectionTitle>
              <Card>
                <Row>
                  <View style={{ flex: 1 }}>
                    <Text style={text.strong}>Weather alerts</Text>
                    <Text style={text.muted}>Heavy rain, strong wind, storms, snow, ice, heatwaves, severe cold and unhealthy air</Text>
                  </View>
                  <Switch accessibilityLabel="Weather alerts" value={place.alerts_enabled} trackColor={{ true: colors.accent }}
                    onValueChange={(v) => update.mutate({ id: place.id, alerts_enabled: v })} />
                </Row>
                {!place.is_primary && (
                  <Row onPress={() => update.mutate({ id: place.id, is_primary: true })}>
                    <Ionicons name="star-outline" size={20} color={colors.fg} />
                    <Text style={[text.strong, { flex: 1 }]}>Show this place on Today</Text>
                  </Row>
                )}
                <Row last onPress={() => {
                  if (remove.isPending) return;
                  confirmAction(`Remove ${place.label}?`, 'Its forecast and weather alerts stop. You can add it again later.',
                    'Remove', () => remove.mutate(place.id));
                }}>
                  <Ionicons name="trash-outline" size={20} color={colors.danger} />
                  <Text style={[text.strong, { flex: 1, color: colors.danger }]}>Remove {place.label}</Text>
                </Row>
              </Card>
              <ClimateWatchCard />
            </>
          )}
        </>
      )}
      <Text style={[text.muted, { textAlign: 'center' }]}>Forecast data from Open-Meteo</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  weatherLayout: { gap: 16 },
  weatherLayoutWide: { flexDirection: 'row', alignItems: 'flex-start', gap: 22 },
  placeRail: { gap: 8 },
  placeRailWide: { width: 240, padding: 12, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.56)' },
  railTitle: { fontSize: 11, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.7, paddingHorizontal: 8 },
  placeOptions: { gap: 4 },
  placeOption: { minHeight: 42, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 10 },
  placeOptionText: { fontSize: 13, color: colors.body },
  forecastMain: { gap: 14 },
  forecastMainWide: { flex: 1, minWidth: 0 },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  chip: { minHeight: 36, paddingHorizontal: 14, borderRadius: 99, justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.fg },
  input: { flex: 1, minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14, fontSize: 14, color: colors.fg, backgroundColor: colors.bg },
  searchBtn: { width: 46, height: 46, borderRadius: 12, backgroundColor: BLUE, alignItems: 'center', justifyContent: 'center' },
  result: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingVertical: 6 },
  now: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  temp: { fontSize: 60, fontWeight: '700', color: colors.fg, letterSpacing: -2 },
  warning: { flexDirection: 'row', gap: 10, padding: 14, borderRadius: 14, backgroundColor: colors.warnSoft },
  hourly: { flexDirection: 'row', paddingVertical: 12 },
  hour: { flex: 1, alignItems: 'center', gap: 4 },
  rain: { fontSize: 11, fontWeight: '600' },
  day: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.lineSoft },
  track: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.lineSoft },
  range: { position: 'absolute', top: 0, bottom: 0, borderRadius: 3, backgroundColor: BLUE },
  error: { color: colors.danger, fontSize: 12 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, padding: 14 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 10, flexGrow: 1, flexBasis: 150 },
  dot: { width: 14, height: 14, borderRadius: 7 },
});
