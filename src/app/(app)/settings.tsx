import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Card, Row, Screen, SectionTitle, go, text } from '@/components/ui';
import { VerifyEmailBanner } from '@/components/verify-banner';
import { errorMessage } from '@/core/api';
import { confirmAction } from '@/core/confirm';
import { useAuth } from '@/core/auth-store';
import { connectService } from '@/core/connect';
import {
  refreshConnectedData, useAccount, useDisconnect, useEmailExport, useForgetDevice, useIntegrations, useTrustedDevices,
  type Integration, type TrustedDevice,
} from '@/core/queries';
import { useResponsive } from '@/core/responsive';
import { colors, radius, type IconName } from '@/core/theme';

const STATUS: Record<Integration['status'], { label: string; color: string; bg: string; dot: string }> = {
  active: { label: 'Connected', color: colors.accentDark, bg: colors.accentSoft, dot: colors.accent },
  needs_reauth: { label: 'Reconnect', color: '#8a3220', bg: colors.dangerSoft, dot: colors.danger },
  not_connected: { label: 'Not connected', color: colors.body, bg: colors.lineSoft, dot: colors.muted },
  not_configured: { label: 'Unavailable', color: colors.muted, bg: colors.lineSoft, dot: colors.muted },
};

const META: Record<Integration['service'], {
  title: string;
  icon: IconName;
  active: string;
  idle: string;
  accent: string;
  soft: string;
  access: string;
}> = {
  calendar: {
    title: 'Google Calendar', icon: 'calendar-outline',
    active: 'Meetings and activities are added to your tasks and shown on the Calendar page. Read-only: your calendar is never changed.',
    idle: 'Meetings and activities from Google Calendar are added to your tasks and shown on a calendar. Read-only: your calendar is never changed.',
    accent: '#0e7a6c', soft: '#e1f3ee', access: 'Read-only calendar access',
  },
  gmail: {
    title: 'Gmail', icon: 'mail-outline',
    active: 'Personal AI Agent sorts and summarises your email and drafts replies. Drafts are saved only when you approve. It never sends.',
    idle: 'Sort, summarise and draft replies to your email. Personal AI Agent never sends email.',
    accent: '#65459b', soft: '#eee8f8', access: 'Reads email; drafts only with approval',
  },
  outlook: {
    title: 'Outlook', icon: 'mail-open-outline',
    active: 'Personal AI Agent sorts and summarises your Outlook email and drafts replies. Drafts are saved only when you approve. It never sends.',
    idle: 'Outlook.com, Hotmail or a work or school Microsoft 365 mailbox: sort, summarise and draft replies. Personal AI Agent never sends email.',
    accent: '#0f5fa8', soft: '#e3eef9', access: 'Reads email; drafts only with approval',
  },
};

const PROVIDER: Record<Integration['provider'], { name: string; icon: IconName; reauth: string; removeAccess: string }> = {
  google: {
    name: 'Google', icon: 'logo-google',
    reauth: 'Google access was revoked or expired. Connect again to keep using it.',
    removeAccess: 'Personal AI Agent stops reading it. You can connect again at any time.',
  },
  microsoft: {
    name: 'Microsoft', icon: 'logo-microsoft',
    reauth: 'Microsoft access was revoked or expired. Connect again to keep using it.',
    removeAccess: 'Personal AI Agent deletes its access and stops reading it. To remove the app from your Microsoft account too, open account.microsoft.com → Privacy → Apps and services.',
  },
};

function ServiceConnection({
  item,
  ownerEmail,
  wide,
}: {
  item: Integration;
  ownerEmail: string | null;
  wide?: boolean;
}) {
  const meta = META[item.service];
  const provider = PROVIDER[item.provider] ?? PROVIDER.google;
  const qc = useQueryClient();
  const disconnect = useDisconnect();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [messageOk, setMessageOk] = useState(false);
  const setupIssue = item.status === 'active' ? item.last_error : null;
  const accountMismatch = item.provider === 'google' && !!item.connected_email && !!ownerEmail
    && item.connected_email.toLowerCase() !== ownerEmail.toLowerCase();
  const s = setupIssue
    ? { label: 'Attention', color: colors.warn, bg: colors.warnSoft, dot: colors.warn }
    : STATUS[item.status];
  const notice = disconnect.isError
    ? errorMessage(disconnect.error)
    : setupIssue ?? message;
  const noticeOk = messageOk && !disconnect.isError && !setupIssue;

  const connect = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const outcome = await connectService(item.service);
      setMessage(outcome.message);
      setMessageOk(outcome.ok);
      await refreshConnectedData(qc);
    } catch (e) {
      setMessage(errorMessage(e));
      setMessageOk(false);
    } finally {
      setBusy(false);  // never stuck on "Connecting…"
    }
  };

  return (
    <Card style={[styles.connectionCard, wide && styles.connectionCardWide]}>
      <View style={styles.connectionTop}>
        <View style={[styles.serviceIcon, { backgroundColor: meta.soft }]}>
          <Ionicons name={meta.icon} size={23} color={meta.accent} />
        </View>
        <View style={styles.connectionTitle}>
          <Text style={styles.connectionName}>{meta.title}</Text>
          <Text style={styles.connectionProvider}>{provider.name} account</Text>
        </View>
        <View style={[styles.statusBadge, { backgroundColor: s.bg }]}>
          <View style={[styles.statusDot, { backgroundColor: s.dot }]} />
          <Text style={[styles.statusText, { color: s.color }]}>{s.label}</Text>
        </View>
      </View>
      <Text style={styles.connectionDescription}>
        {item.status === 'active'
          ? meta.active
          : item.status === 'needs_reauth'
            ? provider.reauth
            : item.status === 'not_configured'
              ? `This server isn't set up for ${provider.name} connections yet (see the README).`
              : meta.idle}
      </Text>
      {item.status === 'active' && (
        <View style={[
          styles.accountIdentity,
          accountMismatch ? styles.accountMismatch : styles.accessNote,
        ]}>
          <Ionicons
              name={accountMismatch ? 'swap-horizontal-outline' : 'person-circle-outline'}
              size={17}
              color={accountMismatch ? colors.warn : meta.accent}
          />
          <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.accountLabel, { color: accountMismatch ? colors.warn : meta.accent }]}>
                {item.connected_email ? `Connected as ${item.connected_email}` : `${provider.name} account not identified`}
              </Text>
              {accountMismatch ? (
                <Text style={[styles.accountDetail, { color: colors.warn }]}>
                  Signed in as {ownerEmail}. For consistency, connect this account instead.
                </Text>
              ) : !item.connected_email ? (
                <Text style={styles.accountDetail}>
                  Reconnect once to identify the {provider.name} account.
                </Text>
              ) : null}
          </View>
        </View>
      )}
      <View style={styles.accessNote}>
        <Ionicons name={item.service === 'calendar' ? 'eye-outline' : 'shield-checkmark-outline'}
          size={16} color={meta.accent} />
        <Text style={[styles.accessText, { color: meta.accent }]}>{meta.access}</Text>
      </View>
      {notice && (
        <View style={[
          styles.connectionMessage,
          noticeOk ? styles.connectionSuccess : styles.connectionError,
        ]}>
          <Ionicons
              name={noticeOk ? 'checkmark-circle-outline' : 'alert-circle-outline'}
              size={18}
              color={noticeOk ? colors.accentDark : colors.danger}
          />
          <Text style={[
              styles.connectionMessageText,
              { color: noticeOk ? colors.accentDark : colors.danger },
          ]}>
              {notice}
          </Text>
        </View>
      )}
      {item.status !== 'not_configured' && (
        <View style={styles.connectionActions}>
          {item.status === 'active' ? (
            <>
              {(!item.connected_email || accountMismatch) && (
                <Button
                  label={busy ? `Opening ${provider.name}…` : accountMismatch ? 'Switch account' : 'Verify account'}
                  icon={busy ? undefined : provider.icon}
                  color={meta.accent}
                  disabled={busy || disconnect.isPending}
                  onPress={connect}
                />
              )}
              <Button label={disconnect.isPending ? 'Disconnecting…' : 'Disconnect'}
                variant="secondary" icon="link-outline" disabled={disconnect.isPending || busy}
                onPress={() => confirmAction(`Disconnect ${meta.title}?`,
                  provider.removeAccess,
                  'Disconnect', () => disconnect.mutate(item.service))} />
            </>
          ) : (
              <Button
                label={busy ? `Opening ${provider.name}…` : item.status === 'needs_reauth' ? 'Reconnect' : `Connect ${provider.name}`}
                icon={busy ? undefined : provider.icon}
                color={meta.accent}
                disabled={busy}
                onPress={connect}
              />
          )}
        </View>
      )}
    </Card>
  );
}

function ConnectionsList({
  items,
  ownerEmail,
  wide = false,
}: {
  items: Integration[];
  ownerEmail: string | null;
  wide?: boolean;
}) {
  return (
    <>
      <View style={styles.connectionsIntro}>
        <View style={styles.connectionsIntroIcon}>
          <Ionicons name="shield-checkmark-outline" size={18} color={colors.accentDark} />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={styles.connectionsIntroTitle}>Your services, connected securely</Text>
          <Text style={text.muted}>
            Signed in as {ownerEmail ?? 'your account'}. We recommend connecting Google with the same email. Outlook can be a personal or a work account.
          </Text>
        </View>
      </View>
      <View style={[styles.connectionsGrid, wide && styles.connectionsGridWide]}>
        {items.map((item) => (
          <ServiceConnection key={item.service} item={item} ownerEmail={ownerEmail} wide={wide} />
        ))}
      </View>
    </>
  );
}

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function deviceIcon(label: string | null): IconName {
  const l = (label ?? '').toLowerCase();
  return /iphone|android|ios/.test(l) ? 'phone-portrait-outline' : 'laptop-outline';
}

/** Browsers and phones that confirmed a sign-in by email and skip it for 30 days. */
function TrustedDevicesSection() {
  const devices = useTrustedDevices();
  const forget = useForgetDevice();
  const list = devices.data ?? [];

  const remove = (d: TrustedDevice) =>
    confirmAction('Remove this device?', `${d.label ?? 'This device'} will have to confirm by email the next time it signs in with your password. It stays signed in for now.`,
      'Remove', () => forget.mutate(d.id));
  const removeAll = () =>
    confirmAction('Remove all trusted devices?', 'Every browser and phone, including this one, will have to confirm by email at its next password sign-in.',
      'Remove all', () => forget.mutate('all'));

  return (
    <>
      <SectionTitle>Trusted devices</SectionTitle>
      <Card>
        <View style={styles.trustIntro}>
          <View style={styles.trustIcon}><Ionicons name="shield-checkmark-outline" size={20} color={colors.accent} /></View>
          <Text style={[text.muted, { flex: 1 }]}>
            Signing in with your password on a new browser or phone asks you to confirm by email. These devices did that and
            skip it for 30 days.
          </Text>
        </View>
        {devices.isLoading ? (
          <ActivityIndicator color={colors.accent} style={{ paddingVertical: 12 }} />
        ) : devices.isError ? (
          <Text style={styles.error}>{errorMessage(devices.error)}</Text>
        ) : list.length === 0 ? (
          <Text style={[text.muted, { paddingVertical: 10 }]}>No trusted devices yet. The next password sign-in will ask for email confirmation.</Text>
        ) : (
          list.map((d, i) => (
            <Row key={d.id} last={i === list.length - 1}>
              <Ionicons name={deviceIcon(d.label)} size={20} color={colors.fg} />
              <View style={{ flex: 1 }}>
                <View style={styles.trustName}>
                  <Text style={text.strong}>{d.label ?? 'Unnamed device'}</Text>
                  {d.this_device && <View style={styles.thisDevice}><Text style={styles.thisDeviceText}>This device</Text></View>}
                </View>
                <Text style={text.muted}>Last used {shortDate(d.last_used_at)} · trusted until {shortDate(d.expires_at)}</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${d.label ?? 'device'}`}
                disabled={forget.isPending} onPress={() => remove(d)} style={styles.trustRemove}>
                <Text style={styles.trustRemoveText}>Remove</Text>
              </Pressable>
            </Row>
          ))
        )}
      </Card>
      {list.length > 1 && (
        <View style={{ flexDirection: 'row' }}>
          <Button label="Remove all" variant="secondary" icon="close-circle-outline" disabled={forget.isPending} onPress={removeAll} />
        </View>
      )}
    </>
  );
}

function SecuritySection() {
  const account = useAccount();
  const signOutEverywhere = useAuth((s) => s.signOutEverywhere);
  const user = useAuth((s) => s.user);
  const [error, setError] = useState<string | null>(null);

  const confirmSignOutAll = () => {
    const go = () => signOutEverywhere().catch((e) => setError(errorMessage(e)));
    const message = 'Every device signed in to your account, including this one, is signed out.';
    if (Platform.OS === 'web') {
      if (globalThis.confirm?.(`Sign out everywhere?\n\n${message}`)) go();
      return;
    }
    Alert.alert('Sign out everywhere?', message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out everywhere', style: 'destructive', onPress: go },
    ]);
  };

  return (
    <>
      <SectionTitle>Security</SectionTitle>
      <Card>
        {account.data?.has_password && (
          <Row onPress={go('/account/password')}>
            <Ionicons name="key-outline" size={20} color={colors.fg} />
            <Text style={[text.strong, { flex: 1 }]}>Change password</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Row>
        )}
        <Row onPress={go('/account/two-step')}>
          <Ionicons name="shield-checkmark-outline" size={20} color={colors.fg} />
          <View style={{ flex: 1 }}>
            <Text style={text.strong}>Two-step sign-in</Text>
            <Text style={text.muted}>
              {user?.mfa_enabled ? 'On: an authenticator app code is asked at sign-in' : user?.mfa_required ? 'Required: set it up now' : 'Off: add an authenticator app for extra safety'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        </Row>
        <Row last onPress={confirmSignOutAll}>
          <Ionicons name="phone-portrait-outline" size={20} color={colors.fg} />
          <Text style={[text.strong, { flex: 1 }]}>Sign out of all devices</Text>
        </Row>
      </Card>
      {error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
      {account.data?.has_password && <TrustedDevicesSection />}
    </>
  );
}

function AccountSection() {
  const account = useAccount();
  const exportData = useEmailExport();
  return (
    <>
      <SectionTitle>Account</SectionTitle>
      <Card>
        <Row onPress={exportData.isPending ? undefined : () => exportData.mutate()}>
          <Ionicons name="download-outline" size={20} color={colors.fg} />
          <View style={{ flex: 1 }}>
            <Text style={text.strong}>Email me a copy of my data</Text>
            <Text style={text.muted}>
              {exportData.isSuccess ? `Sent to ${exportData.data.sent_to}` : 'A JSON file of everything Personal AI Agent stores about you'}
            </Text>
          </View>
          {exportData.isPending && <ActivityIndicator color={colors.accent} />}
        </Row>
        <Row last onPress={go('/account/delete')}>
          <Ionicons name="trash-outline" size={20} color={colors.danger} />
          <Text style={[text.strong, { flex: 1, color: colors.danger }]}>Delete account</Text>
          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        </Row>
      </Card>
      {exportData.isError && <Text style={styles.error} accessibilityRole="alert">{errorMessage(exportData.error)}</Text>}
      {account.data && (
        <Text style={text.muted}>
          Signed in with {account.data.sign_in_methods.map((m) => (m === 'password' ? 'email and password' : m === 'google' ? 'Google' : 'developer sign-in')).join(' and ')}.
        </Text>
      )}
    </>
  );
}

export default function Settings() {
  // Wide web windows get a section menu; phones and narrow windows keep this layout.
  const { wide } = useResponsive();
  return wide ? <SettingsDesktop /> : <SettingsMobile />;
}

const SECTIONS: { key: string; label: string; icon: IconName }[] = [
  { key: 'profile', label: 'Profile', icon: 'person-circle-outline' },
  { key: 'connections', label: 'Connections', icon: 'link-outline' },
  { key: 'assistant', label: 'Assistant', icon: 'sparkles-outline' },
  { key: 'alerts', label: 'Alerts', icon: 'notifications-outline' },
  { key: 'security', label: 'Security', icon: 'lock-closed-outline' },
  { key: 'account', label: 'Account and privacy', icon: 'shield-checkmark-outline' },
];

function LinkRow({ icon, title, note, onPress, last }: { icon: IconName; title: string; note?: string; onPress: () => void; last?: boolean }) {
  return (
    <Row last={last} onPress={onPress}>
      <Ionicons name={icon} size={20} color={colors.fg} />
      <View style={{ flex: 1 }}>
        <Text style={text.strong}>{title}</Text>
        {note && <Text style={text.muted}>{note}</Text>}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </Row>
  );
}

function SettingsDesktop() {
  const params = useLocalSearchParams<{ section?: string }>();
  const section = SECTIONS.some((x) => x.key === params.section) ? params.section! : 'profile';
  const { user, signOut } = useAuth();
  const integrations = useIntegrations();

  let body;
  if (section === 'profile') {
    body = (
      <Card style={{ padding: 20, flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <View style={[styles.avatar, { width: 64, height: 64, borderRadius: 32 }]}>
          <Text style={[styles.avatarText, { fontSize: 24 }]}>{(user?.display_name ?? user?.email ?? '?').charAt(0).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={text.big}>{user?.display_name ?? 'You'}</Text>
          <Text style={text.muted}>{user?.email}</Text>
        </View>
        <View style={{ width: 160 }}><Button label="Edit profile" variant="secondary" icon="create-outline" onPress={go('/profile')} /></View>
      </Card>
    );
  } else if (section === 'connections') {
    body = integrations.isLoading ? <ActivityIndicator color={colors.accent} />
      : integrations.isError ? <Text style={styles.error}>{errorMessage(integrations.error)}</Text>
      : <ConnectionsList items={integrations.data ?? []} ownerEmail={user?.email ?? null} wide />;
  } else if (section === 'assistant') {
    body = (
      <Card>
        <LinkRow icon="sunny-outline" title="Morning brief" note="Time, sections and a test send" onPress={go('/brief')} />
        <LinkRow last icon="repeat-outline" title="Standing rules" note="Recurring reminders, weather and email watches" onPress={go('/rules')} />
      </Card>
    );
  } else if (section === 'alerts') {
    body = (
      <Card>
        <LinkRow icon="notifications-outline" title="Channels and quiet hours" note="Push, email and WhatsApp, and what goes where" onPress={go('/alerts')} />
        <LinkRow last icon="shield-checkmark-outline" title="Approvals" note="Actions waiting for your OK" onPress={go('/approvals')} />
      </Card>
    );
  } else if (section === 'security') {
    body = <SecuritySection />;
  } else {
    body = (
      <>
        <SecuritySection />
      <AccountSection />
        <View style={{ flexDirection: 'row', marginTop: 4 }}>
          <View style={{ width: 200 }}><Button label="Sign out" variant="secondary" icon="log-out-outline" onPress={signOut} /></View>
        </View>
      </>
    );
  }

  return (
    <Screen title="Settings">
      <VerifyEmailBanner />
      <View style={styles.deskLayout}>
        <View style={styles.deskSide} accessibilityRole="tablist">
          {SECTIONS.map((x) => {
            const active = x.key === section;
            return (
              <Pressable key={x.key} accessibilityRole="tab" accessibilityState={{ selected: active }}
                onPress={() => router.setParams({ section: x.key })}
                style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.deskItem, active && styles.deskActive, hovered && !active && styles.deskHover]}>
                <Ionicons name={x.icon} size={19} color={active ? colors.accentDark : colors.body} />
                <Text style={[styles.deskText, active && { color: colors.fg, fontWeight: '600' }]}>{x.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.deskMain}>
          <Text style={styles.deskTitle}>{SECTIONS.find((x) => x.key === section)?.label}</Text>
          {body}
        </View>
      </View>
    </Screen>
  );
}

function SettingsMobile() {
  const { user, signOut } = useAuth();
  const integrations = useIntegrations();

  return (
    <Screen width="form" back title="Settings">
      <VerifyEmailBanner />
      <Card>
        <Row last>
          <View style={styles.avatar}><Text style={styles.avatarText}>{(user?.display_name ?? user?.email ?? '?').charAt(0).toUpperCase()}</Text></View>
          <View style={{ flex: 1 }}>
            <Text style={text.strong}>{user?.display_name ?? 'You'}</Text>
            <Text style={text.muted}>{user?.email}</Text>
          </View>
        </Row>
      </Card>

      <SectionTitle>Connections</SectionTitle>
      {integrations.isLoading ? (
        <ActivityIndicator color={colors.accent} />
      ) : integrations.isError ? (
        <Text style={styles.error}>{errorMessage(integrations.error)}</Text>
      ) : (
        <ConnectionsList items={integrations.data ?? []} ownerEmail={user?.email ?? null} />
      )}

      <SectionTitle>Assistant</SectionTitle>
      <Card>
        <Row onPress={go('/brief')}>
          <Ionicons name="sunny-outline" size={20} color={colors.fg} />
          <Text style={[text.strong, { flex: 1 }]}>Morning brief</Text>
          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        </Row>
        <Row last onPress={go('/rules')}>
          <Ionicons name="repeat-outline" size={20} color={colors.fg} />
          <Text style={[text.strong, { flex: 1 }]}>Standing rules</Text>
          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        </Row>
      </Card>

      <SectionTitle>Alerts</SectionTitle>
      <Card>
        <Row last onPress={go('/alerts')}>
          <Ionicons name="notifications-outline" size={20} color={colors.fg} />
          <Text style={[text.strong, { flex: 1 }]}>Channels and quiet hours</Text>
          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        </Row>
      </Card>

      <AccountSection />

      <View style={{ flexDirection: 'row', marginTop: 8 }}>
        <Button label="Sign out" variant="secondary" icon="log-out-outline" onPress={signOut} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  connectionsIntro: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 2 },
  connectionsIntroIcon: { width: 38, height: 38, borderRadius: 13, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  connectionsIntroTitle: { fontSize: 13, fontWeight: '600', color: colors.fg },
  connectionsGrid: { gap: 14 },
  connectionsGridWide: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch' },
  connectionCard: { padding: 18, gap: 14, borderColor: colors.line },
  connectionCardWide: { width: '48%', minWidth: 290, flexGrow: 1 },
  connectionTop: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  serviceIcon: { width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  connectionTitle: { flex: 1, gap: 3 },
  connectionName: { fontSize: 15, fontWeight: '700', color: colors.fg },
  connectionProvider: { fontSize: 11, color: colors.muted },
  statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 99 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusText: { fontSize: 11, fontWeight: '600' },
  connectionDescription: { fontSize: 13, lineHeight: 20, color: colors.body, minHeight: 42 },
  accountIdentity: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 10, borderRadius: 12 },
  accountMismatch: { backgroundColor: colors.warnSoft },
  accountLabel: { fontSize: 11, fontWeight: '600', flexShrink: 1 },
  accountDetail: { fontSize: 11, lineHeight: 16, color: colors.muted },
  accessNote: { flexDirection: 'row', alignItems: 'center', gap: 7, padding: 10, borderRadius: 12, backgroundColor: colors.bg },
  accessText: { fontSize: 11, fontWeight: '600', flexShrink: 1 },
  connectionMessage: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 10, borderRadius: 12 },
  connectionSuccess: { backgroundColor: colors.accentSoft },
  connectionError: { backgroundColor: colors.dangerSoft },
  connectionMessageText: { flex: 1, fontSize: 12, lineHeight: 17 },
  connectionActions: { flexDirection: 'row', gap: 8 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontWeight: '700', fontSize: 17 },
  error: { color: colors.danger, fontSize: 12 },
  trustIntro: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  trustIcon: { width: 38, height: 38, borderRadius: 13, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  trustName: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  thisDevice: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, backgroundColor: colors.accentSoft },
  thisDeviceText: { fontSize: 11, fontWeight: '700', color: colors.accentDark },
  trustRemove: { minHeight: 40, paddingHorizontal: 12, borderRadius: 10, justifyContent: 'center', backgroundColor: colors.lineSoft },
  trustRemoveText: { fontSize: 13, fontWeight: '600', color: colors.danger },
  deskLayout: { flexDirection: 'row', gap: 28, alignItems: 'flex-start' },
  deskSide: { width: 230, gap: 4 },
  deskItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderRadius: radius.md },
  deskActive: { backgroundColor: colors.surface },
  deskHover: { backgroundColor: 'rgba(255,255,255,0.55)' },
  deskText: { fontSize: 14, color: colors.body },
  deskMain: { flex: 1, maxWidth: 720, gap: 14 },
  deskTitle: { fontSize: 20, fontWeight: '600', color: colors.fg, letterSpacing: -0.3 },
});
