import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { VoiceAgent, type AskContext } from 'voice-agent';

import { ChatError, streamChat } from '@/core/chat';
import { useAuth } from '@/core/auth-store';
import { TASK_KEYS } from '@/core/queries';
import { colors } from '@/core/theme';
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

function Voice({ style }: { style?: StyleProp<ViewStyle> }) {
  const qc = useQueryClient();
  // Spoken questions share one saved conversation, so follow-ups work and it shows in History.
  const conversation = useRef<string | null>(null);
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

  const onAsk = useCallback(async (question: string, { signal, onPartial, language: spoken }: AskContext) => {
    let answer = '';
    let failure = '';
    let acted = false;
    try {
      await streamChat(question, conversation.current, (e) => {
        if (e.type === 'start') conversation.current = e.conversation_id;
        else if (e.type === 'text') onPartial((answer += e.delta));
        else if (e.type === 'tool' && e.status === 'done') acted = true;
        else if (e.type === 'error') failure = e.message;
      }, signal, spoken);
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

  return <VoiceAgent onAsk={onAsk} theme={THEME} labels={LABELS} style={style}
    language={language} languages={LANGUAGES} onLanguageChange={choose} />;
}

/** The app's side of the reusable voice agent: it answers with this app's assistant. */
export function VoiceAssistant({ style }: { style?: StyleProp<ViewStyle> }) {
  // Keyed by user: another person signing in never continues the last one's conversation.
  const userId = useAuth((s) => s.user?.id);
  return <Voice key={userId ?? 'none'} style={style} />;
}
