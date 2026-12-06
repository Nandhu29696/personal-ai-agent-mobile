import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import Head from 'expo-router/head';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Backdrop } from '@/components/backdrop';
import { ChatView } from '@/components/chat/chat-view';
import { useChatPanel } from '@/core/chat';
import { useResponsive } from '@/core/responsive';
import { colors, radius, shadow } from '@/core/theme';

/** The assistant as a full screen: the phone's way in, and a page of its own on the website. */
export default function AssistantScreen() {
  const { q } = useLocalSearchParams<{ q?: string }>();
  const { web } = useResponsive();
  // A question typed in the app's own assistant bar is sent once. One in the URL (?q=, a link
  // anyone could make) is only put in the box: the user reads it and presses Send themselves.
  const [pending, setPending] = useState<string | null>(() => useChatPanel.getState().takePending());
  const conversationId = useChatPanel((s) => s.conversationId);
  const setConversation = useChatPanel((s) => s.setConversation);
  const [initial] = useState(() => (pending ? null : conversationId));

  const chat = (
    <ChatView conversationId={initial} onConversation={setConversation}
      pending={pending} onPendingSent={() => setPending(null)} initialDraft={q?.trim().slice(0, 2000)} />
  );

  if (web) {
    return (
      <View style={styles.webPage}>
        <Head><title>Assistant · Personal AI Agent</title></Head>
        <View style={styles.webCard}>{chat}</View>
      </View>
    );
  }
  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
      <Backdrop />
      <View style={styles.phoneTop}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={4} onPress={() => (router.canGoBack() ? router.back() : router.replace('/dashboard'))} style={styles.back}>
          <Ionicons name="chevron-back" size={24} color={colors.fg} />
        </Pressable>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.phoneCard}>{chat}</View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  webPage: { flex: 1, width: '100%', maxWidth: 860, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 20 },
  webCard: { flex: 1, minHeight: 480, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, overflow: 'hidden', ...shadow.panel },
  phoneTop: { paddingHorizontal: 8, paddingTop: 4 },
  back: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  phoneCard: { flex: 1, marginHorizontal: 10, marginBottom: 6, backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden', ...shadow.card },
});
