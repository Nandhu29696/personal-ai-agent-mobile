import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { router, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { VoiceAssistant } from '@/components/chat/voice-assistant';
import { useChatPanel } from '@/core/chat';
import { colors } from '@/core/theme';

// Phone screens with the floating tab bar: the button sits above it.
const TAB_ROUTES = ['/dashboard', '/tasks', '/email', '/news', '/travel'];

/**
 * The round assistant button in the bottom-right corner of every signed-in page: a friendly
 * robot. Point at it on the website and it waves and says hi. It opens and closes the chat
 * widget there; on phones it opens the Assistant screen.
 */
export function AssistantLauncher() {
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const { open, ask, close } = useChatPanel();
  const web = Platform.OS === 'web';
  const [hover, setHover] = useState(false);
  const [calm, setCalm] = useState(false); // reduced motion: no waving
  const [wave] = useState(() => new Animated.Value(0));
  const [greeting] = useState(() => new Animated.Value(0));

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setCalm);
  }, []);

  const greet = hover && !open && web;
  useEffect(() => {
    Animated.timing(greeting, { toValue: greet ? 1 : 0, duration: 160, useNativeDriver: true }).start();
    if (greet && !calm) {
      Animated.loop(Animated.sequence([
        Animated.timing(wave, { toValue: 1, duration: 260, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(wave, { toValue: -1, duration: 260, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]), { iterations: 3 }).start(() => wave.setValue(0));
    } else {
      wave.stopAnimation();
      wave.setValue(0);
    }
  }, [greet, calm, greeting, wave]);

  if (path === '/assistant') return null;

  const bottom = web ? 20 : insets.bottom + (TAB_ROUTES.includes(path) ? 92 : 20);
  const onPress = () => {
    if (!web) router.push('/assistant');
    else if (open) close();
    else ask();
  };
  const tilt = wave.interpolate({ inputRange: [-1, 1], outputRange: ['-14deg', '14deg'] });
  return (
    <>
    {/* Talking sits just above typing; the open chat panel covers that spot. */}
    {!(open && web) && <VoiceAssistant style={[{ bottom: bottom + 70 }, web && styles.fixed]} />}
    <View pointerEvents="box-none" style={[styles.wrap, { bottom }, web && styles.fixed]}>
      {/* Decorative: the button's own label already says what it does. */}
      <Animated.View aria-hidden pointerEvents="none" style={[styles.bubble, {
        opacity: greeting, transform: [{ translateX: greeting.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }]}>
        <Text style={styles.bubbleTitle}>Hi! 👋</Text>
        <Text style={styles.bubbleText}>I’m your assistant. Ask me anything.</Text>
      </Animated.View>
      <Pressable accessibilityRole="button" accessibilityLabel={open && web ? 'Close the assistant' : 'Open the assistant'}
        onPress={onPress} onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)}
        onFocus={() => setHover(true)} onBlur={() => setHover(false)}
        style={({ hovered, pressed }: { pressed: boolean; hovered?: boolean }) => [
          styles.fab, (hovered || pressed) && { transform: [{ scale: 1.08 }] }]}>
        {open && web ? (
          <Ionicons name="chevron-down" size={26} color="#fff" />
        ) : (
          <Animated.View style={{ transform: [{ rotate: tilt }] }}>
            <MaterialCommunityIcons name={greet ? 'robot-excited' : 'robot-happy'} size={30} color="#fff" />
          </Animated.View>
        )}
        {!open && <View style={styles.online} />}
      </Pressable>
    </View>
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', right: 20, zIndex: 1000, alignItems: 'flex-end', justifyContent: 'flex-end', flexDirection: 'row', gap: 10 },
  // Website: stays in the corner while the page scrolls.
  fixed: { position: 'fixed' as 'absolute' },
  fab: {
    width: 58, height: 58, borderRadius: 29, backgroundColor: colors.accent,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: 'rgba(255,255,255,0.85)',
    shadowColor: '#0b6458', shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 8,
  },
  // The small green dot: it's here and ready.
  online: { position: 'absolute', top: 2, right: 2, width: 13, height: 13, borderRadius: 7, backgroundColor: '#35d07f', borderWidth: 2, borderColor: '#fff' },
  bubble: {
    alignSelf: 'center', maxWidth: 220, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 16, borderBottomRightRadius: 4,
    backgroundColor: '#fff', borderWidth: 1, borderColor: colors.line,
    shadowColor: '#0b1b36', shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6,
  },
  bubbleTitle: { fontSize: 15, fontWeight: '700', color: colors.fg },
  bubbleText: { fontSize: 13, color: colors.body, marginTop: 1 },
});
