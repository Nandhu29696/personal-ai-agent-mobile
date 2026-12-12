/**
 * Choosing a file to upload. The website opens the browser's file chooser; phones use Expo's
 * document picker (loaded only there).
 */
import { Platform } from 'react-native';

export type PickedFile = { name: string; type: string; size?: number; file?: File; uri?: string };

/** What the server accepts. */
export const ACCEPT = '.pdf,.docx,.txt,.md,.png,.jpg,.jpeg';

export async function pickFile(): Promise<PickedFile | null> {
  if (Platform.OS === 'web') {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = ACCEPT;
      input.onchange = () => {
        const file = input.files?.[0];
        resolve(file ? { name: file.name, type: file.type || 'application/octet-stream', size: file.size, file } : null);
      };
      input.oncancel = () => resolve(null);
      input.click();
    });
  }
  const picker = await import('expo-document-picker');
  const res = await picker.getDocumentAsync({
    type: ['application/pdf', 'image/png', 'image/jpeg', 'text/plain', 'text/markdown', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    copyToCacheDirectory: true,
  });
  if (res.canceled || !res.assets[0]) return null;
  const a = res.assets[0];
  return { name: a.name, type: a.mimeType ?? 'application/octet-stream', size: a.size, uri: a.uri };
}
