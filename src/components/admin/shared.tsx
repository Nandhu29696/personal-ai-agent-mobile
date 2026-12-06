import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { text } from '@/components/ui';
import type { AdminAuditEvent, AdminHealth } from '@/core/queries';
import { colors, radius, shadow, type IconName } from '@/core/theme';

export const whenTime = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : '—');

export function ago(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** "Today", "Yesterday" or the date: headings for a day-grouped list. */
export function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
}

type Kind = { icon: IconName; color: string; bg: string };
const KINDS: Record<string, Kind> = {
  auth: { icon: 'log-in-outline', color: colors.accentDark, bg: colors.accentSoft },
  role: { icon: 'shield-checkmark-outline', color: colors.warn, bg: colors.warnSoft },
  account: { icon: 'person-outline', color: colors.danger, bg: colors.dangerSoft },
  user: { icon: 'person-add-outline', color: colors.accentDark, bg: colors.accentSoft },
  approval: { icon: 'checkmark-done-outline', color: '#5d4291', bg: '#ebe4f5' },
  integration: { icon: 'link-outline', color: '#2a5a80', bg: '#dde9f3' },
  task: { icon: 'checkbox-outline', color: colors.accentDark, bg: colors.accentSoft },
  whatsapp: { icon: 'chatbubble-outline', color: '#3f6a20', bg: '#e2eed8' },
  reminder: { icon: 'time-outline', color: colors.warn, bg: colors.warnSoft },
  seed: { icon: 'flask-outline', color: '#5d4291', bg: '#ebe4f5' },
  admin: { icon: 'options-outline', color: colors.warn, bg: colors.warnSoft },
};
const ALERT: Kind = { icon: 'alert-circle-outline', color: colors.danger, bg: colors.dangerSoft };

const PHRASES: Record<string, (target: string | null) => string> = {
  'auth.sign_in': () => 'signed in',
  'auth.sign_out': () => 'signed out',
  'auth.sign_out_all': () => 'signed out on every device',
  'auth.password_changed': () => 'changed their password',
  'auth.password_reset': () => 'had their password reset',
  'auth.password_locked': () => 'was locked out after too many wrong passwords',
  'auth.refresh_reuse_detected': () => 'had a reused sign-in token blocked',
  'user.registered': () => 'created an account',
  'user.created': () => 'was added',
  'role.granted': (t) => `was given the ${t ?? ''} role`,
  'role.revoked': (t) => `lost the ${t ?? ''} role`,
  'account.disabled': () => 'was disabled',
  'admin.setting_changed': (t) => `changed the server setting ${t ?? ''}`,
  'account.active': () => 'was enabled again',
  'approval.proposed': () => 'got a new approval request',
  'approval.executed': () => 'approved an action',
  'approval.rejected': () => 'rejected an action',
  'approval.expired': () => 'let an approval expire',
  'integration.connected': (t) => `connected ${t ?? 'an account'}`,
  'integration.disconnected': (t) => `disconnected ${t ?? 'an account'}`,
  'task.completed': () => 'completed a task',
  'task.reopened': () => 'reopened a task',
  'whatsapp.opted_in': () => 'turned on WhatsApp alerts',
  'whatsapp.opted_out': () => 'turned off WhatsApp alerts',
  'reminder.cancelled': () => 'cancelled a reminder',
  'seed.loaded': () => 'loaded the sample data',
};

/** A plain-English line for one audit event, plus its icon colours. */
export function describe(e: AdminAuditEvent): { who: string; what: string; kind: Kind } {
  const who = e.owner_email ? e.owner_email.split('@')[0] : 'System';
  const phrase = PHRASES[e.action];
  const prefix = e.action.split('.')[0];
  const bad = e.action === 'auth.password_locked' || e.action === 'auth.refresh_reuse_detected' || e.action === 'account.disabled';
  return {
    who,
    what: phrase ? phrase(e.target) : `${e.action}${e.target ? ` · ${e.target}` : ''}`,
    kind: bad ? ALERT : KINDS[prefix] ?? { icon: 'ellipse-outline', color: colors.muted, bg: colors.bg },
  };
}

export function ActivityRow({ event, last }: { event: AdminAuditEvent; last?: boolean }) {
  const { who, what, kind } = describe(event);
  return (
    <View style={[styles.activity, !last && styles.divider]}>
      <View style={[styles.activityIcon, { backgroundColor: kind.bg }]}>
        <Ionicons name={kind.icon} size={17} color={kind.color} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={styles.activityText}><Text style={{ fontWeight: '600' }}>{who}</Text> {what}</Text>
        <Text style={text.muted} numberOfLines={1}>{ago(event.created_at)} · {event.action}</Text>
      </View>
    </View>
  );
}

const DOT: Record<AdminHealth['state'], string> = { ok: '#1d8a5b', warn: '#c58a00', down: colors.danger, off: '#a3a9b5' };

export function HealthRow({ item, last }: { item: AdminHealth; last?: boolean }) {
  return (
    <View style={[styles.health, !last && styles.divider]} accessibilityLabel={`${item.name}: ${item.state}, ${item.detail}`}>
      <View style={[styles.dot, { backgroundColor: DOT[item.state] }]} />
      <Text style={[text.strong, { flex: 1, fontWeight: '500' }]}>{item.name}</Text>
      <Text style={[text.muted, item.state === 'warn' && { color: colors.warn }, item.state === 'down' && { color: colors.danger }]}>
        {item.detail}
      </Text>
    </View>
  );
}

/** A white card with a title row: the building block of the admin pages. */
export function Box({ title, right, children, style }: {
  title: string; right?: ReactNode; children: ReactNode; style?: object;
}) {
  return (
    <View style={[styles.box, style]}>
      <View style={styles.boxHead}>
        <Text style={styles.boxTitle} accessibilityRole="header">{title}</Text>
        {right}
      </View>
      {children}
    </View>
  );
}

export function DataRow({ children, last }: { children: ReactNode; last: boolean }) {
  return <View style={[styles.dataRow, !last && styles.divider]}>{children}</View>;
}

export function EmptyState({ message }: { message: string }) {
  return (
    <View style={styles.empty}>
      <Ionicons name="file-tray-outline" size={22} color={colors.muted} />
      <Text style={text.muted}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: 18, gap: 10, ...shadow.card },
  boxHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 2 },
  boxTitle: { fontSize: 17, fontWeight: '600', color: colors.fg, letterSpacing: -0.2 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.lineSoft },
  activity: { flexDirection: 'row', gap: 12, paddingVertical: 10, alignItems: 'center' },
  activityIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  activityText: { fontSize: 13, lineHeight: 19, color: colors.fg },
  health: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  dataRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11 },
  empty: { minHeight: 88, alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14 },
});
