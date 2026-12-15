import * as Speech from 'expo-speech';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { useCallback, useEffect, useRef, useState } from 'react';

import { toSpeech } from './speech-text';
import { defaultLabels, type AskContext, type VoiceAgentLabels, type VoiceState } from './types';

export type UseVoiceAgentOptions = {
  /** The only thing an app must provide: answer what the person said. */
  onAsk: (question: string, context: AskContext) => Promise<string>;
  /** BCP 47 tag, e.g. "en-IN". Used for both listening and speaking. */
  language?: string;
  /** Read replies aloud (default true). */
  speak?: boolean;
  /** Listen again after each spoken reply, for a hands-free conversation (default false). */
  handsFree?: boolean;
  labels?: Partial<VoiceAgentLabels>;
};

function available(): boolean {
  try {
    return ExpoSpeechRecognitionModule.isRecognitionAvailable();
  } catch {
    return false;
  }
}

/**
 * One voice turn at a time: idle → listening → thinking → speaking → idle.
 * Use it directly to build your own look; <VoiceAgent /> is the ready-made one.
 * Mount only one per screen: speech recognition is shared by the whole device.
 */
export function useVoiceAgent({ onAsk, language = 'en-US', speak = true, handsFree = false, labels }: UseVoiceAgentOptions) {
  const [state, setState] = useState<VoiceState>('idle');
  const [transcript, setTranscript] = useState('');
  const [reply, setReply] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [supported] = useState(available);

  // Each new turn (and each cancel) moves the number on, so late answers are dropped.
  const turn = useRef(0);
  const heard = useRef('');
  const listening = useRef(false);
  const request = useRef<AbortController | null>(null);
  const restart = useRef<() => void>(() => {});
  const text = { ...defaultLabels, ...labels };

  const halt = useCallback(() => {
    turn.current += 1;
    request.current?.abort();
    request.current = null;
    if (listening.current) {
      listening.current = false;
      ExpoSpeechRecognitionModule.abort();
    }
    void Speech.stop();
  }, []);

  const cancel = useCallback(() => {
    halt();
    setState('idle');
  }, [halt]);

  const start = useCallback(async () => {
    halt();
    const mine = turn.current;
    heard.current = '';
    setTranscript('');
    setReply('');
    setError(null);
    setNotice(null);
    if (!supported) {
      setError(text.unsupported);
      return;
    }
    const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (mine !== turn.current) return;
    if (!permission.granted) {
      setState('idle');
      setError(text.denied);
      return;
    }
    listening.current = true;
    setState('listening');
    ExpoSpeechRecognitionModule.start({ lang: language, interimResults: true, continuous: false });
  }, [halt, supported, language, text.unsupported, text.denied]);

  useEffect(() => {
    restart.current = () => void start();
  }, [start]);

  const ask = useCallback(async (question: string) => {
    const mine = turn.current;
    const controller = new AbortController();
    request.current = controller;
    setState('thinking');
    try {
      const answer = await onAsk(question, {
        language,
        signal: controller.signal,
        onPartial: (soFar) => { if (mine === turn.current) setReply(soFar); },
      });
      if (mine !== turn.current) return;
      setReply(answer);
      const aloud = speak ? toSpeech(answer) : '';
      if (!aloud) {
        setState('idle');
        return;
      }
      setState('speaking');
      const finished = () => {
        if (mine !== turn.current) return;
        setState('idle');
        if (handsFree) restart.current();
      };
      // Say so if the device has no voice for this language. Not awaited: some browsers list
      // their voices late or never.
      void Speech.getAvailableVoicesAsync().then((voices) => {
        const base = (tag: string) => tag.split(/[-_]/)[0].toLowerCase();
        if (mine === turn.current && voices.length && !voices.some((v) => base(v.language) === base(language))) {
          setNotice(text.noVoice);
        }
      }).catch(() => {});
      // Speech engines refuse very long strings.
      Speech.speak(aloud.slice(0, Speech.maxSpeechInputLength), { language, onDone: finished, onError: finished });
    } catch (e) {
      if (mine !== turn.current) return;
      setState('idle');
      setError(e instanceof Error && e.message ? e.message : text.failed);
    }
  }, [onAsk, speak, handsFree, language, text.failed, text.noVoice]);

  useSpeechRecognitionEvent('result', (event) => {
    if (!listening.current) return;
    heard.current = event.results[0]?.transcript ?? '';
    setTranscript(heard.current);
  });

  useSpeechRecognitionEvent('error', (event) => {
    if (!listening.current) return;
    listening.current = false;
    setState('idle');
    if (event.error === 'aborted') return;
    setError(event.error === 'no-speech' || event.error === 'speech-timeout' ? text.noSpeech
      : event.error === 'not-allowed' ? text.denied
        : event.error === 'language-not-supported' ? text.noLanguage
        : event.message || text.failed);
  });

  useSpeechRecognitionEvent('end', () => {
    if (!listening.current) return;
    listening.current = false;
    const question = heard.current.trim();
    if (question) void ask(question);
    else {
      setState('idle');
      setError(text.noSpeech);
    }
  });

  /** Stop listening and send what was heard so far. */
  const finish = useCallback(() => {
    if (listening.current) ExpoSpeechRecognitionModule.stop();
  }, []);

  // Never leave the microphone or the voice running once the component is gone.
  useEffect(() => halt, [halt]);

  return { state, transcript, reply, error, notice, supported, start, finish, cancel };
}
