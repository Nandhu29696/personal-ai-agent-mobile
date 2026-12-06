import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { colors, radius } from '@/core/theme';

/** Our emails sometimes land in spam or junk, especially the first one. Say where to look. */
export function SpamHint({ subject }: { subject: string }) {
  return (
    <View style={styles.box} accessibilityRole="text">
      <Ionicons name="file-tray-full-outline" size={18} color={colors.warn} style={{ marginTop: 1 }} />
      <Text style={styles.text}>
        <Text style={styles.strong}>Not in your inbox?</Text> Check your spam or junk folder for “{subject}”. It can
        take a minute to arrive. If you find it there, mark it as not spam so the next one comes straight through.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 12,
    borderRadius: radius.md, backgroundColor: colors.warnSoft, borderWidth: 1, borderColor: 'rgba(138,93,0,0.16)',
  },
  text: { flex: 1, fontSize: 12.5, lineHeight: 18, color: colors.body },
  strong: { fontWeight: '700', color: colors.fg },
});
