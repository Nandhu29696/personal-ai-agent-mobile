import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { ActivityRow, EmptyState, dayLabel } from '@/components/admin/shared';
import { TextField } from '@/components/fields';
import { Card, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import { PageTop, Pager, useServerPaged } from '@/components/pager';
import { useAdminAuditPage, type AdminAuditEvent } from '@/core/queries';
import { colors, radius } from '@/core/theme';

// Each filter is a search on the action name, which the server matches anywhere in it.
const FILTERS: { label: string; q: string }[] = [
  { label: 'All', q: '' },
  { label: 'Sign-in', q: 'auth.' },
  { label: 'Roles', q: 'role.' },
  { label: 'Accounts', q: 'account.' },
  { label: 'Sign-ups', q: 'user.' },
  { label: 'Approvals', q: 'approval.' },
  { label: 'Connections', q: 'integration.' },
];

function group(events: AdminAuditEvent[]): [string, AdminAuditEvent[]][] {
  const out: [string, AdminAuditEvent[]][] = [];
  for (const e of events) {
    const label = dayLabel(e.created_at);
    const last = out[out.length - 1];
    if (last && last[0] === label) last[1].push(e);
    else out.push([label, [e]]);
  }
  return out;
}

export function ActivitySection() {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const q = search.trim() || filter;
  const paging = useServerPaged(undefined, q);
  const audit = useAdminAuditPage(q, paging.size, paging.offset);
  const events = audit.data?.items ?? [];
  const paged = paging.info(audit.data?.total);

  return (
    <View style={{ gap: 14 }}>
      <TextField label="Search person, action or target" value={search} onChangeText={setSearch}
        autoCapitalize="none" autoCorrect={false} />
      <View style={styles.filters} accessibilityRole="radiogroup">
        {FILTERS.map((f) => {
          const on = !search.trim() && filter === f.q;
          return (
            <Pressable key={f.label} accessibilityRole="radio" accessibilityState={{ checked: on }}
              onPress={() => { setSearch(''); setFilter(f.q); }}
              style={[styles.chip, on && styles.chipOn]}>
              <Text style={[styles.chipText, on && { color: '#fff' }]}>{f.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <PageTop paged={paged} />
      {audit.isLoading ? <ActivityIndicator color={colors.accent} /> : audit.isError ? (
        <Text style={styles.error}>{errorMessage(audit.error)}</Text>
      ) : events.length === 0 ? (
        <Card><EmptyState message="No matching activity." /></Card>
      ) : group(events).map(([label, items]) => (
        <View key={label} style={{ gap: 8 }}>
          <Text style={styles.day}>{label}</Text>
          <Card style={{ paddingHorizontal: 16, paddingVertical: 4 }}>
            {items.map((e, i) => <ActivityRow key={e.id} event={e} last={i === items.length - 1} />)}
          </Card>
        </View>
      ))}

      <Pager paged={paged} noun="events" />
      <Text style={text.muted}>Account, role and admin actions are kept in the audit log. Message contents are never recorded.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 38, paddingHorizontal: 14, borderRadius: radius.pill, justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.75)' },
  chipOn: { backgroundColor: colors.fg },
  chipText: { fontSize: 13, fontWeight: '500', color: colors.fg },
  day: { fontSize: 11, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6, marginLeft: 4 },
  more: { minHeight: 48, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.75)', alignItems: 'center', justifyContent: 'center' },
  moreText: { fontSize: 14, fontWeight: '600', color: colors.accentDark },
  error: { color: colors.danger, fontSize: 13 },
});
