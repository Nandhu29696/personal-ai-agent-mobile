import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { VoiceAgent, type AskContext } from 'voice-agent';

import { ChatError, streamChat } from '@/core/chat';
import { useAuth } from '@/core/auth-store';
import { TASK_KEYS } from '@/core/queries';
import { colors } from '@/core/theme';

const THEME = { accent: colors.accent, surface: colors.surface, text: colors.fg, muted: colors.muted, line: colors.line, danger: colors.danger };
const LABELS = { open: 'Talk to your assistant', title: 'Talk to your assistant' };

function Voice({ style }: { style?: StyleProp<ViewStyle> }) {
  const qc = useQueryClient();
  // Spoken questions share one saved conversation, so follow-ups work and it shows in History.
  const conversation = useRef<string | null>(null);

  const onAsk = useCallback(async (question: string, { signal, onPartial }: AskContext) => {
    let answer = '';
    let failure = '';
    let acted = false;
    try {
      await streamChat(question, conversation.current, (e) => {
        if (e.type === 'start') conversation.current = e.conversation_id;
        else if (e.type === 'text') onPartial((answer += e.delta));
        else if (e.type === 'tool' && e.status === 'done') acted = true;
        else if (e.type === 'error') failure = e.message;
      }, signal);
    } catch (e) {
      throw e instanceof ChatError ? e : new Error('Can’t reach the Personal AI Agent server.');
    } finally {
      void qc.invalidateQueries({ queryKey: ['conversations'] });
      // A spoken "add a task" must show on the page behind, too.
      if (acted) for (const k of [...TASK_KEYS, 'health']) void qc.invalidateQueries({ queryKey: [k] });
    }
    if (failure) throw new Error(failure);
    if (!answer) throw new Error('No answer came back. Try again.');
    return answer;
  }, [qc]);

  return <VoiceAgent onAsk={onAsk} theme={THEME} labels={LABELS} style={style} />;
}

/** The app's side of the reusable voice agent: it answers with this app's assistant. */
export function VoiceAssistant({ style }: { style?: StyleProp<ViewStyle> }) {
  // Keyed by user: another person signing in never continues the last one's conversation.
  const userId = useAuth((s) => s.user?.id);
  return <Voice key={userId ?? 'none'} style={style} />;
}
