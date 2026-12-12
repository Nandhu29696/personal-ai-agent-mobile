import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { AddDocument, CATEGORIES, DocumentRow, isCategory, label } from '@/components/documents-panel';
import { Card, Chip, LoadError, Screen, SectionTitle, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import { useDocumentSettings, useDocuments, useSaveDocumentSettings, type DocCategory } from '@/core/queries';
import { useResponsive } from '@/core/responsive';
import { colors, radius } from '@/core/theme';

/** Which kinds of document the assistant may read when answering in the chat: one row each. */
function AssistantAccess() {
  const settings = useDocumentSettings();
  const save = useSaveDocumentSettings();
  const on = settings.data;
  return (
    <>
      <SectionTitle>Assistant access</SectionTitle>
      <Card style={{ paddingHorizontal: 14 }}>
        <Text style={[text.muted, { paddingTop: 12 }]}>
          The assistant reads these kinds of document to answer your questions. Only the passages it needs go to the AI model. Medical and personal papers stay off until you turn them on.
        </Text>
        {settings.isLoading || !on ? <ActivityIndicator color={colors.accent} style={{ margin: 16 }} /> : CATEGORIES.map((c, i) => (
          <View key={c.key} style={[styles.row, i < CATEGORIES.length - 1 && styles.divider]}>
            <Ionicons name={c.icon} size={20} color={colors.body} />
            <View style={{ flex: 1 }}>
              <Text style={text.strong}>{c.label}</Text>
              <Text style={text.muted}>{c.hint}</Text>
            </View>
            <Switch accessibilityLabel={`Let the assistant read my ${c.key} documents`} value={on[c.key]} disabled={save.isPending}
              trackColor={{ true: colors.accent }} onValueChange={(v) => save.mutate({ ...on, [c.key]: v })} />
          </View>
        ))}
      </Card>
      {save.isError && <Text style={styles.error}>{errorMessage(save.error)}</Text>}
    </>
  );
}

export default function Documents() {
  const params = useLocalSearchParams<{ category?: string; add?: string }>();
  const { wide } = useResponsive();
  const docs = useDocuments();
  const [filter, setFilter] = useState<DocCategory | null>(isCategory(params.category) ? params.category : null);
  const [adding, setAdding] = useState(params.add === '1');
  const shown = (docs.data ?? []).filter((d) => !filter || d.category === filter);

  return (
    <Screen back title="Documents" subtitle="Ask the assistant about what you keep here" width={wide ? 'content' : 'form'}
      right={<Chip label="Add" icon="add" tone="accent" onPress={() => setAdding(true)} />}>
      <View style={wide ? styles.cols : { gap: 16 }}>
      <View style={[{ gap: 14 }, wide && { flex: 1, minWidth: 0 }]}>
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Show">
        {[{ key: null, label: 'All' }, ...CATEGORIES].map((c) => (
          <Pressable key={c.label} accessibilityRole="radio" aria-checked={filter === c.key} onPress={() => setFilter(c.key as DocCategory | null)}
            style={[styles.chip, filter === c.key && styles.chipOn]}>
            <Text style={[styles.chipText, filter === c.key && { color: '#fff' }]}>{c.label}</Text>
          </Pressable>
        ))}
      </View>

      {docs.isLoading ? <ActivityIndicator color={colors.accent} />
        : docs.isError ? <LoadError what="your documents" error={docs.error} onRetry={() => void docs.refetch()} />
        : !shown.length ? (
          <Card style={{ padding: 18 }}>
            <Text style={text.muted}>
              {filter ? `No ${label(filter).toLowerCase()} documents yet.` : 'No documents yet.'} Add medical reports, flight and hotel bookings, tickets, IDs and other papers, then ask the assistant in the chat.
            </Text>
          </Card>
        ) : (
          <Card style={{ paddingHorizontal: 14 }}>
            {shown.map((d, i) => <DocumentRow key={d.id} doc={d} showKind={!filter} last={i === shown.length - 1} />)}
          </Card>
        )}

      </View>
      <View style={[{ gap: 14 }, wide && { width: 340 }]}><AssistantAccess /></View>
      </View>
      {adding && <AddDocument initial={filter ?? (isCategory(params.category) ? params.category : 'health')} locked={!!filter} onClose={() => setAdding(false)} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'center' },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.fg },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.lineSoft },
  cols: { flexDirection: 'row', alignItems: 'flex-start', gap: 22 },
  error: { color: colors.danger, fontSize: 12 },
});
