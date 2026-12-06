import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ChatView } from '@/components/chat/chat-view';
import { useAuth } from '@/core/auth-store';
import { useChatPanel } from '@/core/chat';
import { useResponsive } from '@/core/responsive';
import { colors, shadow } from '@/core/theme';

/**
 * The website's assistant: a chat widget above the round button in the bottom-right corner,
 * opened from there or from the top bar ("How can I help?", Ctrl+K / ⌘K). It sits above
 * everything on the page and remembers its conversation while closed. Narrow windows get it
 * full screen.
 */
export function ChatPanel() {
  const { open, conversationId, pending, close, setConversation } = useChatPanel();
  const { width } = useResponsive();
  const narrow = width < 720;
  const userId = useAuth((s) => s.user?.id);
  // Once opened, the chat stays mounted and is only hidden when closed: closing it mid-answer
  // must not cut the answer off (unmounting would abort the stream).
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  useEffect(() => {
    if (!open) return;
    const doc = (globalThis as { document?: Document }).document;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    // Capture phase: the message box handles Escape itself and would stop it reaching us.
    doc?.addEventListener('keydown', onKey, true);
    return () => doc?.removeEventListener('keydown', onKey, true);
  }, [open, close]);

  if (!mounted) return null;
  return (
    <>
      {narrow && open && <Pressable accessibilityRole="button" accessibilityLabel="Close the assistant" onPress={close} style={styles.scrim} />}
      <View style={[styles.panel, narrow && styles.panelNarrow, !open && styles.hidden]} accessibilityRole={'dialog' as never}
        aria-label="Assistant" aria-hidden={!open}>
        {/* Keyed by user: another person signing in never sees the last one's chat. */}
        <ChatView key={userId ?? 'none'} conversationId={conversationId} onConversation={setConversation}
          pending={pending} onPendingSent={() => useChatPanel.setState({ pending: null })} onClose={close} />
      </View>
    </>
  );
}

// position: fixed keeps it in the window, above the top bar and the page, as the page scrolls.
const FIXED = 'fixed' as 'absolute';

const styles = StyleSheet.create({
  scrim: { position: FIXED, top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(21,23,28,0.25)', zIndex: 1001 },
  panel: {
    position: FIXED, right: 20, bottom: 88, width: 400, height: 620, maxHeight: 'calc(100vh - 108px)' as unknown as number,
    backgroundColor: colors.surface, borderRadius: 22, borderWidth: 1, borderColor: colors.line, overflow: 'hidden',
    zIndex: 1002, ...shadow.panel, shadowOpacity: 0.2,
  },
  hidden: { display: 'none' },
  panelNarrow: { top: 0, right: 0, bottom: 0, left: 0, width: 'auto', height: 'auto', maxHeight: 'none', borderRadius: 0 } as object,
});
