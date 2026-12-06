import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AgentIcon, Pill } from '@/components/ui';
import {
  tripWhen, useEmailOverview, useForecast, useNewsFeed, useNotifications, usePlaces, useTaskSummary, useTrips,
} from '@/core/queries';
import { litres, useHealthProfile, useHealthToday } from '@/core/health';
import { agentStatus } from '@/core/sample-data';
import { useResponsive } from '@/core/responsive';
import { AGENT_ORDER, AGENTS, colors, radius, shadow, type AgentKey } from '@/core/theme';

export const TONES = {
  ok: { color: colors.accentDark, bg: colors.accentSoft },
  warn: { color: colors.warn, bg: colors.warnSoft },
  danger: { color: '#8a3220', bg: colors.dangerSoft },
};

/** One live status line per agent, from each agent's own data. Placeholders while loading. */
export function useAgentStatus() {
  const summary = useTaskSummary();
  const history = useNotifications();
  const places = usePlaces();
  const forecast = useForecast(null, !!places.data?.length);
  const email = useEmailOverview();
  const newsFeed = useNewsFeed(null);
  const trips = useTrips();
  const healthProfile = useHealthProfile();
  const healthToday = useHealthToday(!!healthProfile.data?.enabled);
  const todayKey = new Date().toDateString();
  const alertsToday = history.data?.filter((n) => new Date(n.created_at).toDateString() === todayKey).length;

  const status = { ...agentStatus };
  if (healthProfile.data && !healthProfile.data.enabled) {
    status.health = { line: 'Turn on to track water, sleep and medicines', badge: 'Set up', tone: 'warn' };
  } else if (healthToday.data) {
    const h = healthToday.data;
    const due = h.doses.filter((d) => d.status === 'pending').length;
    status.health = {
      line: `Water ${litres(h.water_ml)} of ${litres(h.goals.water_goal_ml)}${h.doses.length ? ` · ${h.doses.length - due} of ${h.doses.length} doses taken` : ''}`,
      badge: h.refills.length ? 'Refill' : 'Active',
      tone: h.refills.length ? 'warn' : 'ok',
    };
  }
  if (trips.data) {
    const next = trips.data.find((t) => t.state !== 'past');
    const missing = next ? [!next.flights_booked && 'transport', next.nights > 0 && !next.stay_booked && 'stay'].filter(Boolean) : [];
    status.travel = !next
      ? { line: 'No trips planned', badge: 'Active', tone: 'ok' }
      : { line: `${next.city} · ${tripWhen(next).toLowerCase()}${missing.length ? ` · ${missing.join(' and ')} not booked` : ''}`,
          badge: missing.length && next.days_until <= 14 ? 'To book' : 'Active', tone: missing.length && next.days_until <= 14 ? 'warn' : 'ok' };
  }
  if (newsFeed.data) {
    const top = newsFeed.data[0];
    status.news = top
      ? { line: `${newsFeed.data.length} stories · ${top.title}`, badge: 'Active', tone: 'ok' }
      : { line: 'No stories right now; fetched when you look', badge: 'Active', tone: 'ok' };
  }
  if (places.data) {
    const fc = forecast.data;
    const warning = fc?.warnings[0] ?? fc?.climate?.find((w) => w.kind !== 'uv');
    status.weather = !places.data.length
      ? { line: 'Add a place to get forecasts and warnings', badge: 'Set up', tone: 'warn' }
      : fc
        ? { line: `${fc.place.label} ${Math.round(fc.current.temperature)}° · ${warning ? warning.title : fc.current.summary}`,
            badge: warning ? 'Warning' : 'Active', tone: warning ? 'warn' : 'ok' }
        : { line: forecast.isError ? 'Forecast unavailable' : 'Loading forecast…', badge: 'Active', tone: 'ok' };
  }
  if (email.data) {
    const e = email.data;
    status.email = e.status === 'active'
      ? { line: `${e.counts.needs_reply} need a reply · ${e.counts.bills} bills`, badge: 'Active', tone: 'ok' }
      : { line: e.status === 'needs_reauth' ? 'Gmail access expired' : 'Connect Gmail to get started',
          badge: e.status === 'needs_reauth' ? 'Reconnect' : 'Set up', tone: e.status === 'needs_reauth' ? 'danger' : 'warn' };
  }
  if (summary.data) {
    const s = summary.data;
    status.task = {
      line: `${s.today_open} due today · ${s.overdue} overdue`,
      badge: s.overdue ? `${s.overdue} overdue` : 'Active',
      tone: s.overdue ? 'danger' : 'ok',
    };
  }
  if (alertsToday !== undefined) {
    const held = history.data?.filter((n) => n.status === 'pending' && n.held_for_quiet_hours).length ?? 0;
    status.notification = {
      line: `${alertsToday} alerts today${held ? ` · ${held} held for quiet hours` : ''}`,
      badge: 'Active',
      tone: 'ok',
    };
  }
  return { status, alertsToday };
}

/** Agent cards: three across on wide windows, two on narrower ones, one list on phones. */
export function AgentGrid({ phase }: { phase?: (key: AgentKey) => number | undefined }) {
  const { status } = useAgentStatus();
  const { wide, xl, medium } = useResponsive();
  return (
    <View style={[styles.grid, !medium && styles.gridPhone]}>
      {AGENT_ORDER.map((key) => {
        const row = status[key];
        const p = phase?.(key);
        return (
          <Pressable key={key} accessibilityRole="button" accessibilityLabel={`${AGENTS[key].title}: ${row.line}`}
            onPress={() => router.push(AGENTS[key].href)}
            style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [
              styles.card, medium && { width: xl ? '32.3%' : '48.9%' }, (hovered || pressed) && styles.cardHover]}>
            <AgentIcon agent={key} size={44} />
            <View style={{ flex: 1, gap: 3 }}>
              <View style={styles.titleRow}>
                <Text style={styles.title} numberOfLines={1}>{AGENTS[key].title}</Text>
                <Pill label={row.badge} {...TONES[row.tone]} />
              </View>
              <Text style={styles.line} numberOfLines={2}>{row.line}</Text>
              {p !== undefined && <Text style={styles.phase}>Phase {p}</Text>}
            </View>
            {wide && <Ionicons name="chevron-forward" size={18} color={colors.muted} />}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  gridPhone: { flexDirection: 'column', gap: 10 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: radius.lg, backgroundColor: colors.surface, ...shadow.card },
  cardHover: { transform: [{ translateY: -2 }] },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'space-between' },
  title: { fontSize: 14, fontWeight: '600', color: colors.fg, flexShrink: 1 },
  line: { fontSize: 12, lineHeight: 17, color: colors.body },
  phase: { fontSize: 11, color: colors.muted },
});
