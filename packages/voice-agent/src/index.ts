/**
 * voice-agent: listen, ask, speak. Nothing in here knows about any particular app: give it
 * `onAsk` (text in, reply out) and it does the rest. See ../README.md.
 */
export { toSpeech } from './speech-text';
export { defaultLabels, defaultTheme, type AskContext, type VoiceAgentLabels, type VoiceAgentTheme, type VoiceLanguage, type VoiceState } from './types';
export { useVoiceAgent, type UseVoiceAgentOptions } from './use-voice-agent';
export { VoiceAgent, type VoiceAgentProps } from './voice-agent';
