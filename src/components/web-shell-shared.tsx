import { Link } from 'expo-router';
import { createContext, useContext } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@/core/theme';

export const TopNavContext = createContext(false);
export const useInTopNav = () => useContext(TopNavContext);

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
  footer: { marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.7)', flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 },
  footerText: { fontSize: 12, color: colors.muted },
});
