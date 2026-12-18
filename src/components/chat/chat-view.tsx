import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { ToolStep } from '@/components/chat/tool-card';
import { PageTop, Pager, usePaged } from '@/components/pager';
import { useChat, useConversations, useDeleteConversation, type ChatItem } from '@/core/chat';
import { useAuth } from '@/core/auth-store';
import { greeting } from '@/core/responsive';
import { colors, radius } from '@/core/theme';
import { confirmAction } from '@/core/confirm';

const SUGGESTIONS = ['What’s my day like?', 'What’s due today?', 'Will it rain this week?', 'Any email I should answer?',
  'What’s in the news?', 'When is my next trip?'];

/** Model replies are plain text; tidy the bits of Markdown small models still add. */
function Formatted({ text, style }: { text: string; style: object }) {
  const lines = text.replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#+\s*/gm, '').split('\n');
  return (
    <View style={{ gap: 4 }}>
      {lines.map((line, i) => {
        const bullet = /^\s*([-*•]|\d+\.)\s+/.exec(line);
        if (!line.trim()) return null;
        return bullet ? (
          <View key={i} style={{ flexDirection: 'row', gap: 6, paddingLeft: 2 }}>
            <Text style={style}>{/\d/.test(bullet[1]) ? bullet[1] : '•'}</Text>
            <Text style={[style, { flex: 1 }]}>{line.slice(bullet[0].length)}</Text>
          </View>
        ) : <Text key={i} style={style}>{line}</Text>;
      })}
    </View>
  );
}

/** How many of the latest questions a follow-up answer may still be built on. */
const RECENT_QUESTIONS = 3;

function Message({ item, general, onRetry }: { item: ChatItem; general?: boolean; onRetry?: () => void }) {
  if (item.role === 'tool') return <ToolStep name={item.name} status={item.status} card={item.card} />;
  if (item.role === 'user') {
    return (
      <View style={[styles.bubble, styles.user]}>
        <Text style={styles.userText}>{item.text}</Text>
      </View>
    );
  }
  if (item.streaming && !item.text) {
    return (
      <View style={styles.thinking} accessibilityLabel="The assistant is thinking">
        <ActivityIndicator size="small" color={colors.accent} />
        <Text style={styles.thinkingText}>Thinking…</Text>
      </View>
    );
  }
  return (
    <View style={[styles.bubble, styles.assistant, item.error && styles.errorBubble]} accessibilityLiveRegion="polite">
      <Formatted text={item.text} style={[styles.assistantText, item.error && { color: colors.danger }]} />
      {item.stopped && <Text style={styles.subNote}>Stopped.</Text>}
      {general && !item.error && !item.stopped && (
        <Text style={styles.subNote}>General answer, not from your data or live sources.</Text>
      )}
      {(item.error || item.stopped) && onRetry && (
        <Pressable accessibilityRole="button" accessibilityLabel="Try again" onPress={onRetry} hitSlop={8} style={styles.retry}>
          <Ionicons name="refresh" size={14} color={colors.accentDark} />
          <Text style={styles.retryText}>Try again</Text>
        </Pressable>
      )}
    </View>
  );
}

function History({ current, onOpen, onDeleted }: {
  current: string | null; onOpen: (id: string) => void; onDeleted: (id: string) => void;
}) {
  const list = useConversations();
  const remove = useDeleteConversation();
  const paged = usePaged(list.data?.items);
  if (list.isLoading) return <ActivityIndicator color={colors.accent} style={{ marginTop: 20 }} />;
  if (!paged.total) return <Text style={styles.empty}>No conversations yet.</Text>;
  return (
    <View style={{ gap: 4 }}>
      <PageTop paged={paged} />
      {paged.shown.map((c) => (
        <View key={c.id} style={[styles.historyRow, c.id === current && { backgroundColor: colors.accentSoft }]}>
          <Pressable accessibilityRole="button" onPress={() => onOpen(c.id)} style={{ flex: 1, gap: 2 }}
            accessibilityLabel={`${c.source === 'voice' ? 'Spoken: ' : ''}${c.title || 'Conversation'}`}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {c.source === 'voice' && <Ionicons name="mic-outline" size={14} color={colors.accentDark} />}
              <Text style={[styles.historyTitle, { flex: 1 }]} numberOfLines={1}>{c.title || 'Conversation'}</Text>
            </View>
            <Text style={styles.historyDate}>{c.source === 'voice' ? 'Voice · ' : ''}{new Date(c.updated_at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Delete “${c.title}”`} hitSlop={8}
            onPress={() => confirmAction('Delete this conversation?', c.title || 'Conversation', 'Delete',
              () => remove.mutate(c.id, { onSuccess: () => onDeleted(c.id) }))}
            disabled={remove.isPending} style={styles.historyDelete}>
            <Ionicons name="trash-outline" size={18} color={colors.muted} />
          </Pressable>
        </View>
      ))}
      <Pager paged={paged} noun="conversations" style={{ paddingHorizontal: 0 }} />
    </View>
  );
}

/**
 * The chat: messages (answers stream in, tool results show as cards), suggestions to start
 * with, the conversation history, and the message box. Used by the Assistant screen and the
 * website's chat panel.
 */
export function ChatView({ conversationId = null, onConversation, pending, onPendingSent, onClose, initialDraft }: {
  conversationId?: string | null;
  onConversation?: (id: string | null) => void;
  /** A question to send as soon as the chat is free (asked from the top bar). */
  pending?: string | null;
  onPendingSent?: () => void;
  onClose?: () => void;
  /** Text to start the box with, not sent (e.g. ?q= from a link). */
  initialDraft?: string;
}) {
  const chat = useChat(conversationId, onConversation);
  const [draft, setDraft] = useState(initialDraft ?? '');
  const [showHistory, setShowHistory] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const name = useAuth((s) => s.user?.display_name?.split(' ')[0]);
  const { send, busy, loading } = chat;

  useEffect(() => {
    // Wait for a remembered conversation to load, so the question joins it instead of
    // being replaced by it.
    if (!pending || busy || loading) return;
    onPendingSent?.();
    // Show the chat, not the history, for the question that just arrived.
    queueMicrotask(() => setShowHistory(false));
    void send(pending);
  }, [pending, busy, loading, send, onPendingSent]);

  const submit = (text = draft) => {
    if (!text.trim() || busy) return;
    setDraft('');
    setShowHistory(false);
    void send(text);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <View style={styles.headIcon}><Ionicons name="sparkles" size={16} color={colors.accentDark} /></View>
        <Text style={styles.headTitle}>{showHistory ? 'Conversations' : 'Assistant'}</Text>
        <View style={styles.headActions}>
          <Pressable accessibilityRole="button" accessibilityLabel={showHistory ? 'Back to chat' : 'Conversations'}
            onPress={() => setShowHistory((v) => !v)} style={styles.headBtn}>
            <Ionicons name={showHistory ? 'chatbubble-outline' : 'time-outline'} size={18} color={colors.fg} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="New chat"
            onPress={() => { chat.startOver(); setShowHistory(false); input.current?.focus(); }} style={styles.headBtn}>
            <Ionicons name="create-outline" size={18} color={colors.fg} />
          </Pressable>
          {onClose && (
            <Pressable accessibilityRole="button" accessibilityLabel="Close the assistant" onPress={onClose} style={styles.headBtn}>
              <Ionicons name="close" size={20} color={colors.fg} />
            </Pressable>
          )}
        </View>
      </View>

      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={styles.messages}
        onContentSizeChange={() => { if (!showHistory) scroll.current?.scrollToEnd({ animated: true }); }}
        keyboardShouldPersistTaps="handled">
        {showHistory ? (
          <History current={chat.conversationId} onOpen={(id) => { setShowHistory(false); void chat.open(id); }}
            onDeleted={(id) => { if (id === chat.conversationId) chat.startOver(); }} />
        ) : chat.loading ? (
          <ActivityIndicator color={colors.accent} style={{ marginTop: 20 }} />
        ) : chat.items.length ? (
          chat.items.map((item, i) => {
            // An answer with no tool step behind it came from the model's own knowledge: say so,
            // so it isn't taken for the user's data or today's news. A follow-up ("how many?")
            // can lean on the lookup from a recent question, so tool steps in the last few
            // questions count too.
            let general = false;
            if (item.role === 'assistant' && item.text.length > 60 && !chat.busy) {
              general = true;
              let questions = 0;
              for (let j = i - 1; j >= 0 && questions < RECENT_QUESTIONS; j--) {
                if (chat.items[j].role === 'user') questions++;
                if (chat.items[j].role === 'tool') general = false;
              }
            }
            const lastAnswer = i === chat.items.length - 1;
            return <Message key={item.id} item={item} general={general} onRetry={lastAnswer ? chat.retry : undefined} />;
          })
        ) : (
          <View style={styles.welcome}>
            <Text style={styles.welcomeTitle}>{greeting()}{name ? `, ${name}` : ''}</Text>
            <Text style={styles.welcomeText}>Ask about your day, tasks, calendar, weather, email, news, trips or health.</Text>
            <View style={styles.suggestions}>
              {SUGGESTIONS.map((sg) => (
                <Pressable key={sg} accessibilityRole="button" onPress={() => submit(sg)} style={styles.suggestion}>
                  <Text style={styles.suggestionText}>{sg}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
      </ScrollView>

      <View style={styles.composer}>
        <TextInput ref={input} value={draft} onChangeText={setDraft} placeholder="Ask anything…" placeholderTextColor={colors.muted}
          multiline style={styles.input} accessibilityLabel="Message the assistant" maxLength={4000}
          onKeyPress={(e) => {
            // Website: Enter sends, Shift+Enter starts a new line.
            const ev = e.nativeEvent as { key: string; shiftKey?: boolean };
            if (Platform.OS === 'web' && ev.key === 'Enter' && !ev.shiftKey) {
              (e as unknown as { preventDefault: () => void }).preventDefault();
              submit();
            }
          }} />
        {busy ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Stop" onPress={chat.stop} hitSlop={6} style={[styles.send, { backgroundColor: colors.fg }]}>
            <Ionicons name="stop" size={16} color="#fff" />
          </Pressable>
        ) : (
          <Pressable accessibilityRole="button" accessibilityLabel="Send" onPress={() => submit()} disabled={!draft.trim()} hitSlop={6}
            accessibilityState={{ disabled: !draft.trim() }}
            style={[styles.send, !draft.trim() && { opacity: 0.4 }]}>
            <Ionicons name="arrow-up" size={18} color="#fff" />
          </Pressable>
        )}
      </View>
      <Text style={styles.note}>Answers come from your own data. It can add and finish tasks, log health and change weather places and alerts; anything else stays on its page.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  historyDelete: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  wrap: { flex: 1, minHeight: 0 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.lineSoft },
  headIcon: { width: 30, height: 30, borderRadius: 10, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  headTitle: { fontSize: 15, fontWeight: '600', color: colors.fg },
  headActions: { flexDirection: 'row', gap: 2, marginLeft: 'auto' },
  headBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  messages: { padding: 14, gap: 10, flexGrow: 1 },
  bubble: { maxWidth: '88%', borderRadius: radius.md, paddingHorizontal: 13, paddingVertical: 9 },
  user: { alignSelf: 'flex-end', backgroundColor: colors.accent, borderBottomRightRadius: 6 },
  userText: { color: '#fff', fontSize: 14, lineHeight: 20 },
  assistant: { alignSelf: 'flex-start', backgroundColor: colors.bg, borderBottomLeftRadius: 6 },
  assistantText: { color: colors.fg, fontSize: 14, lineHeight: 20 },
  subNote: { fontSize: 11, color: colors.muted, marginTop: 6 },
  retry: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8, alignSelf: 'flex-start', minHeight: 32 },
  retryText: { fontSize: 12, fontWeight: '600', color: colors.accentDark },
  errorBubble: { backgroundColor: colors.dangerSoft },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  thinkingText: { fontSize: 12, color: colors.muted },
  welcome: { flex: 1, justifyContent: 'center', gap: 8, paddingVertical: 20 },
  welcomeTitle: { fontSize: 20, fontWeight: '600', color: colors.fg, letterSpacing: -0.3 },
  welcomeText: { fontSize: 13, lineHeight: 19, color: colors.body },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  suggestion: { backgroundColor: colors.chip, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 8 },
  suggestionText: { fontSize: 12, color: colors.fg },
  empty: { fontSize: 13, color: colors.muted, textAlign: 'center', marginTop: 20 },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: radius.sm },
  historyTitle: { fontSize: 13, fontWeight: '500', color: colors.fg },
  historyDate: { fontSize: 11, color: colors.muted },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginHorizontal: 12, marginTop: 6, padding: 6, paddingLeft: 14, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  input: { flex: 1, maxHeight: 120, minHeight: 36, paddingVertical: 8, fontSize: 14, color: colors.fg, outlineStyle: 'none' } as object,
  send: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  note: { fontSize: 10, color: colors.muted, textAlign: 'center', paddingHorizontal: 14, paddingTop: 6, paddingBottom: 10 },
});
