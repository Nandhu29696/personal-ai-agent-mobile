import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors, radius, shadow } from '@/core/theme';

/**
 * A popup form: dimmed page behind, a card with a title and a close button, and a body that
 * scrolls when the form is taller than the screen. Escape, the back button, the close button
 * and a tap on the dimmed area all close it.
 */
export function FormModal({ visible, title, onClose, children }: {
  visible: boolean; title: string; onClose: () => void; children: ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable accessibilityLabel="Close" style={styles.scrim} onPress={onClose}>
          <Pressable accessible={false} style={styles.card} onPress={() => {}}>
            <View style={styles.head}>
              <Text accessibilityRole="header" style={styles.title}>{title}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={`Close ${title}`} onPress={onClose} hitSlop={8} style={styles.close}>
                <Ionicons name="close" size={22} color={colors.fg} />
              </Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
              {children}
            </ScrollView>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(20,24,34,0.45)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  card: {
    width: '100%', maxWidth: 560, maxHeight: '92%', borderRadius: radius.lg, backgroundColor: colors.surface,
    overflow: 'hidden', ...shadow,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 },
  title: { flex: 1, fontSize: 18, fontWeight: '700', color: colors.fg },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  body: { padding: 20, paddingTop: 8, gap: 14 },
});
