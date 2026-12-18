import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { VoiceAgent, type AskContext } from 'voice-agent';

import { ACTION_TOOLS, CHANGED_KEYS, ChatError, streamChat, useConversations, useConversationText } from '@/core/chat';
import { useAuth } from '@/core/auth-store';
import { colors, radius } from '@/core/theme';
import { getToken, setToken } from '@/core/token-storage';

const THEME = { accent: colors.accent, surface: colors.surface, text: colors.fg, muted: colors.muted, line: colors.line, danger: colors.danger };
const LABELS = { open: 'Talk to your assistant', title: 'Talk to your assistant' };
// Add a language here: its BCP 47 tag and its own name.
const LANGUAGES = [
  { code: 'en-IN', label: 'English' },
  { code: 'ta-IN', label: 'தமிழ்' },
  { code: 'hi-IN', label: 'हिन्दी' },
  { code: 'te-IN', label: 'తెలుగు' },
  { code: 'kn-IN', label: 'ಕನ್ನಡ' },
  { code: 'ml-IN', label: 'മലയാളം' },
];
// Kept on the device, like other small settings.
const LANGUAGE_KEY = 'voice_language';

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** One spoken conversation: what was said and answered, and a way to carry on with it. */
function VoiceTranscript({ id, current, onBack, onContinue }: {
  id: string; current: boolean; onBack: () => void; onContinue: () => void;
}) {
  const text = useConversationText(id);
  return (
    <View style={{ gap: 8 }}>
      <ScrollView style={{ maxHeight: 230 }} contentContainerStyle={{ gap: 8 }}>
        {text.isLoading ? <ActivityIndicator color={colors.accent} />
          : text.isError ? <Text style={styles.muted}>Couldn’t load this conversation.</Text>
            : (text.data ?? []).map((m) => (m.role === 'user'
              ? <Text key={m.id} style={styles.said}>“{m.content}”</Text>
              : <Text key={m.id} style={styles.answer}>{m.content}</Text>))}
      </ScrollView>
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" onPress={onBack} style={styles.secondary}>
          <Text style={styles.secondaryText}>All conversations</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={onContinue} style={styles.primary}>
          <Text style={styles.primaryText}>{current ? 'Back to talking' : 'Continue this one'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Earlier spoken conversations, newest first. The text of each turn is kept, never the audio. */
function VoiceHistory({ current, onContinue, onBack }: {
  current: string | null; onContinue: (id: string) => void; onBack: () => void;
}) {
  const list = useConversations(20, 'voice');
  const [open, setOpen] = useState<string | null>(null);
  if (open) {
    return <VoiceTranscript id={open} current={open === current} onBack={() => setOpen(null)}
      onContinue={() => { onContinue(open); onBack(); }} />;
  }
  if (list.isLoading) return <ActivityIndicator color={colors.accent} />;
  if (list.isError) return <Text style={styles.muted}>Couldn’t load your conversations.</Text>;
  const items = list.data?.items ?? [];
  if (!items.length) return <Text style={styles.muted}>Nothing yet. What you ask by voice is kept here as text.</Text>;
  return (
    <ScrollView style={{ maxHeight: 290 }} contentContainerStyle={{ gap: 2 }}>
      {items.map((c) => (
        <Pressable key={c.id} accessibilityRole="button" onPress={() => setOpen(c.id)}
          style={[styles.row, c.id === current && { backgroundColor: colors.accentSoft }]}>
          <Text style={styles.rowTitle} numberOfLines={1}>{c.title || 'Conversation'}</Text>
          <Text style={styles.rowDate}>{when(c.updated_at)}{c.id === current ? ' · now' : ''}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function Voice({ style }: { style?: StyleProp<ViewStyle> }) {
  const qc = useQueryClient();
  // Spoken questions share one saved conversation, so follow-ups work and it shows in History.
  const conversation = useRef<string | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [language, setLanguage] = useState(LANGUAGES[0].code);

  useEffect(() => {
    void getToken(LANGUAGE_KEY).then((saved) => {
      if (saved && LANGUAGES.some((l) => l.code === saved)) setLanguage(saved);
    }).catch(() => {});
  }, []);
  const choose = useCallback((code: string) => {
    setLanguage(code);
    void setToken(LANGUAGE_KEY, code).catch(() => {});
  }, []);
  const follow = useCallback((id: string | null) => {
    conversation.current = id;
    setCurrent(id);
  }, []);

  const onAsk = useCallback(async (question: string, { signal, onPartial, language: spoken }: AskContext) => {
    let answer = '';
    let failure = '';
    let acted = false;
    try {
      await streamChat(question, conversation.current, (e) => {
        if (e.type === 'start') follow(e.conversation_id);
        else if (e.type === 'text') onPartial((answer += e.delta));
        else if (e.type === 'tool' && e.status === 'done' && ACTION_TOOLS.has(e.name)) acted = true;
        else if (e.type === 'error') failure = e.message;
      }, signal, spoken, 'voice');
    } catch (e) {
      throw e instanceof ChatError ? e : new Error('Can’t reach the Personal AI Agent server.');
    } finally {
      void qc.invalidateQueries({ queryKey: ['conversations'] });
      // A spoken "add a task" or "save Chennai" must show on the page behind, too.
      if (acted) for (const k of CHANGED_KEYS) void qc.invalidateQueries({ queryKey: [k] });
    }
    if (failure) throw new Error(failure);
    if (!answer) throw new Error('No answer came back. Try again.');
    return answer;
  }, [qc, follow]);

  const renderHistory = useCallback((back: () => void) => (
    <VoiceHistory current={current} onContinue={follow} onBack={back} />
  ), [current, follow]);

  return <VoiceAgent onAsk={onAsk} theme={THEME} labels={LABELS} style={style}
    language={language} languages={LANGUAGES} onLanguageChange={choose} renderHistory={renderHistory} />;
}

/** The app's side of the reusable voice agent: it answers with this app's assistant. */
export function VoiceAssistant({ style }: { style?: StyleProp<ViewStyle> }) {
  // Keyed by user: another person signing in never continues the last one's conversation.
  const userId = useAuth((s) => s.user?.id);
  return <Voice key={userId ?? 'none'} style={style} />;
}

const styles = StyleSheet.create({
  muted: { fontSize: 13, color: colors.muted },
  said: { fontSize: 13, fontStyle: 'italic', color: colors.muted },
  answer: { fontSize: 14, lineHeight: 20, color: colors.fg },
  row: { paddingVertical: 8, paddingHorizontal: 8, borderRadius: radius.sm, gap: 2, minHeight: 44, justifyContent: 'center' },
  rowTitle: { fontSize: 13, fontWeight: '500', color: colors.fg },
  rowDate: { fontSize: 11, color: colors.muted },
  actions: { flexDirection: 'row', gap: 8, justifyContent: 'flex-end' },
  primary: { minHeight: 36, paddingHorizontal: 12, borderRadius: 18, backgroundColor: colors.accent, justifyContent: 'center' },
  primaryText: { fontSize: 13, fontWeight: '600', color: '#fff' },
  secondary: { minHeight: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: colors.line, justifyContent: 'center' },
  secondaryText: { fontSize: 13, color: colors.fg },
});
