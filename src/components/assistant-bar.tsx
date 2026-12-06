import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useChatPanel } from '@/core/chat';
import { colors, radius, shadow } from '@/core/theme';

const SUGGESTIONS = ['What’s my day like?', 'Will it rain today?', 'Any email to answer?', 'When is my next trip?'];

/** Ask the assistant: the website's chat panel, or the Assistant screen on phones. */
export function askAssistant(question?: string) {
  if (Platform.OS === 'web') {
    useChatPanel.getState().ask(question);
    return;
  }
  // In memory, not in the URL: a question in a link is only ever filled in, never sent, so a
  // link someone else made can't speak (or act) for the user.
  useChatPanel.setState({ pending: question?.trim() || null });
  router.push('/assistant');
}

/**
 * "How can I help?": the way in to the assistant. On the website, typing a question and
 * pressing Enter opens the chat panel with it (Ctrl+K / ⌘K focuses the field); on phones the
 * bar opens the Assistant screen.
 */
export function AssistantBar({ compact }: { compact?: boolean }) {
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const web = Platform.OS === 'web';
  const mac = web && /Mac/i.test(globalThis.navigator?.platform ?? '');

  useEffect(() => {
    if (!web) return;
    const doc = (globalThis as { document?: Document }).document;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        input.current?.focus();
      }
    };
    doc?.addEventListener('keydown', onKey);
    return () => doc?.removeEventListener('keydown', onKey);
  }, [web]);

  const submit = (q = text) => {
    askAssistant(q.trim() || undefined);
    setText('');
    input.current?.blur();
  };

  if (!web) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel="Ask Personal AI Agent" onPress={() => askAssistant()}
        style={[styles.wrap, compact && { width: '100%' }, styles.bar]}>
        <View style={styles.mic}><Ionicons name="sparkles-outline" size={18} color={colors.accentDark} /></View>
        <Text style={[styles.input, { color: colors.body }]}>How can I help?</Text>
      </Pressable>
    );
  }

  return (
    <View style={[styles.wrap, compact && { width: '100%' }]}>
      <View style={[styles.bar, focused && styles.barFocused]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Ask the assistant" onPress={() => submit()} hitSlop={4} style={styles.mic}>
          <Ionicons name="sparkles-outline" size={18} color={colors.accentDark} />
        </Pressable>
        <TextInput ref={input} value={text} onChangeText={setText} onFocus={() => setFocused(true)}
          // A suggestion is pressed before blur fires: wait a moment so the tap lands.
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          onSubmitEditing={() => submit()} returnKeyType="send" placeholder="How can I help?"
          placeholderTextColor={colors.body} style={styles.input} accessibilityLabel="Ask Personal AI Agent" />
        {!compact && !text && <View style={styles.kbd}><Text style={styles.kbdText}>{mac ? '⌘ K' : 'Ctrl K'}</Text></View>}
        {!!text && (
          <Pressable accessibilityRole="button" accessibilityLabel="Clear" onPress={() => setText('')} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color={colors.muted} />
          </Pressable>
        )}
      </View>

      {focused && !text && (
        <View style={[styles.dropdown, compact && styles.dropdownCompact]}>
          <Text style={styles.hint}>Try asking</Text>
          <View style={styles.suggestions}>
            {SUGGESTIONS.map((sg) => (
              <Pressable key={sg} accessibilityRole="button" onPress={() => submit(sg)} style={styles.suggestion}>
                <Text style={styles.suggestionText}>{sg}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'relative', zIndex: 20, flex: 1, maxWidth: 520 },
  // A clear pill-shaped field: white, with a visible border that turns the accent colour on focus.
  bar: {
    flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingLeft: 5, paddingRight: 14,
    borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.88)', borderWidth: 1, borderColor: '#d9deea', ...shadow.card,
  },
  barFocused: { borderColor: colors.accent, backgroundColor: colors.surface },
  mic: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, fontSize: 15, color: colors.fg, paddingVertical: 10, minWidth: 80, outlineStyle: 'none' } as object,
  kbd: { borderWidth: 1, borderColor: '#c9cfdc', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  kbdText: { fontSize: 11, color: colors.muted, fontWeight: '500' },
  dropdown: {
    position: 'absolute', top: 58, left: 0, width: 460, maxWidth: '100%', backgroundColor: colors.surface,
    borderRadius: radius.lg, padding: 10, gap: 4, borderWidth: 1, borderColor: colors.line, ...shadow.panel,
  },
  dropdownCompact: { width: '100%' },
  hint: { fontSize: 11, color: colors.muted, paddingHorizontal: 6 },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 6, paddingBottom: 6 },
  suggestion: { backgroundColor: colors.chip, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 8 },
  suggestionText: { fontSize: 12, color: colors.fg },
});
