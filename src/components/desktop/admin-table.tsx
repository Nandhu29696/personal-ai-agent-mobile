import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { PageTop, Pager, type PageInfo } from '@/components/pager';
import { Avatar } from '@/components/profile-menu';
import { Card, Pill, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import { nextMfaOverride, useChangeMfa, useChangeRole, useChangeStatus, type AdminUser, type UserSort } from '@/core/queries';
import { colors } from '@/core/theme';

/** Desktop web: users as a sortable, paged table. Phones use the cards in app/(app)/admin.tsx. */
export const firstSort = (k: SortKey, cur: Sort): Sort => ({ key: k, asc: cur.key === k ? !cur.asc : k === 'name' });

const TABLE_MIN = 920;
type SortKey = UserSort['key'];
const METHOD: Record<string, string> = { password: 'Password', google: 'Google', dev: 'Dev' };
const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never';

function confirmWeb(message: string) {
  return !!globalThis.confirm?.(message);
}

/** One round icon button in the Actions column. Its label is also its tooltip and screen-reader name. */
function ActionIcon({ icon, label, onPress, disabled, tone, on }: {
  icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void;
  disabled?: boolean; tone?: 'danger' | 'accent'; on?: boolean;
}) {
  const color = tone === 'danger' ? colors.danger : tone === 'accent' ? colors.accentDark : colors.body;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled, selected: on }}
      disabled={disabled} onPress={onPress}
      style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [
        styles.icon, on && { backgroundColor: colors.accentSoft }, (hovered || pressed) && styles.iconHover, disabled && { opacity: 0.4 }]}>
      <Ionicons name={icon} size={18} color={color} />
    </Pressable>
  );
}

function Check({ on, label, onPress, disabled }: { on: boolean; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked: on, disabled: !!disabled }}
      aria-checked={on} disabled={disabled} onPress={onPress} hitSlop={6} style={styles.colCheck}>
      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={20} color={disabled ? colors.line : on ? colors.accentDark : colors.muted} />
    </Pressable>
  );
}

function UserRow({ u, me, selected, onToggle }: { u: AdminUser; me: string | undefined; selected: boolean; onToggle: () => void }) {
  const role = useChangeRole();
  const status = useChangeStatus();
  const mfa = useChangeMfa();
  const admin = u.roles.includes('admin');
  const self = u.id === me;
  const busy = role.isPending || status.isPending || mfa.isPending;
  const error = role.error ?? status.error ?? mfa.error;
  const nextMfa = nextMfaOverride(u.mfa_override);
  const mfaLabel = nextMfa === true ? 'Require 2-step' : nextMfa === false ? 'Exempt from 2-step' : 'Use the app-wide 2-step setting';
  return (
    <View style={styles.rowWrap}>
      <View style={[styles.tr, selected && { backgroundColor: colors.accentSoft }]}>
        <Check on={selected} disabled={self} onPress={onToggle} label={`Select ${u.email}`} />
        <View style={[styles.colUser, { flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
          <Avatar user={{ ...u, avatar_url: null, email_verified: false }} size={34} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={text.strong} numberOfLines={1}>{u.display_name ?? u.email.split('@')[0]}{self ? ' (you)' : ''}</Text>
            <Text style={text.muted} numberOfLines={1}>{u.email}</Text>
          </View>
        </View>
        <View style={[styles.colRoles, styles.cellRow]}>
          {admin && <Pill label="Admin" color={colors.warn} bg={colors.warnSoft} />}
          <Pill label="Member" color={colors.accentDark} bg={colors.accentSoft} />
        </View>
        <View style={styles.colStatus}>
          {u.status === 'active'
            ? <Pill label="Active" color={colors.accentDark} bg={colors.accentSoft} />
            : <Pill label="Disabled" color={colors.danger} bg={colors.dangerSoft} />}
        </View>
        <View style={styles.colMfa}>
          {u.mfa_enabled ? <Pill label="On" color={colors.accentDark} bg={colors.accentSoft} />
            : u.mfa_required ? <Pill label="Required" color={colors.warn} bg={colors.warnSoft} />
            : u.mfa_override === false ? <Pill label="Exempt" /> : <Pill label="Off" />}
        </View>
        <Text style={[styles.cell, styles.colMethod]} numberOfLines={1}>{u.sign_in_methods.map((m) => METHOD[m] ?? m).join(', ') || '—'}</Text>
        <Text style={[styles.cell, styles.colDate]} numberOfLines={1}>{when(u.created_at)}</Text>
        <Text style={[styles.cell, styles.colDate]} numberOfLines={1}>{when(u.last_login_at)}</Text>
        <View style={[styles.colActions, styles.cellRow]}>
          {self ? <Text style={text.muted}>—</Text> : (
            <>
              <ActionIcon icon="shield-checkmark-outline" label={mfaLabel} disabled={busy}
                on={u.mfa_override === true}
                onPress={() => mfa.mutate({ id: u.id, override: nextMfa })} />
              {u.mfa_enabled ? (
                <ActionIcon icon="refresh-outline" label="Reset 2-step" tone="danger" disabled={busy}
                  onPress={() => confirmWeb(`Reset two-step sign-in for ${u.email}? They are signed out everywhere and must set up an authenticator again if it's required.`)
                    && mfa.mutate({ id: u.id, override: u.mfa_override ?? null, reset: true })} />
              ) : <View style={styles.icon} />}
              <ActionIcon icon={admin ? 'star' : 'star-outline'} label={admin ? 'Remove admin' : 'Make admin'} disabled={busy} on={admin}
                onPress={() => confirmWeb(`${admin ? 'Remove admin role from' : 'Make admin:'} ${u.email}?`)
                  && role.mutate({ id: u.id, role: 'admin', grant: !admin })} />
              <ActionIcon icon={u.status === 'active' ? 'ban-outline' : 'checkmark-circle-outline'}
                label={u.status === 'active' ? 'Disable account' : 'Enable account'}
                tone={u.status === 'active' ? 'danger' : 'accent'} disabled={busy}
                onPress={() => confirmWeb(u.status === 'active'
                  ? `Disable ${u.email}? They are signed out everywhere and can't sign in until enabled.`
                  : `Enable ${u.email}?`)
                  && status.mutate({ id: u.id, status: u.status === 'active' ? 'disabled' : 'active' })} />
            </>
          )}
        </View>
      </View>
      {error && <Text style={styles.error}>{errorMessage(error)}</Text>}
    </View>
  );
}

export type Sort = UserSort;

function Head({ label, k, style, sort, onSort }: { label: string; k?: SortKey; style: object; sort: Sort; onSort: (k: SortKey) => void }) {
  return (
    <Pressable accessibilityRole={k ? 'button' : undefined} disabled={!k} onPress={() => k && onSort(k)}
      style={[style, { flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
      <Text style={styles.th}>{label}</Text>
      {k && sort.key === k && <Ionicons name={sort.asc ? 'arrow-up' : 'arrow-down'} size={12} color={colors.muted} />}
    </Pressable>
  );
}

/** The users table. Sorting and paging happen on the server, so they cover every user. */
export function AdminTable({ users, me, sort, onSort, paged, selected, onToggle, onToggleAll }: {
  users: AdminUser[]; me: string | undefined; sort: Sort; onSort: (k: SortKey) => void; paged: PageInfo;
  selected: ReadonlySet<string>; onToggle: (id: string) => void; onToggleAll: (ids: string[]) => void;
}) {
  const pickable = users.filter((u) => u.id !== me).map((u) => u.id);
  const all = pickable.length > 0 && pickable.every((id) => selected.has(id));
  const [width, setWidth] = useState(0);
  return (
    <Card>
      <PageTop paged={paged} />
      <ScrollView horizontal showsHorizontalScrollIndicator onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={{ width: Math.max(TABLE_MIN, width) }}>
      <View style={[styles.tr, styles.thead]}>
        <Check on={all} disabled={!pickable.length} onPress={() => onToggleAll(pickable)} label="Select everyone on this page" />
        <Head sort={sort} onSort={onSort} label="User" k="name" style={styles.colUser} />
        <Head sort={sort} onSort={onSort} label="Roles" style={styles.colRoles} />
        <Head sort={sort} onSort={onSort} label="Status" style={styles.colStatus} />
        <Head sort={sort} onSort={onSort} label="2-step" style={styles.colMfa} />
        <Head sort={sort} onSort={onSort} label="Sign-in" style={styles.colMethod} />
        <Head sort={sort} onSort={onSort} label="Joined" k="created_at" style={styles.colDate} />
        <Head sort={sort} onSort={onSort} label="Last sign-in" k="last_login_at" style={styles.colDate} />
        <Head sort={sort} onSort={onSort} label="Actions" style={styles.colActions} />
      </View>
      {users.length ? users.map((u) => <UserRow key={u.id} u={u} me={me} selected={selected.has(u.id)} onToggle={() => onToggle(u.id)} />) : (
        <View style={{ padding: 28, alignItems: 'center' }}><Text style={text.muted}>No users match.</Text></View>
      )}
      </View>
      </ScrollView>
      <Pager paged={paged} noun="users" />
    </Card>
  );
}

const styles = StyleSheet.create({
  rowWrap: { borderBottomWidth: 1, borderBottomColor: colors.lineSoft },
  // One width per column, shared by the header and every row, so each value sits under its title.
  tr: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 12 },
  thead: { backgroundColor: 'rgba(242,244,249,0.6)', borderBottomWidth: 1, borderBottomColor: colors.lineSoft, paddingVertical: 10 },
  th: { fontSize: 11, fontWeight: '600', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  cell: { fontSize: 13, color: colors.body },
  cellRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  colCheck: { width: 24, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  colUser: { flex: 1, flexBasis: 0, minWidth: 150 },
  colRoles: { width: 128, flexShrink: 0 },
  colStatus: { width: 72, flexShrink: 0 },
  colMfa: { width: 72, flexShrink: 0 },
  colMethod: { width: 72, flexShrink: 0 },
  colDate: { width: 80, flexShrink: 0 },
  colActions: { width: 146, flexShrink: 0 },
  icon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  iconHover: { backgroundColor: colors.chip },
  error: { color: colors.danger, fontSize: 12, paddingHorizontal: 16, paddingBottom: 10 },
});
