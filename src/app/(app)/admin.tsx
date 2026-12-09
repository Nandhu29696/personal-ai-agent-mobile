import { Ionicons } from '@expo/vector-icons';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ActivitySection } from '@/components/admin/activity';
import { AgentsSection } from '@/components/admin/agents';
import { AnnouncementsSection } from '@/components/admin/announcements';
import { AssistantSection } from '@/components/admin/assistant';
import { HealthSection } from '@/components/admin/health';
import { OverviewSection, type Section } from '@/components/admin/overview';
import { SettingsSection } from '@/components/admin/settings';
import { Box } from '@/components/admin/shared';
import { AdminTable, firstSort, type Sort } from '@/components/desktop/admin-table';
import { PageTop, Pager, useServerPaged } from '@/components/pager';
import { TextField } from '@/components/fields';
import { Avatar } from '@/components/profile-menu';
import { Card, Pill, Screen, Skeleton, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import { useDebounced } from '@/core/use-debounced';
import { useAuth } from '@/core/auth-store';
import {
  isAdmin, nextMfaOverride, useAdminRoles, useAdminUsers, useBulkChange, useChangeMfa, useChangeRole, useChangeStatus, type AdminUser, type BulkChange,
} from '@/core/queries';
import { useResponsive } from '@/core/responsive';
import { colors, radius, shadow, type IconName } from '@/core/theme';
import { confirmAction } from '@/core/confirm';
import { toast } from '@/core/toast';

const SECTIONS: { key: Section; label: string; short: string; icon: IconName }[] = [
  { key: 'overview', label: 'Overview', short: 'Overview', icon: 'grid-outline' },
  { key: 'agents', label: 'Agents and usage', short: 'Agents', icon: 'hardware-chip-outline' },
  { key: 'assistant', label: 'Assistant usage', short: 'Assistant', icon: 'sparkles-outline' },
  { key: 'users', label: 'Users', short: 'Users', icon: 'people-outline' },
  { key: 'roles', label: 'Roles', short: 'Roles', icon: 'shield-checkmark-outline' },
  { key: 'activity', label: 'Activity log', short: 'Activity', icon: 'list-outline' },
  { key: 'health', label: 'System health', short: 'Health', icon: 'pulse-outline' },
  { key: 'announcements', label: 'Announcements', short: 'News', icon: 'megaphone-outline' },
  { key: 'settings', label: 'Server settings', short: 'Settings', icon: 'options-outline' },
];
const isSection = (s: unknown): s is Section => SECTIONS.some((x) => x.key === s);

const FILTERS: { key: string | null; label: string }[] = [
  { key: null, label: 'All' }, { key: 'admin', label: 'Admins' }, { key: 'user', label: 'Members' },
];

const MFA_FILTERS: { key: 'on' | 'off'; label: string }[] = [
  { key: 'on', label: '2-step on' }, { key: 'off', label: 'No 2-step' },
];

const confirm = (title: string, message: string, onYes: () => void) => confirmAction(title, message, 'Yes', onYes);

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never';

// ---------- Users ----------

function Action({ label, danger, onPress, disabled }: { label: string; danger?: boolean; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
      style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.action, hovered && { backgroundColor: colors.lineSoft }, disabled && { opacity: 0.5 }]}>
      <Text style={[styles.actionText, danger && { color: colors.danger }]}>{label}</Text>
    </Pressable>
  );
}

function UserCard({ u, me }: { u: AdminUser; me: string | undefined }) {
  const role = useChangeRole();
  const status = useChangeStatus();
  const mfa = useChangeMfa();
  const admin = u.roles.includes('admin');
  const self = u.id === me;
  const busy = role.isPending || status.isPending || mfa.isPending;
  const error = role.error ?? status.error ?? mfa.error;
  const nextMfa = nextMfaOverride(u.mfa_override);
  return (
    <Card style={styles.userCard}>
      <View style={styles.userTop}>
        <Avatar user={{ ...u, avatar_url: null, email_verified: false }} size={40} />
        <View style={{ flex: 1 }}>
          <Text style={text.strong} numberOfLines={1}>{u.display_name ?? u.email.split('@')[0]}{self ? ' (you)' : ''}</Text>
          <Text style={text.muted} numberOfLines={1}>{u.email}</Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          {admin ? <Pill label="Admin" color={colors.warn} bg={colors.warnSoft} /> : <Pill label="Member" />}
          {u.status !== 'active' && <Pill label="Disabled" color={colors.danger} bg={colors.dangerSoft} />}
          {u.mfa_enabled ? <Pill label="2-step on" color={colors.accentDark} bg={colors.accentSoft} />
            : u.mfa_required ? <Pill label="2-step required" color={colors.warn} bg={colors.warnSoft} />
            : u.mfa_override === false ? <Pill label="2-step exempt" /> : null}
        </View>
      </View>
      <Text style={text.muted}>Joined {when(u.created_at)} · last sign-in {when(u.last_login_at)}</Text>
      {!self && (
        <View style={styles.actions}>
          <Action label={nextMfa === true ? 'Require 2-step' : nextMfa === false ? 'Exempt from 2-step' : '2-step: use default'} disabled={busy}
            onPress={() => mfa.mutate({ id: u.id, override: nextMfa })} />
          {u.mfa_enabled && (
            <Action label="Reset 2-step" danger disabled={busy}
              onPress={() => confirm('Reset two-step sign-in?',
                `${u.email} is signed out everywhere and must set up an authenticator again if it's required.`,
                () => mfa.mutate({ id: u.id, override: u.mfa_override ?? null, reset: true }))} />
          )}
          <Action label={admin ? 'Remove admin' : 'Make admin'} disabled={busy}
            onPress={() => confirm(admin ? 'Remove admin role?' : 'Make this user an admin?',
              `${u.email} ${admin ? 'will lose' : 'will get'} access to the admin area.`,
              () => role.mutate({ id: u.id, role: 'admin', grant: !admin }))} />
          <Action label={u.status === 'active' ? 'Disable' : 'Enable'} danger={u.status === 'active'} disabled={busy}
            onPress={() => confirm(u.status === 'active' ? 'Disable this account?' : 'Enable this account?',
              u.status === 'active' ? `${u.email} is signed out everywhere and can't sign in until enabled.` : `${u.email} can sign in again.`,
              () => status.mutate({ id: u.id, status: u.status === 'active' ? 'disabled' : 'active' }))} />
        </View>
      )}
      {error && <Text style={styles.error} accessibilityRole="alert">{errorMessage(error)}</Text>}
    </Card>
  );
}

function UsersSection({ filter, setFilter }: { filter: string | null; setFilter: (f: string | null) => void }) {
  const user = useAuth((s) => s.user);
  const { wide } = useResponsive();
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>({ key: 'created_at', asc: false });
  // Search once typing pauses, not on every letter.
  const search = useDebounced(q.trim());
  const [mfa, setMfa] = useState<'on' | 'off' | null>(null);
  const paging = useServerPaged(undefined, `${search}|${filter}|${mfa}|${sort.key}|${sort.asc}`);
  const users = useAdminUsers(search, filter, { limit: paging.size, offset: paging.offset, sort }, mfa);
  const paged = paging.info(users.data?.total);

  // Picked people for a bulk change. A new search, filter or page starts a new pick.
  const [picked, setPicked] = useState<{ key: string; ids: Set<string> }>({ key: '', ids: new Set() });
  const pickKey = `${search}|${filter}|${mfa}|${paging.offset}`;
  const selected = picked.key === pickKey ? picked.ids : new Set<string>();
  const setSelected = (ids: Set<string>) => setPicked({ key: pickKey, ids });
  const bulk = useBulkChange();
  const apply = (change: BulkChange, what: string) => {
    const ids = [...selected];
    if (!ids.length) return;
    confirmAction(`${what} for ${ids.length} ${ids.length === 1 ? 'person' : 'people'}?`, 'Each change is recorded in the activity log.', 'Apply', () =>
      bulk.mutate({ ids, change }, {
        onSuccess: ({ done, failed }) => {
          setSelected(new Set());
          if (failed) toast.error(`${done} done, ${failed} couldn’t be changed`);
          else toast.success(`${done} ${done === 1 ? 'person' : 'people'} updated`);
        },
      }));
  };
  return (
    <View style={{ gap: 14 }}>
      <View style={[{ gap: 10 }, wide && { flexDirection: 'row', alignItems: 'center' }]}>
        <View style={{ flex: 1 }}>
          <TextField label="Search by name or email" value={q} onChangeText={setQ} autoCapitalize="none" autoCorrect={false} />
        </View>
        <View style={styles.chips}>
          {FILTERS.map((f) => (
            <Pressable key={f.label} accessibilityRole="button" accessibilityState={{ selected: filter === f.key }}
              onPress={() => setFilter(f.key)} style={[styles.chip, filter === f.key && styles.chipOn]}>
              <Text style={[styles.chipText, filter === f.key && { color: '#fff' }]}>{f.label}</Text>
            </Pressable>
          ))}
          {MFA_FILTERS.map((f) => (
            <Pressable key={f.label} accessibilityRole="button" accessibilityState={{ selected: mfa === f.key }}
              onPress={() => setMfa(mfa === f.key ? null : f.key)} style={[styles.chip, mfa === f.key && styles.chipOn]}>
              <Text style={[styles.chipText, mfa === f.key && { color: '#fff' }]}>{f.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <Text style={styles.count}>{users.data ? `${users.data.total} ${users.data.total === 1 ? 'person' : 'people'}` : ' '}</Text>
      {users.isLoading ? <Skeleton rows={6} height={56} /> : users.isError ? (
        <Text style={styles.error}>{errorMessage(users.error)}</Text>
      ) : wide ? (
        <>
          {selected.size > 0 && (
            <View style={styles.bulk} accessibilityRole="toolbar" accessibilityLabel="Change the selected people">
              <Text style={styles.bulkText}>{selected.size} selected</Text>
              {[
                { label: 'Disable', change: { kind: 'status', status: 'disabled' } as BulkChange },
                { label: 'Enable', change: { kind: 'status', status: 'active' } as BulkChange },
                { label: 'Require 2-step', change: { kind: 'mfa', override: true } as BulkChange },
                { label: 'Use app setting for 2-step', change: { kind: 'mfa', override: null } as BulkChange },
              ].map((a) => (
                <Pressable key={a.label} accessibilityRole="button" disabled={bulk.isPending}
                  onPress={() => apply(a.change, a.label)} style={styles.bulkBtn}>
                  <Text style={styles.bulkBtnText}>{a.label}</Text>
                </Pressable>
              ))}
              <Pressable accessibilityRole="button" onPress={() => setSelected(new Set())} style={styles.bulkBtn}>
                <Text style={styles.bulkBtnText}>Clear</Text>
              </Pressable>
            </View>
          )}
          <AdminTable users={users.data?.users ?? []} me={user?.id} sort={sort} paged={paged}
            onSort={(k) => setSort((cur) => firstSort(k, cur))} selected={selected}
            onToggle={(id) => { const n = new Set(selected); if (n.has(id)) n.delete(id); else n.add(id); setSelected(n); }}
            onToggleAll={(ids) => setSelected(ids.every((id) => selected.has(id)) ? new Set() : new Set(ids))} />
        </>
      ) : (
        <View style={{ gap: 10 }}>
          <PageTop paged={paged} />
          {users.data?.users.map((u) => <UserCard key={u.id} u={u} me={user?.id} />)}
          <Pager paged={paged} noun="people" />
        </View>
      )}
      <Text style={text.muted}>Role and account changes are recorded in the activity log. You can’t remove your own admin role, and there’s always at least one admin.</Text>
    </View>
  );
}

// ---------- Roles ----------

const ROLE_META: Record<string, { icon: IconName; color: string; bg: string; can: string[] }> = {
  admin: { icon: 'shield-checkmark', color: colors.warn, bg: colors.warnSoft,
    can: ['Everything a member can do', 'See every user and their sign-in history', 'Make or remove admins, disable accounts', 'See activity, jobs and system health'] },
  user: { icon: 'person', color: colors.accentDark, bg: colors.accentSoft,
    can: ['Use all seven agents on their own data', 'Approve or reject what agents propose', 'Export or delete their own account'] },
};

function RolesSection({ openUsers }: { openUsers: (role: string) => void }) {
  const { wide } = useResponsive();
  const roles = useAdminRoles();
  if (roles.isLoading) return <ActivityIndicator color={colors.accent} />;
  if (roles.isError) return <Text style={styles.error}>{errorMessage(roles.error)}</Text>;
  return (
    <View style={{ gap: 14 }}>
      <View style={[{ gap: 14 }, wide && { flexDirection: 'row', alignItems: 'stretch' }]}>
        {roles.data?.map((r) => {
          const meta = ROLE_META[r.name] ?? { icon: 'key-outline' as IconName, color: colors.fg, bg: colors.bg, can: [] };
          return (
            <Box key={r.name} style={wide ? { flex: 1 } : undefined}
              title={r.name === 'user' ? 'Member' : r.name[0].toUpperCase() + r.name.slice(1)}
              right={<Pill label={`${r.users} ${r.users === 1 ? 'person' : 'people'}`} color={meta.color} bg={meta.bg} />}>
              <View style={styles.roleTop}>
                <View style={[styles.roleIcon, { backgroundColor: meta.bg }]}><Ionicons name={meta.icon} size={22} color={meta.color} /></View>
                <Text style={[text.body, { flex: 1 }]}>{r.description}</Text>
              </View>
              {meta.can.map((c) => (
                <View key={c} style={styles.can}>
                  <Ionicons name="checkmark-circle" size={17} color={meta.color} />
                  <Text style={[text.body, { flex: 1 }]}>{c}</Text>
                </View>
              ))}
              <Pressable accessibilityRole="button" onPress={() => openUsers(r.name)} style={styles.roleButton}>
                <Text style={styles.roleButtonText}>See people with this role</Text>
                <Ionicons name="arrow-forward" size={16} color={colors.accentDark} />
              </Pressable>
            </Box>
          );
        })}
      </View>
      <Text style={text.muted}>Everyone gets the member role. Give or remove the admin role on the Users page, or on the server with: python -m app.admin grant EMAIL</Text>
    </View>
  );
}

// ---------- shell ----------

function SideNav({ section, onChange }: { section: Section; onChange: (s: Section) => void }) {
  return (
    <View style={styles.side}>
      <View accessibilityRole="tablist" accessibilityLabel="Admin sections" style={{ gap: 4 }}>
        {SECTIONS.map((s) => {
          const on = s.key === section;
          return (
            <Pressable key={s.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(s.key)}
              style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.sideItem, on && styles.sideItemOn, hovered && !on && { backgroundColor: 'rgba(255,255,255,0.5)' }]}>
              <Ionicons name={s.icon} size={19} color={on ? colors.accentDark : colors.body} />
              <Text style={[styles.sideText, on && styles.sideTextOn]}>{s.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Pressable accessibilityRole="link" onPress={() => router.push('/dashboard')} style={[styles.sideItem, { marginTop: 14 }]}>
        <Ionicons name="chevron-back" size={19} color={colors.body} />
        <Text style={styles.sideText}>Back to the app</Text>
      </Pressable>
    </View>
  );
}

function TopTabs({ section, onChange }: { section: Section; onChange: (s: Section) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.topTabs} accessibilityRole="tablist">
      {SECTIONS.map((s) => {
        const on = s.key === section;
        return (
          <Pressable key={s.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(s.key)}
            style={[styles.topTab, on && styles.topTabOn]}>
            <Text style={[styles.topTabText, on && { color: '#fff' }]}>{s.short}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export default function AdminArea() {
  const user = useAuth((s) => s.user);
  const { wide, web } = useResponsive();
  const params = useLocalSearchParams<{ section?: string }>();
  const section: Section = isSection(params.section) ? params.section : 'overview';
  const [userFilter, setUserFilter] = useState<string | null>(null);

  // The server checks the role on every admin request; this only avoids showing an empty page.
  if (!isAdmin(user)) return <Redirect href="/dashboard" />;

  const change = (s: Section) => router.setParams({ section: s });
  const label = SECTIONS.find((s) => s.key === section)?.label ?? 'Overview';
  const body = section === 'overview' ? <OverviewSection go={change} />
    : section === 'agents' ? <AgentsSection />
    : section === 'assistant' ? <AssistantSection />
    : section === 'users' ? <UsersSection filter={userFilter} setFilter={setUserFilter} />
      : section === 'roles' ? <RolesSection openUsers={(r) => { setUserFilter(r); change('users'); }} />
        : section === 'activity' ? <ActivitySection />
          : section === 'settings' ? <SettingsSection />
          : section === 'announcements' ? <AnnouncementsSection />
          : <HealthSection />;

  return (
    <Screen title={label} subtitle="Admin" back={!web} width="full">
      {wide ? (
        <View style={styles.layout}>
          <SideNav section={section} onChange={change} />
          <View style={styles.main}>{body}</View>
        </View>
      ) : (
        <>
          <TopTabs section={section} onChange={change} />
          {body}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  layout: { flexDirection: 'row', gap: 28, alignItems: 'flex-start' },
  main: { flex: 1, minWidth: 0 },
  side: { width: 220, gap: 4 },
  sideItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderRadius: radius.md },
  sideItemOn: { backgroundColor: colors.surface, ...shadow.card },
  sideText: { fontSize: 14, color: colors.body },
  sideTextOn: { color: colors.fg, fontWeight: '600' },
  topTabs: { gap: 6, paddingRight: 8 },
  topTab: { minHeight: 40, paddingHorizontal: 16, borderRadius: radius.pill, justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.75)' },
  topTabOn: { backgroundColor: colors.fg },
  topTabText: { fontSize: 13, fontWeight: '600', color: colors.fg },
  count: { fontSize: 14, fontWeight: '600', color: colors.body },
  bulk: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: 10, borderRadius: radius.md, backgroundColor: colors.accentSoft },
  bulkText: { fontSize: 13, fontWeight: '600', color: colors.accentDark, marginRight: 4 },
  bulkBtn: { minHeight: 36, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  bulkBtnText: { fontSize: 12, fontWeight: '600', color: colors.fg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: radius.pill, justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.fg },
  userCard: { padding: 14, gap: 10 },
  userTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  actions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  action: { minHeight: 40, paddingHorizontal: 16, borderRadius: radius.pill, backgroundColor: colors.chip, justifyContent: 'center' },
  actionText: { fontSize: 13, fontWeight: '600', color: colors.fg },
  roleTop: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 },
  roleIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  can: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  roleButton: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 'auto', paddingTop: 8 },
  roleButtonText: { fontSize: 13, fontWeight: '600', color: colors.accentDark },
  error: { color: colors.danger, fontSize: 12 },
});
