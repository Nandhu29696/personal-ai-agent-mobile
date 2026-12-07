import { Ionicons } from '@expo/vector-icons';
import { Link, router, usePathname, type Href } from 'expo-router';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AssistantBar } from '@/components/assistant-bar';
import { Backdrop } from '@/components/backdrop';
import { AssistantLauncher } from '@/components/chat/assistant-launcher';
import { ChatPanel } from '@/components/chat/chat-panel';
import { ProfileButton } from '@/components/profile-menu';
import { useAuth } from '@/core/auth-store';
import { isAdmin } from '@/core/queries';
import { MEDIUM_MIN, useResponsive } from '@/core/responsive';
import { colors, radius, shadow } from '@/core/theme';

/** True inside the web top bar layout: screens then skip their own avatar button. */
export const TopNavContext = createContext(false);
export const useInTopNav = () => useContext(TopNavContext);

const LINKS: { label: string; href: Href; match: string }[] = [
  { label: 'Home', href: '/dashboard', match: '/dashboard' },
  { label: 'Tasks', href: '/tasks', match: '/tasks' },
  { label: 'Email', href: '/email', match: '/email' },
  { label: 'News', href: '/news', match: '/news' },
  { label: 'Travel', href: '/travel', match: '/travel' },
  { label: 'Weather', href: '/weather', match: '/weather' },
  { label: 'Health', href: '/health', match: '/health' },
  { label: 'Agents', href: '/agents', match: '/agents' },
];

export function Logo({ light, compact }: { light?: boolean; compact?: boolean }) {
  return (
    <View style={styles.brand}>
      <View style={[styles.logo, light && { backgroundColor: '#fff' }]}>
        <Text style={[styles.logoLetter, light && { color: colors.accent }]}>P</Text>
      </View>
      {!compact && <Text style={[styles.brandText, light && { color: '#fff' }]}>Personal AI Agent</Text>}
    </View>
  );
}

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);
  return (
    <View style={styles.clock} accessibilityLabel={now.toLocaleString()}>
      <Text style={styles.date}>{now.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</Text>
      <Text style={styles.time}>{now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</Text>
    </View>
  );
}

const ADMIN_LINK = { label: 'Admin', href: '/admin' as Href, match: '/admin' };

function TopBar() {
  const path = usePathname();
  const admin = isAdmin(useAuth((s) => s.user));
  const { width } = useResponsive();
  const [more, setMore] = useState(false);
  const links = admin ? [...LINKS, ADMIN_LINK] : LINKS;
  // Same website at every width; smaller windows drop the clock, then the brief button,
  // shorten the assistant bar and let the nav pills scroll sideways.
  const small = width < MEDIUM_MIN;
  const showClock = width >= 1100;
  const nav = links.map((l) => {
    const active = path === l.match || path.startsWith(`${l.match}/`);
    return (
      <Link key={l.label} href={l.href} accessibilityState={{ selected: active }}
        style={[styles.tab, small && styles.tabSmall, active && styles.tabActive]}>
        {l.label}
      </Link>
    );
  });
  return (
    <View style={[styles.bar, small && { paddingTop: 12 }]} accessibilityRole="header">
      <View style={[styles.inner, small && styles.innerSmall, styles.top, small && { gap: 10 }]}>
        <Pressable accessibilityRole="link" accessibilityLabel="Personal AI Agent home" onPress={() => router.push('/dashboard')}>
          <Logo compact />
        </Pressable>
        <AssistantBar compact={small} />
        <View style={[styles.right, small && { gap: 8 }]}>
          {showClock && <Clock />}
          {!small && (
            <Pressable accessibilityRole="button" accessibilityLabel="Morning brief" onPress={() => router.push('/brief')}
              style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.round, hovered && { transform: [{ scale: 1.05 }] }]}>
              <Ionicons name="sparkles" size={20} color={colors.fg} />
            </Pressable>
          )}
          <ProfileButton size={small ? 42 : 48} />
        </View>
      </View>
      <View style={[styles.inner, small && styles.innerSmall, { paddingTop: 4, zIndex: 1 }]}>
        {width >= 820 ? (
          <View style={styles.tabs} accessibilityRole="tablist">{nav}</View>
        ) : (
          <View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist"
              scrollEventThrottle={32}
              onScroll={(ev) => {
                const { contentOffset, contentSize, layoutMeasurement } = ev.nativeEvent;
                setMore(contentOffset.x + layoutMeasurement.width < contentSize.width - 8);
              }}
              onContentSizeChange={(w, _h) => setMore(w > width)}
              style={{ marginTop: 10 }} contentContainerStyle={[styles.tabs, { marginTop: 0 }]}>
              {nav}
            </ScrollView>
            {more && (
              <View pointerEvents="none" style={styles.fade}>
                <Ionicons name="chevron-forward" size={16} color={colors.body} />
              </View>
            )}
          </View>
        )}
      </View>
    </View>
  );
}

/** The website: a top bar above every signed-in page, at every window width. */
export function WebShell({ children }: { children: ReactNode }) {
  return (
    <TopNavContext.Provider value>
      <View style={{ flex: 1 }}>
        <Backdrop />
        <TopBar />
        <View style={{ flex: 1 }}>{children}</View>
        <AssistantLauncher />
        <ChatPanel />
      </View>
    </TopNavContext.Provider>
  );
}

export function Footer() {
  return (
    <View style={styles.footer} accessibilityRole="contentinfo">
      <Text style={styles.footerText}>© {new Date().getFullYear()} Personal AI Agent</Text>
      <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>
        <Link href="/privacy" style={styles.footerText}>Privacy</Link>
        <Link href="/terms" style={styles.footerText}>Terms</Link>
        <Link href="/contact" style={styles.footerText}>Contact</Link>
        <Text style={[styles.footerText, { flexShrink: 1, minWidth: 220 }]}>Nothing is sent, booked or paid without your OK</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { paddingTop: 12, paddingBottom: 4, zIndex: 10 },
  inner: { width: '100%', maxWidth: 1240, alignSelf: 'center', paddingHorizontal: 32 },
  innerSmall: { paddingHorizontal: 16 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 18, zIndex: 30, position: 'relative' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: { width: 40, height: 40, borderRadius: 13, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  logoLetter: { color: '#fff', fontWeight: '800', fontSize: 19 },
  brandText: { fontSize: 16, fontWeight: '700', color: colors.fg, letterSpacing: -0.3 },
  right: { flexDirection: 'row', alignItems: 'center', gap: 14, marginLeft: 'auto' },
  clock: { flexDirection: 'row', alignItems: 'baseline', gap: 14, marginRight: 6 },
  date: { fontSize: 17, color: colors.muted },
  time: { fontSize: 17, color: colors.fg, fontWeight: '500' },
  round: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', ...shadow.card },
  fade: { position: 'absolute', right: 0, top: 10, bottom: 0, width: 36, alignItems: 'flex-end', justifyContent: 'center', paddingRight: 8, backgroundColor: 'rgba(244,246,250,0.85)' },
  tabs: { flexDirection: 'row', alignSelf: 'flex-start', gap: 4, padding: 5, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.5)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.8)', marginTop: 8 },
  tab: { paddingHorizontal: 16, paddingVertical: 7, borderRadius: radius.pill, fontSize: 14, fontWeight: '500', color: colors.body },
  tabSmall: { paddingHorizontal: 14, paddingVertical: 8, fontSize: 13 },
  tabActive: { backgroundColor: colors.surface, color: colors.fg, ...shadow.card },
  footer: { marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.7)', flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 },
  footerText: { fontSize: 12, color: colors.muted },
});
