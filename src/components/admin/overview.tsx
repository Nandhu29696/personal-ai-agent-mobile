import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { ActivityRow, Box, EmptyState, HealthRow } from '@/components/admin/shared';
import { Avatar } from '@/components/profile-menu';
import { StatTile } from '@/components/stat-tile';
import { Pill, Skeleton, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import { useAdminAudit, useAdminOverview, useAdminUsers, type AdminOverview } from '@/core/queries';
import { useResponsive } from '@/core/responsive';
import { AGENTS, colors, type AgentKey } from '@/core/theme';

export type Section = 'overview' | 'agents' | 'assistant' | 'users' | 'roles' | 'activity' | 'health' | 'announcements' | 'settings';

const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : '–');
const short = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

function SignInChart({ data }: { data: AdminOverview['signins'] }) {
  const { wide } = useResponsive();
  const max = Math.max(1, ...data.map((d) => d.users));
  const first = data[0];
  const last = data[data.length - 1];
  return (
    <View style={{ gap: 8, flex: wide ? 1 : undefined }}>
      <View style={[styles.bars, wide ? { flex: 1, minHeight: 170 } : { height: 110 }]} accessibilityRole="image"
        accessibilityLabel={`People signing in each day, from ${first?.users ?? 0} on ${first ? short(first.day) : ''} to ${last?.users ?? 0} today`}>
        {data.map((d, i) => {
          const recent = i >= data.length - 7;
          return (
            <View key={d.day} style={styles.barSlot}>
              <View style={[styles.bar, { height: `${Math.max(4, (d.users / max) * 100)}%` },
                { backgroundColor: i === data.length - 1 ? colors.accent : recent ? '#8fd1c4' : '#b9e3da' }]} />
            </View>
          );
        })}
      </View>
      <View style={styles.axis}>
        <Text style={text.muted}>{first ? short(first.day) : ''}</Text>
        <Text style={text.muted}>{data[7] ? short(data[7].day) : ''}</Text>
        <Text style={[text.muted, { color: colors.fg, fontWeight: '600' }]}>Today · {last?.users ?? 0}</Text>
      </View>
    </View>
  );
}

function AgentUsage({ data }: { data: AdminOverview['agent_usage'] }) {
  const { wide } = useResponsive();
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <View style={[styles.usage, wide && styles.usageWide]}>
      {data.map((d) => {
        const meta = AGENTS[d.agent as AgentKey];
        return (
          <View key={d.agent} style={[styles.usageRow, wide && { width: '47%' }]}>
            <Text style={[text.body, { width: 100 }]}>{meta?.short ?? d.agent}</Text>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${(d.count / max) * 100}%`, backgroundColor: meta?.color ?? colors.accent }]} />
            </View>
            <Text style={[text.muted, styles.count]}>{d.count.toLocaleString()}</Text>
          </View>
        );
      })}
    </View>
  );
}

function NewUsers({ onOpen }: { onOpen: () => void }) {
  const { wide } = useResponsive();
  const users = useAdminUsers('', null, { limit: 5, offset: 0 });
  const list = users.data?.users.slice(0, 5) ?? [];
  return (
    <Box title="Newest people" right={<Link label="All users" onPress={onOpen} />} style={wide ? styles.flex2 : undefined}>
      {users.isLoading ? <Skeleton rows={4} height={44} /> : list.map((u, i) => (
        <View key={u.id} style={[styles.person, i < list.length - 1 && styles.divider]}>
          <Avatar user={{ ...u, avatar_url: null, email_verified: false }} size={36} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={text.strong} numberOfLines={1}>{u.display_name ?? u.email.split('@')[0]}</Text>
            <Text style={text.muted} numberOfLines={1}>{u.email}</Text>
          </View>
          <View style={styles.pills}>
            {u.roles.includes('admin') ? <Pill label="Admin" color={colors.warn} bg={colors.warnSoft} /> : <Pill label="Member" />}
            {u.status !== 'active' && <Pill label="Disabled" color={colors.danger} bg={colors.dangerSoft} />}
          </View>
        </View>
      ))}
    </Box>
  );
}

function Link({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} hitSlop={8}>
      <Text style={styles.link}>{label}</Text>
    </Pressable>
  );
}

export function OverviewSection({ go }: { go: (s: Section) => void }) {
  const { wide } = useResponsive();
  const overview = useAdminOverview();
  const audit = useAdminAudit('', 6);
  const o = overview.data;

  if (overview.isError) return <Text style={styles.error}>{errorMessage(overview.error)}</Text>;
  if (!o) return <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />;

  return (
    <View style={styles.stack}>
      <View style={styles.tiles}>
        <StatTile label="Users" value={o.users} icon="people-outline" detail={`+${o.new_users_7d} this week`} tone="accent" onPress={() => go('users')} />
        <StatTile label="Active, 7 days" value={o.active_7d} icon="pulse-outline" detail={`${pct(o.active_7d, o.users)} of users`} />
        <StatTile label="Approvals" value={o.approvals_decided_7d} icon="checkmark-done-outline"
          detail={o.approvals_pending ? `Decided · ${o.approvals_pending} waiting` : `${pct(o.approvals_approved_7d, o.approvals_decided_7d)} approved`}
          tone={o.approvals_pending ? 'warn' : 'default'} />
        <StatTile label="Alerts sent" value={o.alerts_7d.toLocaleString()} icon="notifications-outline"
          detail={`${pct(o.alerts_delivered_7d, o.alerts_7d)} delivered`} />
        <StatTile label="Admins" value={o.admins} icon="shield-checkmark-outline" detail={`${o.disabled} disabled ${o.disabled === 1 ? 'account' : 'accounts'}`}
          tone={o.disabled ? 'warn' : 'default'} onPress={() => go('roles')} />
        <StatTile label="Errors, 24 h" value={o.errors_24h} icon="warning-outline"
          detail={o.errors_24h ? 'See Health' : 'None'} tone={o.errors_24h ? 'danger' : 'default'} onPress={() => go('health')} />
      </View>

      <View style={[styles.row, !wide && styles.column]}>
        <Box title="Sign-ins, last 14 days" right={<Text style={text.muted}>People per day</Text>} style={wide ? styles.flex2 : undefined}>
          <SignInChart data={o.signins} />
        </Box>
        <Box title="System health" right={<Link label="Details" onPress={() => go('health')} />} style={wide ? styles.flex1 : undefined}>
          {o.health.map((h, i) => <HealthRow key={h.name} item={h} last={i === o.health.length - 1} />)}
        </Box>
      </View>

      <View style={[styles.row, !wide && styles.column]}>
        <NewUsers onOpen={() => go('users')} />
        <Box title="Recent activity" right={<Link label="All" onPress={() => go('activity')} />} style={wide ? styles.flex1 : undefined}>
          {audit.isLoading ? <ActivityIndicator color={colors.accent} /> : audit.data?.length
            ? audit.data.map((e, i) => <ActivityRow key={e.id} event={e} last={i === (audit.data?.length ?? 0) - 1} />)
            : <EmptyState message="Nothing yet." />}
        </Box>
      </View>

      <Box title="Agent activity this week" right={<Text style={text.muted}>Tasks, approvals and alerts</Text>}>
        <AgentUsage data={o.agent_usage} />
      </Box>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 18 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  row: { flexDirection: 'row', gap: 18, alignItems: 'flex-start' },
  column: { flexDirection: 'column', alignItems: 'stretch' },
  flex2: { flex: 2, minWidth: 0, alignSelf: 'stretch' },
  flex1: { flex: 1, minWidth: 0, alignSelf: 'stretch' },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  barSlot: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  bar: { borderTopLeftRadius: 7, borderTopRightRadius: 7, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
  usage: { gap: 12 },
  usageWide: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 36, rowGap: 14 },
  usageRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  track: { flex: 1, height: 10, borderRadius: 5, backgroundColor: colors.lineSoft, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5 },
  count: { width: 52, textAlign: 'right' },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  pills: { flexDirection: 'row', gap: 6 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.lineSoft },
  link: { fontSize: 13, fontWeight: '600', color: colors.accentDark },
  error: { color: colors.danger, fontSize: 13 },
});
