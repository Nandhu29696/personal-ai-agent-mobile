import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Box, EmptyState, whenTime } from '@/components/admin/shared';
import { TextField } from '@/components/fields';
import { Button, Pill, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import { confirmAction } from '@/core/confirm';
import { useAdminAnnouncements, useDeleteAnnouncement, usePostAnnouncement } from '@/core/queries';
import { toast } from '@/core/toast';
import { colors, radius } from '@/core/theme';

const LENGTHS = [{ days: 1, label: '1 day' }, { days: 7, label: '1 week' }, { days: 30, label: '30 days' }];

/** Admin → Announcements: a message every signed-in person sees once, as a pop-up. */
export function AnnouncementsSection() {
  const list = useAdminAnnouncements();
  const post = usePostAnnouncement();
  const remove = useDeleteAnnouncement();
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [level, setLevel] = useState<'info' | 'warning'>('info');
  const [days, setDays] = useState(7);

  const send = () => {
    if (!title.trim() || !message.trim()) return toast.error('Add a title and a message');
    post.mutate({ title: title.trim(), message: message.trim(), level, days }, {
      onSuccess: () => { setTitle(''); setMessage(''); setLevel('info'); setDays(7); },
    });
  };
  const [now] = useState(() => Date.now());
  const running = (expires: string | null) => !expires || new Date(expires).getTime() > now;

  return (
    <View style={{ gap: 16 }}>
      <Box title="New announcement">
        <View style={{ gap: 12 }}>
          <TextField label="Title" value={title} onChangeText={setTitle} maxLength={120} />
          <TextField label="Message" value={message} onChangeText={setMessage} maxLength={1000} multiline numberOfLines={3}
            style={{ minHeight: 84, paddingTop: 12, textAlignVertical: 'top' }} />
          <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel="Kind">
            {(['info', 'warning'] as const).map((k) => (
              <Pressable key={k} accessibilityRole="radio" aria-checked={level === k} onPress={() => setLevel(k)}
                style={[styles.chip, level === k && styles.chipOn]}>
                <Text style={[styles.chipText, level === k && { color: '#fff' }]}>{k === 'info' ? 'Information' : 'Warning'}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel="Show for">
            {LENGTHS.map((l) => (
              <Pressable key={l.days} accessibilityRole="radio" aria-checked={days === l.days} onPress={() => setDays(l.days)}
                style={[styles.chip, days === l.days && styles.chipOn]}>
                <Text style={[styles.chipText, days === l.days && { color: '#fff' }]}>Show for {l.label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={text.muted}>Everyone who is signed in sees it once, as a pop-up, the next time they open the app.</Text>
          <View style={{ flexDirection: 'row' }}>
            <Button label={post.isPending ? 'Posting…' : 'Post announcement'} icon="megaphone-outline" disabled={post.isPending} onPress={send} />
          </View>
        </View>
      </Box>

      <Box title="Announcements">
        {list.isError ? <Text style={styles.error}>{errorMessage(list.error)}</Text>
          : !list.data?.length ? <EmptyState message="No announcements yet." />
          : list.data.map((a) => (
            <View key={a.id} style={styles.item}>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={styles.row}>
                  <Text style={text.strong}>{a.title}</Text>
                  {a.level === 'warning' && <Pill label="Warning" color={colors.warn} bg={colors.warnSoft} />}
                  <Pill label={running(a.expires_at) ? 'Running' : 'Ended'} color={running(a.expires_at) ? colors.accentDark : colors.muted}
                    bg={running(a.expires_at) ? colors.accentSoft : colors.chip} />
                </View>
                <Text style={text.body}>{a.message}</Text>
                <Text style={text.muted}>Posted {whenTime(a.created_at)}{a.expires_at ? ` · until ${whenTime(a.expires_at)}` : ''}</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${a.title}`} disabled={remove.isPending}
                onPress={() => confirmAction('Remove this announcement?', 'People who haven’t seen it yet won’t.', 'Remove', () => remove.mutate(a.id))}
                style={styles.remove}>
                <Text style={styles.removeText}>Remove</Text>
              </Pressable>
            </View>
          ))}
      </Box>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.fg },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.lineSoft },
  remove: { minHeight: 36, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: colors.dangerSoft, alignItems: 'center', justifyContent: 'center' },
  removeText: { fontSize: 12, fontWeight: '600', color: colors.danger },
  error: { color: colors.danger, fontSize: 13 },
});
