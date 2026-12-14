import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { defaultLabels, defaultTheme, type VoiceAgentTheme } from './types';
import { useVoiceAgent, type UseVoiceAgentOptions } from './use-voice-agent';

export type VoiceAgentProps = UseVoiceAgentOptions & {
  theme?: Partial<VoiceAgentTheme>;
  /** Where the floating button goes, e.g. { right: 20, bottom: 90 }. */
  style?: StyleProp<ViewStyle>;
};

/** A floating microphone button that opens a small card: what you said, and the answer. */
export function VoiceAgent({ theme, style, ...options }: VoiceAgentProps) {
  const [open, setOpen] = useState(false);
  const voice = useVoiceAgent(options);
  const colors = { ...defaultTheme, ...theme };
  const labels = { ...defaultLabels, ...options.labels };
  const busy = voice.state !== 'idle';

  const close = () => {
    voice.cancel();
    setOpen(false);
  };
  const openAndListen = () => {
    setOpen(true);
    void voice.start();
  };
  const main = () => {
    if (voice.state === 'listening') voice.finish();
    else if (busy) voice.cancel();
    else void voice.start();
  };
  const status = voice.state === 'listening' ? labels.listening
    : voice.state === 'thinking' ? labels.thinking
      : voice.state === 'speaking' ? labels.speaking
        : voice.reply || voice.error ? '' : labels.idle;

  return (
    <View pointerEvents="box-none" style={[styles.wrap, style]}>
      {open && (
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
          <View style={styles.head}>
            <Text style={[styles.title, { color: colors.text }]}>{labels.title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={labels.close} onPress={close} style={styles.close}>
              <Ionicons name="close" size={20} color={colors.text} />
            </Pressable>
          </View>
          <ScrollView style={styles.body} contentContainerStyle={{ gap: 8 }}>
            {!!voice.transcript && <Text style={[styles.said, { color: colors.muted }]}>“{voice.transcript}”</Text>}
            {!!voice.reply && <Text style={[styles.reply, { color: colors.text }]}>{voice.reply}</Text>}
            {!!voice.error && <Text accessibilityRole="alert" style={[styles.reply, { color: colors.danger }]}>{voice.error}</Text>}
          </ScrollView>
          <View style={styles.foot}>
            <Text accessibilityLiveRegion="polite" style={[styles.status, { color: colors.muted }]}>{status}</Text>
            {voice.state === 'thinking' && <ActivityIndicator size="small" color={colors.accent} />}
            <Pressable accessibilityRole="button" accessibilityLabel={busy ? labels.stop : labels.talk} onPress={main}
              style={[styles.action, { backgroundColor: busy ? colors.text : colors.accent }]}>
              <Ionicons name={busy ? 'stop' : 'mic'} size={20} color="#fff" />
            </Pressable>
          </View>
        </View>
      )}
      {!open && (
        <Pressable accessibilityRole="button" accessibilityLabel={labels.open} onPress={openAndListen}
          style={[styles.fab, { backgroundColor: colors.surface, borderColor: colors.accent }]}>
          <Ionicons name="mic" size={22} color={colors.accent} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', right: 20, bottom: 20, zIndex: 1000, alignItems: 'flex-end' },
  fab: { width: 46, height: 46, borderRadius: 23, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginRight: 6, elevation: 6,
    shadowColor: '#0b1b36', shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  card: { width: 300, borderRadius: 18, borderWidth: 1, padding: 14, gap: 8, elevation: 10,
    shadowColor: '#0b1b36', shadowOpacity: 0.2, shadowRadius: 20, shadowOffset: { width: 0, height: 8 } },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 15, fontWeight: '700' },
  close: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  body: { maxHeight: 220 },
  said: { fontSize: 13, fontStyle: 'italic' },
  reply: { fontSize: 14, lineHeight: 20 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  status: { flex: 1, fontSize: 12 },
  action: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
