import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Box, DataRow, EmptyState, HealthRow, whenTime } from '@/components/admin/shared';
import { TextField } from '@/components/fields';
import { PageTop, Pager, usePaged, useServerPaged } from '@/components/pager';
import { IconButton, Pill, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import { useAdminOperations, useAdminOverview, useAdminRequestLogs } from '@/core/queries';
import { useResponsive } from '@/core/responsive';
import { colors } from '@/core/theme';

const label = (name: string) => name.replace(/_/g, ' ');

/** Services, workers, background jobs and failed or slow requests. Refreshes on its own. */
export function HealthSection() {
  const { wide } = useResponsive();
  const [requestQuery, setRequestQuery] = useState('');
  const [statusCode, setStatusCode] = useState('');
  const overview = useAdminOverview();
  const operations = useAdminOperations();
  const reqPaging = useServerPaged(undefined, `${requestQuery}|${statusCode}`);
  const requests = useAdminRequestLogs(requestQuery, statusCode, reqPaging.size, reqPaging.offset);
  const reqPaged = reqPaging.info(requests.data?.total);
  const ops = operations.data;
  const runs = usePaged(ops?.recent_runs);
  const health = usePaged(overview.data?.health);
  const workers = usePaged(ops?.workers);
  const jobs = usePaged(ops?.jobs);

  return (
    <View style={{ gap: 18 }}>
      <View style={[styles.row, !wide && styles.column]}>
        <Box title="Services" style={wide ? styles.flex1 : undefined}
          right={<IconButton icon="refresh" label="Refresh" size={38}
            onPress={() => { void overview.refetch(); void operations.refetch(); void requests.refetch(); }} />}>
          <PageTop paged={health} />
          {overview.isLoading ? <ActivityIndicator color={colors.accent} />
            : health.shown.map((h, i, all) => <HealthRow key={h.name} item={h} last={i === all.length - 1 && health.pages === 1} />)}
          {overview.isError && <Text style={styles.error}>{errorMessage(overview.error)}</Text>}
          <Pager paged={health} noun="services" />
        </Box>

        <Box title="Workers" style={wide ? styles.flex1 : undefined}>
          <PageTop paged={workers} />
          {operations.isLoading ? <ActivityIndicator color={colors.accent} /> : workers.total ? workers.shown.map((w, i, all) => (
            <DataRow key={w.worker_id} last={i === all.length - 1 && workers.pages === 1}>
              <View style={styles.icon}><Ionicons name="server-outline" size={17} color={w.online ? colors.accent : colors.muted} /></View>
              <View style={styles.copy}>
                <Text style={text.strong} numberOfLines={1}>{w.worker_id}</Text>
                <Text style={text.muted}>Seen {whenTime(w.last_seen_at)} · every {w.poll_seconds}s</Text>
              </View>
              <Pill label={w.online ? 'Online' : 'Offline'} color={w.online ? colors.accentDark : colors.muted}
                bg={w.online ? colors.accentSoft : colors.bg} />
            </DataRow>
          )) : <EmptyState message="No worker has checked in yet. Start it with: python -m app.worker" />}
          <Pager paged={workers} noun="workers" />
        </Box>
      </View>

      <View style={[styles.row, !wide && styles.column]}>
        <Box title="Background jobs" style={wide ? styles.flex1 : undefined}>
          <PageTop paged={jobs} />
          {operations.isLoading ? <ActivityIndicator color={colors.accent} /> : jobs.total ? jobs.shown.map((j, i, all) => {
            const failed = j.last_status === 'failed';
            return (
              <DataRow key={j.name} last={i === all.length - 1 && jobs.pages === 1}>
                <View style={[styles.icon, failed && { backgroundColor: colors.dangerSoft }]}>
                  <Ionicons name="flash-outline" size={16} color={failed ? colors.danger : colors.accent} />
                </View>
                <View style={styles.copy}>
                  <Text style={[text.strong, { textTransform: 'capitalize' }]}>{label(j.name)}</Text>
                  <Text style={text.muted} numberOfLines={1}>
                    {j.last_completed_at ? whenTime(j.last_completed_at) : 'Not run yet'}
                    {j.last_duration_ms == null ? '' : ` · ${j.last_duration_ms.toLocaleString()} ms`}
                  </Text>
                  {j.last_error_type && <Text style={styles.error}>{j.last_error_type}</Text>}
                </View>
                <Pill label={j.last_status ?? 'Pending'} color={failed ? colors.danger : colors.accentDark}
                  bg={failed ? colors.dangerSoft : colors.accentSoft} />
              </DataRow>
            );
          }) : <EmptyState message="No job runs recorded yet." />}
          <Pager paged={jobs} noun="jobs" />
        </Box>

        <Box title="Recent job runs" style={wide ? styles.flex1 : undefined}>
          <PageTop paged={runs} />
          {operations.isLoading ? <ActivityIndicator color={colors.accent} /> : runs.total ? runs.shown.map((r, i, all) => {
            const failed = r.status === 'failed';
            return (
              <DataRow key={r.id} last={i === all.length - 1 && runs.pages === 1}>
                <View style={[styles.icon, failed && { backgroundColor: colors.dangerSoft }]}>
                  <Ionicons name={failed ? 'close' : 'checkmark'} size={16} color={failed ? colors.danger : colors.accent} />
                </View>
                <View style={styles.copy}>
                  <Text style={[text.strong, { textTransform: 'capitalize' }]}>{label(r.job_name)}</Text>
                  <Text style={text.muted} numberOfLines={1}>
                    {whenTime(r.completed_at)} · {r.duration_ms.toLocaleString()} ms · {r.result_count} item(s)
                  </Text>
                </View>
              </DataRow>
            );
          }) : <EmptyState message="No job activity yet." />}
          <Pager paged={runs} noun="runs" />
        </Box>
      </View>

      <Box title="Failed or slow requests">
        <View style={[{ gap: 8 }, wide && { flexDirection: 'row', alignItems: 'flex-end' }]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <TextField label="Path or request ID" value={requestQuery} onChangeText={setRequestQuery}
              autoCapitalize="none" autoCorrect={false} />
          </View>
          <View style={{ width: wide ? 140 : undefined }}>
            <TextField label="Status code" value={statusCode} onChangeText={setStatusCode}
              keyboardType="number-pad" maxLength={3} />
          </View>
        </View>
        <PageTop paged={reqPaged} />
        {requests.isLoading ? <ActivityIndicator color={colors.accent} /> : requests.data?.items.length ? requests.data.items.map((r, i, all) => {
          const bad = r.status_code >= 500;
          return (
            <DataRow key={r.id} last={i === all.length - 1 && reqPaged.pages === 1}>
              <Pill label={String(r.status_code)} color={bad ? colors.danger : colors.warn} bg={bad ? colors.dangerSoft : colors.warnSoft} />
              <View style={styles.copy}>
                <Text style={text.strong} numberOfLines={1}>{r.method} {r.path}</Text>
                <Text style={text.muted} numberOfLines={1}>{whenTime(r.occurred_at)} · {r.duration_ms.toLocaleString()} ms · {r.request_id}</Text>
              </View>
            </DataRow>
          );
        }) : <EmptyState message="No failed or slow requests." />}
        <Pager paged={reqPaged} noun="requests" />
        {requests.isError && <Text style={styles.error}>{errorMessage(requests.error)}</Text>}
        <Text style={text.muted}>Only failed or slow requests are kept, for 30 days, without query strings or bodies.</Text>
      </Box>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 18, alignItems: 'flex-start' },
  column: { flexDirection: 'column', alignItems: 'stretch' },
  flex1: { flex: 1, minWidth: 0, alignSelf: 'stretch' },
  icon: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  error: { color: colors.danger, fontSize: 12 },
});
