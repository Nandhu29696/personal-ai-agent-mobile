import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import Head from 'expo-router/head';
import { Animated, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Backdrop } from '@/components/backdrop';
import { errorMessage } from '@/core/api';
import { ProfileButton } from '@/components/profile-menu';
import { Footer, useInTopNav } from '@/components/web-shell-shared';
import { CONTENT_MAX, FORM_MAX, FULL_MAX, useResponsive } from '@/core/responsive';
import { AGENTS, colors, radius, shadow, type AgentKey, type IconName } from '@/core/theme';

export function Screen({ children, title, subtitle, back, right, width = 'content', profile = true }: {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  back?: boolean;
  right?: ReactNode;
  /** On wide web windows: 'content' up to 1100px, 'form' up to 680px, 'full' up to 1400px. Phones ignore it. */
  width?: 'content' | 'form' | 'full';
  /** Show the avatar / account menu in the header (the web top bar shows its own). */
  profile?: boolean;
}) {
  const { wide, web } = useResponsive();
  const inTopNav = useInTopNav();
  const qc = useQueryClient();
  const [pulling, setPulling] = useState(false);
  // Phones: pull down to reload what's on screen.
  const pullToRefresh = async () => {
    setPulling(true);
    try {
      await qc.refetchQueries({ type: 'active' });
    } finally {
      setPulling(false);
    }
  };
  const showProfile = profile && !inTopNav;
  // Web pages keep a website frame at every width; only the side padding changes.
  const frame = web ? { width: '100%' as const, maxWidth: width === 'form' ? FORM_MAX : width === 'full' ? FULL_MAX : CONTENT_MAX, alignSelf: 'center' as const } : null;
  const header = (title || back) ? (
    <View style={[styles.header, frame, web && styles.headerWeb, wide && styles.headerWide]}>
      {back && !web && (
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={24} color={colors.fg} />
        </Pressable>
      )}
      <View style={{ flex: 1 }}>
        {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
        {title && <Text style={[styles.title, back && { fontSize: 22 }]}>{title}</Text>}
      </View>
      <View style={styles.headerRight}>
        {right}
        {showProfile && <ProfileButton />}
      </View>
    </View>
  ) : null;
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <Backdrop />
      {Platform.OS === 'web' && title && <Head><title>{`${title} · Personal AI Agent`}</title></Head>}
      {/* Phones keep the title pinned; on the website it scrolls away with the page. */}
      {!web && header}
      {/* "handled": with the keyboard up, a tap on a button works first time (not just closes
          the keyboard); iOS keeps the focused field above the keyboard. */}
      <ScrollView contentContainerStyle={[styles.content, frame, web && styles.contentWeb, wide && styles.contentWide]}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets
        refreshControl={web ? undefined : <RefreshControl refreshing={pulling} onRefresh={pullToRefresh} tintColor={colors.accent} colors={[colors.accent]} />}>
        {web && header}
        {children}
        {web && <Footer />}
      </ScrollView>
    </SafeAreaView>
  );
}

// Style keys that size or place the card itself; everything else lays out its content.
const OUTER_KEYS = new Set(['width', 'minWidth', 'maxWidth', 'height', 'minHeight', 'maxHeight', 'flex', 'flexGrow',
  'flexShrink', 'flexBasis', 'alignSelf', 'margin', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight',
  'marginHorizontal', 'marginVertical', 'position', 'top', 'left', 'right', 'bottom', 'zIndex']);

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  // Two layers: the outer one carries the soft shadow and the card's size and place; the inner
  // one clips to the rounded corners and gets the layout (padding, direction, gap, alignment).
  const flat = (StyleSheet.flatten(style) ?? {}) as Record<string, unknown>;
  const outer: Record<string, unknown> = {};
  const inner: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(flat)) (OUTER_KEYS.has(key) ? outer : inner)[key] = value;
  const fills = 'height' in flat || 'flex' in flat || 'flexGrow' in flat || 'minHeight' in flat;
  return (
    <View style={[styles.cardShadow, outer as ViewStyle]}>
      <View style={[styles.cardInner, fills && { flex: 1 }, inner as ViewStyle]}>{children}</View>
    </View>
  );
}

/** A large glass panel with a title row, as on the home screen (Actions, For you). */
export function Panel({ title, subtitle, actions, children, style }: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.panel, style]}>
      <View style={styles.panelHead}>
        <View style={{ flex: 1 }}>
          <Text style={styles.panelTitle} accessibilityRole="header">{title}</Text>
          {subtitle && <Text style={styles.panelSubtitle}>{subtitle}</Text>}
        </View>
        {actions && <View style={styles.panelActions}>{actions}</View>}
      </View>
      <View style={styles.panelBody}>{children}</View>
    </View>
  );
}

/** Round icon button. The default arrow points up-right: "open this". */
export function IconButton({ icon = 'arrow-forward', label, onPress, tone = 'chip', size = 44 }: {
  icon?: IconName;
  label: string;
  onPress?: () => void;
  tone?: 'chip' | 'surface';
  size?: number;
}) {
  const diagonal = icon === 'arrow-forward';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.iconButton, { width: size, height: size, borderRadius: size / 2 },
        { backgroundColor: tone === 'surface' ? colors.surface : colors.chip },
        (hovered || pressed) && styles.iconButtonHover]}>
      <Ionicons name={icon} size={size * 0.42} color={colors.fg}
        style={diagonal ? { transform: [{ rotate: '-45deg' }] } : undefined} />
    </Pressable>
  );
}

/** A pill-shaped quick action, e.g. "Mark as complete". */
export function Chip({ label, icon, onPress, disabled, tone = 'default', selected }: {
  label: string;
  icon?: IconName;
  onPress?: () => void;
  disabled?: boolean;
  tone?: 'default' | 'accent' | 'danger';
  /** For a chip that is one choice of several: screen readers say whether it's chosen. */
  selected?: boolean;
}) {
  const color = tone === 'accent' ? colors.accentDark : tone === 'danger' ? colors.danger : colors.fg;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled, selected }} disabled={disabled} onPress={onPress} hitSlop={8}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.chip, tone === 'accent' && { backgroundColor: colors.accentSoft },
        (hovered || pressed) && styles.chipHover, disabled && { opacity: 0.5 }]}>
      {icon && <Ionicons name={icon} size={17} color={color} />}
      <Text style={[styles.chipText, { color }]}>{label}</Text>
    </Pressable>
  );
}

export function Row({ children, last, onPress }: { children: ReactNode; last?: boolean; onPress?: () => void }) {
  if (!onPress) return <View style={[styles.row, !last && styles.rowDivider]}>{children}</View>;
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.row, !last && styles.rowDivider, (hovered || pressed) && styles.rowHover]}>
      {children}
    </Pressable>
  );
}

export function SectionTitle({ children, tone }: { children: ReactNode; tone?: 'danger' }) {
  return <Text style={[styles.section, tone === 'danger' && { color: colors.danger }]}>{children}</Text>;
}

export function Pill({ label, color = colors.accentDark, bg = colors.accentSoft }: { label: string; color?: string; bg?: string }) {
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      <Text style={[styles.pillText, { color }]}>{label}</Text>
    </View>
  );
}

export function AgentIcon({ agent, size = 40 }: { agent: AgentKey; size?: number }) {
  const meta = AGENTS[agent];
  return (
    <View style={[styles.agentIcon, { width: size, height: size, borderRadius: size * 0.32, backgroundColor: meta.soft }]}>
      <Ionicons name={meta.icon} size={size * 0.5} color={meta.color} />
    </View>
  );
}

export function Button({ label, onPress, variant = 'primary', icon, disabled, color, accessibilityLabel }: {
  label: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary';
  icon?: IconName;
  disabled?: boolean;
  color?: string;
  /** When the label alone is unclear to a screen reader, e.g. "Taken" in a list of medicines. */
  accessibilityLabel?: string;
}) {
  const primary = variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.button,
        primary ? { backgroundColor: disabled ? '#c4c9d1' : color ?? colors.accent } : styles.buttonSecondary,
        hovered && !disabled && (primary ? styles.buttonHover : styles.buttonSecondaryHover),
        pressed && { opacity: 0.6 },
        disabled && !primary && { opacity: 0.5 },
      ]}
    >
      {icon && <Ionicons name={icon} size={18} color={primary ? (disabled ? '#6b7280' : '#fff') : colors.fg} />}
      <Text style={[styles.buttonText, { color: primary ? (disabled ? '#6b7280' : '#fff') : colors.fg }]}>{label}</Text>
    </Pressable>
  );
}

/** Grey placeholder rows that pulse while a list loads, so the page doesn't jump when data arrives. */
export function Skeleton({ rows = 3, height = 54 }: { rows?: number; height?: number }) {
  const [pulse] = useState(() => new Animated.Value(0.45));
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0.45, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return (
    <View accessibilityLabel="Loading" accessibilityRole="progressbar" style={{ gap: 10 }}>
      {Array.from({ length: rows }, (_, i) => (
        <Animated.View key={i} style={{ height, borderRadius: radius.md, backgroundColor: colors.lineSoft, opacity: pulse }} />
      ))}
    </View>
  );
}

/** A list or panel whose data didn't load: say so (not "nothing here"), and offer a retry. */
export function LoadError({ error, onRetry, what = 'this' }: { error: unknown; onRetry: () => void; what?: string }) {
  return (
    <View style={styles.loadError} accessibilityRole="alert">
      <Ionicons name="cloud-offline-outline" size={20} color={colors.danger} />
      <View style={{ flex: 1, minWidth: 160 }}>
        <Text style={text.strong}>Couldn’t load {what}</Text>
        <Text style={text.muted}>{errorMessage(error)}</Text>
      </View>
      <Button label="Try again" variant="secondary" icon="refresh" onPress={onRetry} />
    </View>
  );
}

export function go(href: Href) {
  return () => router.push(href);
}

export const text = StyleSheet.create({
  strong: { fontSize: 14, fontWeight: '600', color: colors.fg },
  body: { fontSize: 13, lineHeight: 20, color: colors.body },
  muted: { fontSize: 12, lineHeight: 17, color: colors.muted },
  big: { fontSize: 22, fontWeight: '600', color: colors.fg, letterSpacing: -0.4 },
});

const styles = StyleSheet.create({
  loadError: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.md, backgroundColor: colors.dangerSoft },
  safe: { flex: 1, backgroundColor: colors.pageBase },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 10 },
  title: { fontSize: 28, fontWeight: '500', color: colors.fg, letterSpacing: -0.8 },
  subtitle: { fontSize: 12, color: colors.muted, marginBottom: 2 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.glass, marginRight: 4 },
  // Room at the end for the floating assistant button (56 px, 20 px from the edge), so it
  // never covers the last row's buttons.
  content: { padding: 18, paddingTop: 6, gap: 16, paddingBottom: 96 },
  headerWeb: { paddingHorizontal: 0, paddingTop: 8, paddingBottom: 0 },
  headerWide: { paddingTop: 10 },
  contentWeb: { paddingHorizontal: 20, gap: 14 },
  contentWide: { paddingHorizontal: 32, gap: 16 },
  cardShadow: { borderRadius: radius.lg, backgroundColor: colors.surface, ...shadow.card },
  cardInner: { borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.9)' },
  panel: { backgroundColor: colors.glass, borderRadius: radius.xl, borderWidth: 1, borderColor: 'rgba(255,255,255,0.85)', ...shadow.panel, overflow: 'hidden' },
  panelHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.9)', backgroundColor: 'rgba(255,255,255,0.45)' },
  panelTitle: { fontSize: 20, fontWeight: '500', color: colors.fg, letterSpacing: -0.6 },
  panelSubtitle: { fontSize: 13, color: colors.muted, marginTop: 2 },
  panelActions: { flexDirection: 'row', gap: 8 },
  panelBody: { padding: 14, gap: 10 },
  iconButton: { alignItems: 'center', justifyContent: 'center' },
  iconButtonHover: { backgroundColor: colors.lineSoft, transform: [{ scale: 1.04 }] },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: colors.chip, flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipHover: { backgroundColor: colors.lineSoft },
  chipText: { fontSize: 13, fontWeight: '500' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: colors.lineSoft },
  rowHover: { backgroundColor: colors.bg },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  buttonHover: { opacity: 0.92, transform: [{ translateY: -1 }] },
  buttonSecondaryHover: { backgroundColor: colors.lineSoft },
  section: { fontSize: 14, fontWeight: '600', color: colors.body, marginBottom: -6, marginTop: 4 },
  pill: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start' },
  pillText: { fontSize: 11, fontWeight: '600' },
  agentIcon: { alignItems: 'center', justifyContent: 'center' },
  button: { minHeight: 48, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 20, flex: 1 },
  buttonSecondary: { backgroundColor: colors.chip },
  buttonText: { fontSize: 14, fontWeight: '600' },
});
