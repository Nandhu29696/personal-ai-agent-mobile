import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, Card, LoadError, Pill, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import {
  useAdminSettings, useResetAdminSetting, useSaveAdminSettings, type AdminSetting,
} from '@/core/queries';
import { colors, radius } from '@/core/theme';

/** What's typed in a field, if it's an allowed whole number; else why not. */
function parse(s: AdminSetting, typed: string): { value: number } | { error: string } {
  if (!/^\d+$/.test(typed.trim())) return { error: 'Enter a whole number' };
  const value = Number(typed.trim());
  if (value < s.min || value > s.max) return { error: `Choose ${s.min} to ${s.max} ${s.unit}` };
  return { value };
}

function SettingRow({ s, typed, onType, onReset, resetting }: {
  s: AdminSetting;
  typed: string | undefined;
  onType: (v: string) => void;
  onReset: () => void;
  resetting: boolean;
}) {
  const shown = typed ?? String(s.value);
  const check = typed === undefined ? null : parse(s, typed);
  const error = check && 'error' in check ? check.error : null;
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, gap: 3, minWidth: 220 }}>
        <View style={styles.titleLine}>
          <Text style={text.strong}>{s.label}</Text>
          {s.overridden && <Pill label="Changed here" color={colors.warn} bg={colors.warnSoft} />}
        </View>
        <Text style={text.muted}>{s.help}</Text>
        <Text style={styles.env}>
          .env {s.env_name} = {s.default}{s.overridden && s.updated_at ? ` · changed ${new Date(s.updated_at).toLocaleString()}` : ''}
        </Text>
      </View>
      <View style={{ gap: 4, alignItems: 'flex-end' }}>
        <View style={styles.inputLine}>
          {s.min === 0 && s.max === 1 ? (
            // An on/off setting: a switch instead of typing 0 or 1.
            <Pressable accessibilityRole="switch" accessibilityState={{ checked: shown === '1' }}
              accessibilityLabel={s.label} onPress={() => onType(shown === '1' ? '0' : '1')}
              style={[styles.track, shown === '1' && styles.trackOn]}>
              <View style={[styles.knob, shown === '1' && styles.knobOn]} />
            </Pressable>
          ) : (
            <>
              <TextInput value={shown} onChangeText={onType} inputMode="numeric" keyboardType="number-pad"
                accessibilityLabel={`${s.label} (${s.unit})`} style={[styles.input, error && styles.inputError]} />
              <Text style={text.muted}>{s.unit}</Text>
            </>
          )}
        </View>
        {error && <Text style={styles.error}>{error}</Text>}
        {s.overridden && typed === undefined && (
          <Pressable accessibilityRole="button" accessibilityLabel={`Use the .env value for ${s.label}`}
            disabled={resetting} onPress={onReset} hitSlop={6}>
            <Text style={styles.link}>Use .env value ({s.default})</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

/** Server settings an admin can change without editing .env or restarting. */
export function SettingsSection() {
  const settings = useAdminSettings();
  const save = useSaveAdminSettings();
  const reset = useResetAdminSetting();
  const [typed, setTyped] = useState<Record<string, string>>({});

  if (settings.isLoading) return <ActivityIndicator color={colors.accent} />;
  if (settings.isError) return <LoadError what="the settings" error={settings.error} onRetry={() => void settings.refetch()} />;
  const all = (settings.data ?? []).flatMap((g) => g.settings);
  const edits = all.filter((s) => typed[s.key] !== undefined && typed[s.key].trim() !== String(s.value));
  const checks = edits.map((s) => [s, parse(s, typed[s.key])] as const);
  const valid = checks.every(([, c]) => 'value' in c);

  const onSave = () => {
    const values = Object.fromEntries(checks.flatMap(([s, c]) => ('value' in c ? [[s.key, c.value]] : [])));
    save.mutate(values, { onSuccess: () => setTyped({}) });
  };

  return (
    <View style={{ gap: 14 }}>
      <Card style={styles.intro}>
        <Text style={text.body}>
          These take effect within about half a minute, on the website, the apps and the worker. No restart is needed.
          Anything not changed here uses the server’s .env value. Secrets and addresses stay in .env.
        </Text>
      </Card>
      {(settings.data ?? []).map((group) => (
        <Card key={group.key} style={styles.group}>
          <Text style={styles.groupTitle}>{group.title}</Text>
          {group.settings.map((s, i) => (
            <View key={s.key} style={i > 0 && styles.divider}>
              <SettingRow s={s} typed={typed[s.key]} resetting={reset.isPending}
                onType={(v) => setTyped((t) => ({ ...t, [s.key]: v }))}
                onReset={() => reset.mutate(s.key)} />
            </View>
          ))}
        </Card>
      ))}
      {save.isError && <Text style={styles.error}>{errorMessage(save.error)}</Text>}
      <View style={styles.actions}>
        <Button label={save.isPending ? 'Saving…' : edits.length ? `Save ${edits.length} change${edits.length === 1 ? '' : 's'}` : 'No changes'}
          icon="save-outline" disabled={!edits.length || !valid || save.isPending} onPress={onSave} />
        {!!Object.keys(typed).length && (
          <Button label="Undo edits" variant="secondary" disabled={save.isPending} onPress={() => setTyped({})} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: { width: 48, height: 28, borderRadius: 14, backgroundColor: colors.line, padding: 3, justifyContent: 'center' },
  trackOn: { backgroundColor: colors.accent },
  knob: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff' },
  knobOn: { alignSelf: 'flex-end' },
  intro: { padding: 14 },
  group: { padding: 16, gap: 4 },
  groupTitle: { fontSize: 15, fontWeight: '700', color: colors.fg, marginBottom: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingVertical: 12, alignItems: 'flex-start' },
  divider: { borderTopWidth: 1, borderTopColor: colors.lineSoft },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  env: { fontSize: 11, color: colors.muted, fontFamily: 'monospace' },
  inputLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    width: 90, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: 10, paddingVertical: 8,
    fontSize: 15, color: colors.fg, backgroundColor: colors.surface, textAlign: 'right',
  },
  inputError: { borderColor: colors.danger },
  error: { color: colors.danger, fontSize: 12 },
  link: { color: colors.accentDark, fontSize: 12, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
});
