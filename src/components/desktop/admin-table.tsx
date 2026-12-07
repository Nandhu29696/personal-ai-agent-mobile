import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PageTop, Pager, type PageInfo } from '@/components/pager';
import { Avatar } from '@/components/profile-menu';
import { Card, Chip, Pill, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import { nextMfaOverride, useChangeMfa, useChangeRole, useChangeStatus, type AdminUser, type UserSort } from '@/core/queries';
import { colors } from '@/core/theme';

/** Desktop web: users as a sortable, paged table. Phones use the cards in app/(app)/admin.tsx. */
export const firstSort = (k: SortKey, cur: Sort): Sort => ({ key: k, asc: cur.key === k ? !cur.asc : k === 'name' });

type SortKey = UserSort['key'];
const METHOD: Record<string, string> = { password: 'Password', google: 'Google', dev: 'Dev' };
const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never';

function confirmWeb(message: string) {
  return !!globalThis.confirm?.(message);
}

function UserRow({ u, me }: { u: AdminUser; me: string | undefined }) {
  const role = useChangeRole();
  const status = useChangeStatus();
  const mfa = useChangeMfa();
  const [manage, setManage] = useState(false);
  const admin = u.roles.includes('admin');
  const self = u.id === me;
  const busy = role.isPending || status.isPending || mfa.isPending;
  const error = role.error ?? status.error ?? mfa.error;
  const nextMfa = nextMfaOverride(u.mfa_override);
  return (
    <View style={styles.rowWrap}>
      <View style={styles.tr}>
        <View style={[styles.colUser, { flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
          <Avatar user={{ ...u, avatar_url: null, email_verified: false }} size={34} />
          <View style={{ flex: 1 }}>
            <Text style={text.strong} numberOfLines={1}>{u.display_name ?? u.email.split('@')[0]}{self ? ' (you)' : ''}</Text>
            <Text style={text.muted} numberOfLines={1}>{u.email}</Text>
          </View>
        </View>
        <View style={[styles.colRoles, { flexDirection: 'row', gap: 6 }]}>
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
        {!self && (
          <Pressable accessibilityRole="button" accessibilityLabel={`Manage ${u.email}`} accessibilityState={{ expanded: manage }}
            onPress={() => setManage((v) => !v)} style={styles.manage}>
            <Ionicons name="ellipsis-horizontal" size={18} color={colors.body} />
          </Pressable>
        )}
        {!self && manage && (
        <View style={[styles.colActions, { flexDirection: 'row', gap: 6 }]}>
            <>
              <Chip label={nextMfa === true ? 'Require 2-step' : nextMfa === false ? 'Exempt 2-step' : '2-step: default'} disabled={busy}
                onPress={() => mfa.mutate({ id: u.id, override: nextMfa })} />
              {u.mfa_enabled && (
                <Chip label="Reset 2-step" tone="danger" disabled={busy}
                  onPress={() => confirmWeb(`Reset two-step sign-in for ${u.email}? They are signed out everywhere and must set up an authenticator again if it's required.`)
                    && mfa.mutate({ id: u.id, override: u.mfa_override ?? null, reset: true })} />
              )}
              <Chip label={admin ? 'Remove admin' : 'Make admin'} disabled={busy}
                onPress={() => confirmWeb(`${admin ? 'Remove admin role from' : 'Make admin:'} ${u.email}?`)
                  && role.mutate({ id: u.id, role: 'admin', grant: !admin })} />
              <Chip label={u.status === 'active' ? 'Disable' : 'Enable'} tone={u.status === 'active' ? 'danger' : 'accent'} disabled={busy}
                onPress={() => confirmWeb(u.status === 'active'
                  ? `Disable ${u.email}? They are signed out everywhere and can't sign in until enabled.`
                  : `Enable ${u.email}?`)
                  && status.mutate({ id: u.id, status: u.status === 'active' ? 'disabled' : 'active' })} />
            </>
        </View>
        )}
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
export function AdminTable({ users, me, sort, onSort, paged }: {
  users: AdminUser[]; me: string | undefined; sort: Sort; onSort: (k: SortKey) => void; paged: PageInfo;
}) {
  return (
    <Card>
      <PageTop paged={paged} />
      <View style={[styles.tr, styles.thead]}>
        <Head sort={sort} onSort={onSort} label="User" k="name" style={styles.colUser} />
        <Head sort={sort} onSort={onSort} label="Roles" style={styles.colRoles} />
        <Head sort={sort} onSort={onSort} label="Status" style={styles.colStatus} />
        <Head sort={sort} onSort={onSort} label="2-step" style={styles.colMfa} />
        <Head sort={sort} onSort={onSort} label="Sign-in" style={styles.colMethod} />
        <Head sort={sort} onSort={onSort} label="Joined" k="created_at" style={styles.colDate} />
        <Head sort={sort} onSort={onSort} label="Last sign-in" k="last_login_at" style={styles.colDate} />
      </View>
      {users.length ? users.map((u) => <UserRow key={u.id} u={u} me={me} />) : (
        <View style={{ padding: 28, alignItems: 'center' }}><Text style={text.muted}>No users match.</Text></View>
      )}
      <Pager paged={paged} noun="users" />
    </Card>
  );
}

const styles = StyleSheet.create({
  rowWrap: { borderBottomWidth: 1, borderBottomColor: colors.lineSoft },
  tr: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  thead: { backgroundColor: 'rgba(242,244,249,0.6)', borderBottomWidth: 1, borderBottomColor: colors.lineSoft, paddingVertical: 10 },
  th: { fontSize: 11, fontWeight: '600', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  cell: { fontSize: 13, color: colors.body },
  // Fixed columns don't shrink, so dates stay on one line; the user column takes what's left.
  colUser: { flex: 1, minWidth: 170 },
  colRoles: { width: 130, flexShrink: 0 },
  colStatus: { width: 74, flexShrink: 0 },
  colMfa: { width: 76, flexShrink: 0 },
  colMethod: { width: 70, flexShrink: 0 },
  colDate: { width: 96, flexShrink: 0 },
  // Too many buttons for a column: they sit on a line of their own under the person.
  colActions: { flexBasis: '100%', flexWrap: 'wrap', justifyContent: 'flex-start', paddingLeft: 44 },
  manage: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  error: { color: colors.danger, fontSize: 12, paddingHorizontal: 16, paddingBottom: 10 },
});
