import { expect, test, type Page } from '@playwright/test';

import { fakeApi, sse } from './fake-api';

// The voice agent: what is heard goes to the assistant, and the answer is shown and spoken.
// The browser's microphone and speaker are faked.

async function fakeSpeech(page: Page, heard: string[]) {
  await page.addInitScript((phrases) => {
    const spoken: string[] = [];
    let turn = 0;
    class Recognition extends EventTarget {
      start() {
        const said = phrases[turn++] ?? '';
        setTimeout(() => {
          if (said) {
            this.dispatchEvent(Object.assign(new Event('result'), {
              resultIndex: 0, results: [Object.assign([{ transcript: said, confidence: 1 }], { isFinal: true })],
            }));
          }
          this.dispatchEvent(new Event('end'));
        }, 100);
      }
      stop() {}
      abort() {}
    }
    const synth = {
      getVoices: () => [],
      speak: (m: { text: string; onend?: (e: Event) => void }) => {
        spoken.push(m.text);
        setTimeout(() => m.onend?.(new Event('end')), 100);
      },
      cancel() {}, pause() {}, resume() {}, speaking: false,
    };
    Object.defineProperty(window, 'webkitSpeechRecognition', { value: Recognition, configurable: true });
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
    Object.assign(window, { spoken });
  }, heard);
}

const answer = (text: string) => sse([
  { type: 'start', conversation_id: 'v1' },
  { type: 'text', delta: text },
  { type: 'done', message_id: 'm', conversation_id: 'v1' },
]);

test('a spoken question is answered aloud, and a follow-up joins the same conversation', async ({ page }) => {
  await fakeSpeech(page, ['what is due today', 'and tomorrow']);
  const api = await fakeApi(page, {
    'POST /api/v1/assistant/chat': (body) =>
      answer((body as { conversation_id: string | null }).conversation_id ? 'Nothing **tomorrow**.' : 'You have one task today.'),
  });
  await page.goto('/weather');
  await page.getByRole('button', { name: 'Talk to your assistant' }).click();
  await expect(page.getByText('“what is due today”')).toBeVisible();
  await expect(page.getByText('You have one task today.')).toBeVisible();

  await page.getByRole('button', { name: 'Start talking' }).click();
  await expect(page.getByText('Nothing **tomorrow**.')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { spoken: string[] }).spoken))
    .toEqual(['You have one task today.', 'Nothing tomorrow.']);
  expect(api.calls.filter((c) => c.path === '/api/v1/assistant/chat').map((c) => c.body)).toEqual([
    { message: 'what is due today', conversation_id: null, language: 'en-IN', source: 'voice' },
    { message: 'and tomorrow', conversation_id: 'v1', language: 'en-IN', source: 'voice' },
  ]);

  await page.getByRole('button', { name: 'Close voice' }).click();
  await expect(page.getByText('You have one task today.')).toBeHidden();
});

test('silence is explained and nothing is sent', async ({ page }) => {
  await fakeSpeech(page, ['']);
  const api = await fakeApi(page, {});
  await page.goto('/weather');
  await page.getByRole('button', { name: 'Talk to your assistant' }).click();
  await expect(page.getByText('I did not hear anything. Try again.')).toBeVisible();
  expect(api.calls.filter((c) => c.path === '/api/v1/assistant/chat')).toEqual([]);
});

test('the chosen language is used and remembered', async ({ page }) => {
  await fakeSpeech(page, ['', 'vanakkam']);
  const api = await fakeApi(page, { 'POST /api/v1/assistant/chat': () => answer('வணக்கம்.') });
  await page.goto('/weather');
  await page.getByRole('button', { name: 'Talk to your assistant' }).click();
  await page.getByRole('radio', { name: 'தமிழ்' }).click();
  await page.getByRole('button', { name: 'Start talking' }).click();
  await expect(page.getByText('வணக்கம்.')).toBeVisible();
  expect(api.calls.filter((c) => c.path === '/api/v1/assistant/chat').map((c) => c.body))
    .toEqual([{ message: 'vanakkam', conversation_id: null, language: 'ta-IN', source: 'voice' }]);

  await page.reload();
  await page.getByRole('button', { name: 'Talk to your assistant' }).click();
  await expect(page.getByRole('radio', { name: 'தமிழ்' })).toBeChecked();
});
