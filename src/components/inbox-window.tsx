import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useEmailSyncDays, type EmailOverview } from '@/core/queries';
import { AGENTS, colors } from '@/core/theme';

const CHOICES = [3, 7, 14, 30];

/** "Show mail from the last N days": read from Gmail or Outlook when you open the page. */
export function InboxWindow({ overview, compact }: { overview: EmailOverview | undefined; compact?: boolean }) {
  const save = useEmailSyncDays();
  const days = overview?.sync_days ?? 14;
  return (
    <View style={[styles.box, compact && { paddingHorizontal: 0 }]}>
      <Text style={styles.label} nativeID="inbox-window">Show mail from the last</Text>
      <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabelledBy="inbox-window" accessibilityLabel="Days of mail to show">
        {CHOICES.map((d) => {
          const on = d === days;
          return (
            <Pressable key={d} accessibilityRole="radio" aria-checked={on}
              accessibilityLabel={`${d} days`} disabled={save.isPending} onPress={() => { if (!on) save.mutate(d); }}
              style={[styles.choice, on && styles.choiceOn]}>
              <Text style={[styles.choiceText, on && { color: '#fff' }]}>{d}d</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.note}>Mail is read from your mailbox when you look and isn’t stored by Personal AI Agent.</Text>
    </View>
  );
}

const PURPLE = AGENTS.email.color;

const styles = StyleSheet.create({
  box: { gap: 8, paddingHorizontal: 14, paddingVertical: 10 },
  label: { fontSize: 12, fontWeight: '600', color: colors.body },
  row: { flexDirection: 'row', gap: 6 },
  choice: { flex: 1, minWidth: 44, height: 34, borderRadius: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  choiceOn: { backgroundColor: PURPLE, borderColor: PURPLE },
  choiceText: { fontSize: 13, fontWeight: '600', color: colors.body },
  note: { fontSize: 11, lineHeight: 16, color: colors.muted },
});
