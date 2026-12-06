import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { PagedList } from '@/components/pager';
import { TextField } from '@/components/fields';
import { Button, Card, LoadError, Row, Screen, SectionTitle, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import { useCreateRule, useDeleteRule, useParseRule, useRules, useUpdateRule, type Rule, type RuleKind } from '@/core/queries';
import { useResponsive } from '@/core/responsive';
import { AGENTS, colors } from '@/core/theme';
import { confirmAction } from '@/core/confirm';
import { useOneAtATime } from '@/core/use-one-at-a-time';

const EXAMPLES = [
  'Every Friday at 17:00 remind me to plan the weekend',
  'Tell me if rain is forecast on Mondays and Wednesdays',
  'Tell me when email from my landlord arrives',
  'At 20:00 tell me if my water is under 1.5 L',
];
const KIND_AGENT: Record<RuleKind, keyof typeof AGENTS> = { reminder: 'task', weather: 'weather', email: 'email', health: 'health' };

function RuleRow({ rule, last }: { rule: Rule; last: boolean }) {
  const update = useUpdateRule();
  const remove = useDeleteRule();
  const agent = AGENTS[KIND_AGENT[rule.kind]];
  const confirmDelete = () =>
    confirmAction('Delete this rule?', rule.summary, 'Delete', () => remove.mutate(rule.id));
  return (
    <Row last={last}>
      <Ionicons name={agent.icon} size={20} color={rule.enabled ? agent.color : colors.muted} />
      <Text style={[text.body, { flex: 1 }, !rule.enabled && { color: colors.muted }]}>{rule.summary}</Text>
      <Switch accessibilityLabel={`Rule on: ${rule.summary}`} value={rule.enabled} trackColor={{ true: colors.accent }}
        onValueChange={(v) => update.mutate({ id: rule.id, enabled: v })} />
      <Pressable accessibilityRole="button" accessibilityLabel={`Delete rule: ${rule.summary}`} onPress={confirmDelete}
        style={styles.iconBtn}>
        <Ionicons name="trash-outline" size={20} color={colors.muted} />
      </Pressable>
    </Row>
  );
}

export default function Rules() {
  const { wide } = useResponsive();
  const rules = useRules();
  const parse = useParseRule();
  const create = useOneAtATime(useCreateRule());
  const [textValue, setTextValue] = useState('');
  const draft = parse.data;

  const understand = () => {
    if (textValue.trim().length < 3) return;
    create.reset();
    parse.mutate(textValue.trim());
  };
  const save = () => {
    if (!draft) return;
    create.mutate(draft, { onSuccess: () => { parse.reset(); setTextValue(''); } });
  };

  return (
    <Screen title="Standing rules" back subtitle="Things Personal AI Agent keeps an eye on for you">
      {/* Wide web windows: write a rule on the left, your rules beside it. */}
      <View style={wide ? styles.columns : styles.stack}>
      <View style={wide ? styles.half : styles.stack}>
      <Card style={{ padding: 14, gap: 10 }}>
        <Text style={text.strong}>New rule</Text>
        <TextField label="Describe the rule" value={textValue} onChangeText={(v) => { setTextValue(v); parse.reset(); }}
          onSubmitEditing={understand} returnKeyType="done" multiline style={{ minHeight: 70, paddingTop: 12, textAlignVertical: 'top' }}
          maxLength={300} />
        {!draft && (
          <View style={{ gap: 6 }}>
            {EXAMPLES.map((e) => (
              <Pressable key={e} accessibilityRole="button" onPress={() => { setTextValue(e); parse.reset(); }} style={styles.example}>
                <Ionicons name="add-circle-outline" size={16} color={colors.accentDark} />
                <Text style={styles.exampleText}>{e}</Text>
              </Pressable>
            ))}
          </View>
        )}
        {draft ? (
          <View style={styles.draft}>
            <Text style={text.muted}>Personal AI Agent understood:</Text>
            <Text style={text.strong}>{draft.summary}</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button label={create.isPending ? 'Saving…' : 'Save rule'} disabled={create.isPending} onPress={save} />
              <Button label="Change" variant="secondary" onPress={() => parse.reset()} />
            </View>
          </View>
        ) : (
          <View style={{ flexDirection: 'row' }}>
            <Button label={parse.isPending ? 'Reading…' : 'Check'} disabled={parse.isPending || textValue.trim().length < 3} onPress={understand} />
          </View>
        )}
        {parse.isError && <Text style={styles.error} accessibilityRole="alert">{errorMessage(parse.error)}</Text>}
        {create.isError && <Text style={styles.error} accessibilityRole="alert">{errorMessage(create.error)}</Text>}
      </Card>
      </View>

      <View style={wide ? styles.half : styles.stack}>
      <SectionTitle>Your rules</SectionTitle>
      {rules.isLoading ? (
        <ActivityIndicator color={colors.accent} />
      ) : rules.isError ? (
        <LoadError what="your rules" error={rules.error} onRetry={() => void rules.refetch()} />
      ) : rules.data?.length ? (
        <PagedList items={rules.data} noun="rules" render={(r, last) => <RuleRow key={r.id} rule={r} last={last} />} />
      ) : (
        <Text style={text.muted}>No rules yet.</Text>
      )}
      <Text style={text.muted}>
        Rules only send you alerts. They never send, buy, change or delete anything. Weather rules check the evening before; email rules need Gmail connected; health rules need the Health agent on.
      </Text>
      </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  columns: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  half: { flex: 1, minWidth: 0, gap: 16 },
  stack: { gap: 16 },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
  example: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36 },
  exampleText: { color: colors.accentDark, fontSize: 12, flex: 1 },
  draft: { gap: 8, padding: 12, borderRadius: 12, backgroundColor: colors.accentSoft },
  error: { color: colors.danger, fontSize: 12 },
});
