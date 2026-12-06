import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';

import { Landing } from '@/components/landing';
import { Offline } from '@/components/offline';

import { useAuth } from '@/core/auth-store';
import { AGENT_ORDER, AGENTS } from '@/core/theme';
import { Ionicons } from '@expo/vector-icons';

/** Splash: shown while the stored session is checked, then routes to login or the dashboard. */
export default function Splash() {
  const status = useAuth((s) => s.status);
  const [minTimePassed, setMinTimePassed] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setMinTimePassed(true), 900);
    return () => clearTimeout(t);
  }, []);

  // The web is a website: signed-out visitors see the public home page, not a splash.
  if (Platform.OS === 'web') {
    if (status === 'signedIn') return <Redirect href="/dashboard" />;
    // The public home page needs no server, so it's shown when the server is down too.
    if (status === 'signedOut' || status === 'offline') return <Landing />;
  }
  if (minTimePassed && status === 'signedIn') return <Redirect href="/dashboard" />;
  if (minTimePassed && status === 'signedOut') return <Redirect href="/login" />;
  if (minTimePassed && status === 'offline') return <Offline />;

  return (
    <View style={styles.root}>
      <View style={styles.center}>
        <View style={styles.logo}>
          <Text style={styles.logoLetter}>P</Text>
        </View>
        <Text style={styles.name}>Personal AI Agent</Text>
        <Text style={styles.tagline}>Your personal AI command center</Text>
      </View>
      <View style={styles.bottom}>
        <View style={styles.icons}>
          {AGENT_ORDER.map((key) => (
            <View key={key} style={styles.iconBox}>
              <Ionicons name={AGENTS[key].icon} size={20} color="#fff" />
            </View>
          ))}
        </View>
        <ActivityIndicator color="#fff" />
        <Text style={styles.loading}>Getting your seven agents ready</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0e7a6c', paddingBottom: 56, paddingHorizontal: 32 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  logo: { width: 96, height: 96, borderRadius: 28, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  logoLetter: { fontSize: 48, fontWeight: '800', color: '#0e7a6c' },
  name: { fontSize: 37, fontWeight: '700', color: '#fff', letterSpacing: -0.5 },
  tagline: { fontSize: 15, color: '#d6efea' },
  bottom: { alignItems: 'center', gap: 16 },
  icons: { flexDirection: 'row', gap: 10 },
  iconBox: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#0b6458', alignItems: 'center', justifyContent: 'center' },
  loading: { fontSize: 13, color: '#d6efea' },
});
