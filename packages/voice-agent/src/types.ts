export type VoiceState = 'idle' | 'listening' | 'thinking' | 'speaking';

export type AskContext = {
  /** Aborted when the person stops or closes the voice agent: pass it to your request. */
  signal: AbortSignal;
  /** Optional: call with the reply so far to show it while it is still arriving. */
  onPartial: (textSoFar: string) => void;
};

export type VoiceAgentTheme = {
  accent: string;
  surface: string;
  text: string;
  muted: string;
  line: string;
  danger: string;
};

export const defaultTheme: VoiceAgentTheme = {
  accent: '#2f6fed',
  surface: '#ffffff',
  text: '#15171c',
  muted: '#5d6472',
  line: '#e4e7ef',
  danger: '#b4412b',
};

export const defaultLabels = {
  open: 'Talk to the assistant',
  close: 'Close voice',
  title: 'Voice',
  listening: 'Listening…',
  thinking: 'Thinking…',
  speaking: 'Speaking…',
  idle: 'Tap the microphone and speak.',
  talk: 'Start talking',
  stop: 'Stop',
  unsupported: 'Voice is not available on this device or browser.',
  denied: 'Allow microphone and speech recognition access to use voice.',
  noSpeech: 'I did not hear anything. Try again.',
  failed: 'That did not work. Try again.',
};

export type VoiceAgentLabels = typeof defaultLabels;
