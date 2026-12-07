import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useResponsive } from '@/core/responsive';
import { useToasts, type ToastTone } from '@/core/toast';
import { colors, radius, shadow, type IconName } from '@/core/theme';

const TONE: Record<ToastTone, { icon: IconName; color: string; bg: string }> = {
  success: { icon: 'checkmark-circle', color: colors.accent, bg: colors.accentSoft },
  error: { icon: 'alert-circle', color: colors.danger, bg: colors.dangerSoft },
  info: { icon: 'information-circle', color: '#2a5a80', bg: '#dde9f3' },
  warning: { icon: 'warning', color: colors.warn, bg: colors.warnSoft },
};

/** Action messages: bottom-right on a wide website, full width above the assistant button on
 * a narrow one, and at the top under the status bar in the phone app. Screen readers hear
 * them too. */
export function Toaster() {
  const toasts = useToasts((s) => s.toasts);
  const dismiss = useToasts((s) => s.dismiss);
  const insets = useSafeAreaInsets();
  const { width } = useResponsive();
  if (!toasts.length) return null;
  const place = Platform.OS !== 'web' ? [styles.phone, { top: insets.top + 8 }]
    : width < 600 ? styles.webNarrow : styles.webWide;
  return (
    <View style={[styles.stack, place]} pointerEvents="box-none" accessibilityLiveRegion="polite">
      {toasts.map((t) => {
        const tone = TONE[t.tone];
        return (
          <View key={t.id} style={styles.toast} accessibilityRole={t.tone === 'error' ? 'alert' : 'text'}>
            <View style={[styles.icon, { backgroundColor: tone.bg }]}>
              <Ionicons name={tone.icon} size={18} color={tone.color} />
            </View>
            <Pressable accessibilityRole={t.href ? 'link' : undefined} disabled={!t.href} style={{ flexShrink: 1 }}
              onPress={() => { if (t.href) { dismiss(t.id); router.push(t.href as Href); } }}>
              {t.title && <Text style={styles.title}>{t.title}</Text>}
              <Text style={styles.text}>{t.message}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Dismiss" onPress={() => dismiss(t.id)} hitSlop={8}
              style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.close, hovered && { backgroundColor: colors.chip }]}>
              <Ionicons name="close" size={16} color={colors.muted} />
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 10, zIndex: 1000 },
  webWide: { position: 'fixed' as 'absolute', right: 24, bottom: 24, maxWidth: 400, width: '100%', alignItems: 'flex-end' },
  // Above the floating assistant button (56px, 20px from the edge), inside the screen edges.
  webNarrow: { position: 'fixed' as 'absolute', left: 12, right: 12, bottom: 88, alignItems: 'stretch' },
  phone: { position: 'absolute', left: 12, right: 12, alignItems: 'stretch', elevation: 12 },
  toast: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingLeft: 12, paddingRight: 10,
    borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, ...shadow.panel,
    shadowOpacity: 0.16, maxWidth: '100%',
  },
  icon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 13, fontWeight: '700', color: colors.fg, lineHeight: 19 },
  text: { flexShrink: 1, fontSize: 13, fontWeight: '500', color: colors.fg, lineHeight: 19 },
  close: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
