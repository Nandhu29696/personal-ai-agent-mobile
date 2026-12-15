# voice-agent

A voice agent for Expo apps (Android, iOS and web). It listens, sends the words to **your**
backend or model, and reads the reply aloud. It has no knowledge of any one app.

## Add it to another app

1. Copy this folder to `packages/voice-agent` in the app.
2. Install it and its native libraries:

   ```bash
   npx expo install expo-speech expo-speech-recognition @expo/vector-icons
   npm install ./packages/voice-agent
   ```

3. In `app.json`, add the permissions plugin:

   ```json
   ["expo-speech-recognition", {
     "microphonePermission": "Allow this app to use the microphone so you can talk to the assistant.",
     "speechRecognitionPermission": "Allow this app to turn your speech into text.",
     "androidSpeechServicePackages": ["com.google.android.googlequicksearchbox"]
   }]
   ```

4. Build a new app (`npx expo run:android`). Expo Go does not include speech recognition.
5. Use it:

   ```tsx
   import { VoiceAgent } from 'voice-agent';

   <VoiceAgent onAsk={async (question, { signal }) => {
     const res = await fetch('https://example.com/ask', { method: 'POST', body: question, signal });
     return res.text();
   }} />
   ```

## Props

| Prop | Meaning |
|---|---|
| `onAsk(question, { signal, onPartial })` | Required. Returns the reply. Throw an `Error` to show its message. |
| `language` | BCP 47 tag, default `en-US`. Also sent to `onAsk`, so your model can reply in it. |
| `languages`, `onLanguageChange` | A list of `{ code, label }` shows a picker; store the chosen code and pass it back as `language`. |
| `speak` | Read replies aloud, default `true`. |
| `handsFree` | Listen again after each spoken reply, default `false`. |
| `theme` | Colours: `accent`, `surface`, `text`, `muted`, `line`, `danger`. |
| `labels` | Every word on screen, for translation. |
| `style` | Position of the floating button. |

For your own design, use the `useVoiceAgent(options)` hook. It returns `state`
(`idle`, `listening`, `thinking`, `speaking`), `transcript`, `reply`, `error`, `supported`,
`start()`, `finish()` and `cancel()`.

## Good to know

- Speech is turned into text by the phone's or browser's own speech service (for example
  Google's on Android, Apple's on iOS). That service may send audio to its servers, so say so
  in your privacy policy.
- In browsers it needs `https://` or `localhost`. Some browsers, such as Firefox, have no
  speech recognition; the card then says voice is not available.
- Which languages work depends on the device. It may need the language downloaded in the
  system's speech settings; the card says when it cannot listen or speak in one.
- Mount one voice agent per screen.

## Maintain

`use-voice-agent.ts` holds the logic, `voice-agent.tsx` the look, `types.ts` the words and
colours. Keep app-specific code out of this folder: it goes in the app's `onAsk`.
