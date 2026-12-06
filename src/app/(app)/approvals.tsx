import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { PageTop, Pager, usePaged } from '@/components/pager';
import { Button, Card, Pill, Row, Screen, SectionTitle, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import { useResponsive } from '@/core/responsive';
import {
  formatDue,
  useApprovals,
  useCancelReminder,
  useDecide,
  useReminders,
  type Approval,
} from '@/core/queries';
import { AGENTS, colors, type AgentKey } from '@/core/theme';
import { useOneAtATime } from '@/core/use-one-at-a-time';

const LEVELS: Record<Approval['level'], { label: string; color: string; bg: string }> = {
  L0: { label: 'L0 · Read', color: '#3e5f80', bg: '#e3ebf3' },
  L1: { label: 'L1 · Draft', color: colors.accentDark, bg: colors.accentSoft },
  L2: { label: 'L2 · Act', color: colors.warn, bg: colors.warnSoft },
  L3: { label: 'L3 · Commit', color: '#8a3220', bg: colors.dangerSoft },
};

function ApprovalCard({ approval }: { approval: Approval }) {
  const decide = useOneAtATime(useDecide());
  const level = LEVELS[approval.level];
  const agent = AGENTS[approval.agent as AgentKey];
  const when = typeof approval.payload.remind_at === 'string' ? approval.payload.remind_at : null;
  const list = (key: string) => (Array.isArray(approval.payload[key]) ? (approval.payload[key] as string[]) : []);
  const pack = list('pack');
  const prep = list('prep');

  return (
    <Card style={[styles.card, approval.level === 'L3' && { borderColor: '#e6b3a6' }]}>
      <View style={styles.between}>
        <Text style={text.muted}>{agent?.title ?? approval.agent}</Text>
        <Pill label={level.label} color={level.color} bg={level.bg} />
      </View>
      <Text style={styles.title}>{approval.summary}</Text>
      {when && <Text style={text.body}>When: {formatDue(when)}</Text>}
      {pack.length > 0 && <Text style={text.body}>Pack: {pack.join(', ')}</Text>}
      {prep.length > 0 && <Text style={text.body}>To do first: {prep.join(' · ')}</Text>}
      <Text style={text.muted}>
        {approval.level === 'L3'
          ? 'This affects someone else and needs your approval every time.'
          : 'You can undo this after it runs.'}
      </Text>
      {decide.isError && <Text style={styles.error}>{errorMessage(decide.error)}</Text>}
      <View style={styles.actions}>
        <Button label="Approve" disabled={decide.isPending}
          color={approval.level === 'L3' ? colors.danger : undefined}
          onPress={() => decide.mutate({ approval, decision: 'approve' })} />
        <Button label="Reject" variant="secondary" disabled={decide.isPending}
          onPress={() => decide.mutate({ approval, decision: 'reject' })} />
      </View>
    </Card>
  );
}

export default function Approvals() {
  const { wide } = useResponsive();
  const approvals = useApprovals();
  const reminders = useReminders();
  const cancel = useCancelReminder();
  const waiting = usePaged(approvals.data);
  const scheduled = usePaged(reminders.data);

  return (
    <Screen width={wide ? 'full' : 'form'} back title="Approvals" subtitle="Nothing runs until you say so">
      <View style={[styles.columns, !wide && styles.columnsCompact]}>
        <View style={styles.column}>
          <SectionTitle>Waiting for your approval</SectionTitle>
          {approvals.isLoading ? (
            <ActivityIndicator color={colors.accent} />
          ) : approvals.isError ? (
            <Text style={styles.error}>{errorMessage(approvals.error)}</Text>
          ) : approvals.data?.length ? (
            <>
              <PageTop paged={waiting} />
              {waiting.shown.map((a) => <ApprovalCard key={a.id} approval={a} />)}
              <Pager paged={waiting} noun="approvals" style={{ paddingHorizontal: 0 }} />
            </>
          ) : (
            <Text style={text.muted}>Nothing is waiting for your approval.</Text>
          )}
        </View>

        <View style={styles.column}>
          <SectionTitle>Scheduled reminders</SectionTitle>
          {reminders.isLoading ? (
            <ActivityIndicator color={colors.accent} />
          ) : reminders.isError ? (
            <Text style={styles.error}>{errorMessage(reminders.error)}</Text>
          ) : reminders.data?.length ? (
            <Card>
              <PageTop paged={scheduled} />
              {scheduled.shown.map((r, i) => (
                <Row key={r.id} last={i === scheduled.shown.length - 1 && scheduled.pages === 1}>
                  <View style={{ flex: 1 }}>
                    <Text style={text.strong}>{r.title}</Text>
                    <Text style={text.muted}>{formatDue(r.remind_at)}</Text>
                  </View>
                  <View style={{ width: 96 }}>
                    <Button label="Undo" variant="secondary" disabled={cancel.isPending} onPress={() => cancel.mutate(r.id)} />
                  </View>
                </Row>
              ))}
              <Pager paged={scheduled} noun="reminders" />
            </Card>
          ) : (
            <Text style={text.muted}>No reminders scheduled.</Text>
          )}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 20 },
  columnsCompact: { flexDirection: 'column', alignItems: 'stretch' },
  column: { flex: 1, minWidth: 0, gap: 12 },
  card: { padding: 14, gap: 8 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 16, fontWeight: '600', color: colors.fg },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  error: { color: colors.danger, fontSize: 12 },
});
