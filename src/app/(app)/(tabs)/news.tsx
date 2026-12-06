import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { PageTop, Pager, usePaged } from '@/components/pager';
import { Card, Pill, Screen, SectionTitle, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import { useResponsive } from '@/core/responsive';
import {
  formatAgo,
  useNewsFeed,
  useNewsPrefs,
  useNewsTopics,
  useDownloadNews,
  useRefreshNews,
  useUpdateNewsPrefs,
  type NewsPrefs,
  type NewsStory,
} from '@/core/queries';
import { AGENTS, colors } from '@/core/theme';

const BROWN = AGENTS.news.color;
const DIGEST_TIMES = ['06:30:00', '07:00:00', '08:00:00', '18:00:00'];

const words = (s: string) => s.split(',').map((w) => w.trim()).filter(Boolean);

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress}
      style={[styles.chip, active && { backgroundColor: BROWN, borderColor: BROWN }]}>
      <Text style={[styles.chipText, active && { color: '#fff' }]}>{label}</Text>
    </Pressable>
  );
}

function Interests({ prefs, topics, onClose }: { prefs: NewsPrefs; topics: { key: string; label: string }[]; onClose: () => void }) {
  const update = useUpdateNewsPrefs();
  const [keywords, setKeywords] = useState(prefs.keywords.join(', '));
  const [muted, setMuted] = useState(prefs.muted.join(', '));
  // The website has no onEndEditing: save when the field loses focus or Enter is pressed,
  // and only if the words changed.
  const saveWords = (field: 'keywords' | 'muted', value: string) => {
    const next = words(value);
    if (next.join('|') !== prefs[field].join('|')) update.mutate({ [field]: next });
  };
  const toggleTopic = (key: string) =>
    update.mutate({ topics: prefs.topics.includes(key) ? prefs.topics.filter((t) => t !== key) : [...prefs.topics, key] });

  return (
    <Card style={{ padding: 14, gap: 10 }}>
      <View style={styles.between}>
        <Text style={text.strong}>Your interests</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close interests" onPress={onClose} hitSlop={10}>
          <Ionicons name="close" size={22} color={colors.fg} />
        </Pressable>
      </View>
      <Text style={text.muted}>Topics</Text>
      <View style={styles.wrap}>
        {topics.map((t) => <Chip key={t.key} label={t.label} active={prefs.topics.includes(t.key)} onPress={() => toggleTopic(t.key)} />)}
      </View>
      <Text style={text.muted}>Keywords to follow (comma separated)</Text>
      <TextInput value={keywords} onChangeText={setKeywords} onBlur={() => saveWords('keywords', keywords)} onSubmitEditing={() => saveWords('keywords', keywords)}
        placeholder="e.g. Leeds, electric cars" placeholderTextColor={colors.muted} style={styles.input} accessibilityLabel="Keywords to follow" />
      <Text style={text.muted}>Hide stories mentioning</Text>
      <TextInput value={muted} onChangeText={setMuted} onBlur={() => saveWords('muted', muted)} onSubmitEditing={() => saveWords('muted', muted)}
        placeholder="e.g. celebrity" placeholderTextColor={colors.muted} style={styles.input} accessibilityLabel="Words to hide" />
      <View style={styles.between}>
        <Text style={text.strong}>Daily digest</Text>
        <Switch accessibilityLabel="Daily digest" value={prefs.digest_enabled} trackColor={{ true: colors.accent }}
          onValueChange={(v) => update.mutate({ digest_enabled: v })} />
      </View>
      {prefs.digest_enabled && (
        <View style={styles.wrap}>
          {DIGEST_TIMES.map((t) => (
            <Chip key={t} label={t.slice(0, 5)} active={prefs.digest_time === t} onPress={() => update.mutate({ digest_time: t })} />
          ))}
        </View>
      )}
      <Text style={text.muted}>The digest goes out on your News channel (Alerts → What goes where).</Text>
      {update.isError && <Text style={styles.error}>{errorMessage(update.error)}</Text>}
    </Card>
  );
}

function timeLabel(iso: string) {
  const d = new Date(iso);
  return `${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · ${formatAgo(iso)}`;
}

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
}

/** Stories are newest first; split them into Today, Yesterday, … */
function byDay(stories: NewsStory[]) {
  const groups: { label: string; stories: NewsStory[] }[] = [];
  for (const s of stories) {
    const label = dayLabel(s.published_at);
    if (groups.at(-1)?.label !== label) groups.push({ label, stories: [] });
    groups.at(-1)!.stories.push(s);
  }
  return groups;
}


const openStory = (url: string) => WebBrowser.openBrowserAsync(url);

function StoryCard({ story, wide }: { story: NewsStory; wide: boolean }) {
  const topicLabel = story.topic.charAt(0).toUpperCase() + story.topic.slice(1);
  const [main, ...more] = story.sources;
  const [imageOk, setImageOk] = useState(true);
  const image = story.image_url && imageOk ? (
    <Image source={{ uri: story.image_url }} onError={() => setImageOk(false)} accessibilityIgnoresInvertColors
      style={wide ? styles.thumb : styles.cover} resizeMode="cover" />
  ) : null;
  if (!main) return null; // nothing to open: a story without a source isn't shown
  return (
    <Card style={wide ? styles.storyCol : undefined}>
      <Pressable accessibilityRole="link" accessibilityLabel={`${story.title}. Read on ${main.name}`} onPress={() => openStory(main.url)}
        style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.story, wide && styles.storyWide, hovered && styles.storyHover]}>
        {!wide && image}
        <View style={{ flex: 1, gap: wide ? 5 : 8, minWidth: 0 }}>
          <Text style={styles.meta}>
            <Text style={[styles.category, { color: BROWN }]}>{topicLabel}</Text>
            {'  ·  '}{timeLabel(story.published_at)}
          </Text>
          <Text style={[styles.title, wide && styles.titleWide]} numberOfLines={wide ? 3 : undefined}>{story.title}</Text>
          {!!story.summary && <Text style={styles.summary} numberOfLines={wide ? 2 : 4}>{story.summary}</Text>}
          {story.reason && <View style={{ flexDirection: 'row' }}><Pill label={story.reason} color={colors.accentDark} bg={colors.accentSoft} /></View>}
          <View style={styles.readRow}>
            <Text style={styles.readText}>Read full story on {main.name}</Text>
            <Ionicons name="open-outline" size={15} color={colors.accentDark} />
          </View>
        </View>
        {wide && image}
      </Pressable>
      {more.length > 0 && (
        <View style={[styles.sources, wide && styles.sourcesWide]}>
          <Text style={text.muted}>Also reported by</Text>
          {more.map((s) => (
            <Pressable key={s.url} accessibilityRole="link" accessibilityLabel={`Read on ${s.name}`}
              onPress={() => openStory(s.url)} style={styles.source}>
              <Text style={styles.sourceText}>{s.name}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </Card>
  );
}

export default function News() {
  const { wide } = useResponsive();
  const [topic, setTopic] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const topics = useNewsTopics();
  const prefs = useNewsPrefs();
  const feed = useNewsFeed(topic);
  const refresh = useRefreshNews();
  const download = useDownloadNews();
  const all = feed.data ?? [];
  // Long feeds come in pages of 20, so the page doesn't run on forever.
  const paged = usePaged(all, undefined, topic);
  const stories = paged.shown;

  return (
    <Screen
      title="News"
      subtitle={prefs.data?.digest_enabled ? `Digest daily at ${prefs.data.digest_time.slice(0, 5)}` : 'News Agent'}
      right={
        <View style={{ flexDirection: 'row', gap: 4 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Check for new stories" disabled={refresh.isPending}
            accessibilityState={{ busy: refresh.isPending }} onPress={() => refresh.mutate()} style={styles.iconBtn}>
            {refresh.isPending ? <ActivityIndicator color={BROWN} /> : <Ionicons name="refresh" size={22} color={colors.fg} />}
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={topic ? 'Download these stories as a PDF' : 'Download your news as a PDF'}
            disabled={download.isPending} accessibilityState={{ busy: download.isPending }}
            onPress={() => download.mutate(topic)} style={styles.iconBtn}>
            {download.isPending ? <ActivityIndicator color={BROWN} /> : <Ionicons name="download-outline" size={22} color={colors.fg} />}
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Your interests" onPress={() => setEditing((v) => !v)} style={styles.iconBtn}>
            <Ionicons name="options-outline" size={22} color={colors.fg} />
          </Pressable>
        </View>
      }
    >
      {download.isError && <Text style={styles.downloadError}>Couldn’t make the PDF: {errorMessage(download.error)}</Text>}
      {editing && prefs.data && topics.data && (
        <Interests prefs={prefs.data} topics={topics.data} onClose={() => setEditing(false)} />
      )}

      <View style={[styles.feedLayout, wide && styles.feedLayoutWide]}>
        {wide && (
          <View style={styles.topicRail}>
            <Text style={styles.railTitle}>Topics</Text>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: topic === null }} onPress={() => { setTopic(null); }}
              style={[styles.topicItem, topic === null && styles.topicActive]}>
              <Text style={[styles.topicText, topic === null && styles.topicTextActive]}>For you</Text>
              {topic === null && <Text style={styles.topicCount}>{all.length}</Text>}
            </Pressable>
            {(topics.data ?? []).map((t) => (
              <Pressable key={t.key} accessibilityRole="button" accessibilityState={{ selected: topic === t.key }} onPress={() => { setTopic(t.key); }}
                style={[styles.topicItem, topic === t.key && styles.topicActive]}>
                <Text style={[styles.topicText, topic === t.key && styles.topicTextActive]}>{t.label}</Text>
              </Pressable>
            ))}
          </View>
        )}

        <View style={[styles.feedContent, wide && styles.feedContentWide]}>
          {!wide && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              <Chip label="For you" active={topic === null} onPress={() => { setTopic(null); }} />
              {(topics.data ?? []).map((t) => <Chip key={t.key} label={t.label} active={topic === t.key} onPress={() => { setTopic(t.key); }} />)}
            </ScrollView>
          )}

          {feed.isLoading ? (
            <ActivityIndicator color={BROWN} />
          ) : feed.isError ? (
            <Text style={styles.error}>{errorMessage(feed.error)}</Text>
          ) : !all.length ? (
            <Card style={{ padding: 16, gap: 8 }}>
              <Text style={text.strong}>No stories right now</Text>
              <Text style={text.body}>Nothing matches your interests at the moment, or the news feeds didn’t answer. Tap refresh to try again.</Text>
            </Card>
          ) : (
            <>
              <PageTop paged={paged} />
              <Text style={text.muted}>
                Newest first · {all.length} stories · updated {formatAgo(new Date(feed.dataUpdatedAt).toISOString())}
              </Text>
              {byDay(stories).map((g) => (
                <View key={g.label} style={{ gap: 10 }}>
                  <SectionTitle>{g.label}</SectionTitle>
                  <View style={wide ? styles.grid : styles.list}>
                    {g.stories.map((s) => <StoryCard key={s.id} story={s} wide={wide} />)}
                  </View>
                </View>
              ))}
              <Pager paged={paged} noun="stories" style={{ paddingHorizontal: 0 }} />
            </>
          )}
          <Text style={text.muted}>
            Personal AI Agent summarises each story from the linked sources and merges duplicate reports. Tap a story to read the original.
          </Text>
        </View>
      </View>

    </Screen>
  );
}

const styles = StyleSheet.create({
  feedLayout: { gap: 14 },
  feedLayoutWide: { flexDirection: 'row', alignItems: 'flex-start', gap: 22 },
  topicRail: { width: 210, gap: 4, padding: 12, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.56)' },
  railTitle: { fontSize: 11, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.7, paddingHorizontal: 10, paddingVertical: 8 },
  topicItem: { minHeight: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, borderRadius: 10 },
  topicActive: { backgroundColor: colors.surface },
  topicText: { fontSize: 13, color: colors.body },
  topicTextActive: { color: colors.fg, fontWeight: '600' },
  topicCount: { fontSize: 11, color: colors.muted },
  feedContent: { gap: 12 },
  list: { gap: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  storyCol: { flexBasis: 380, flexGrow: 1, maxWidth: '100%' },
  titleWide: { fontSize: 14, lineHeight: 19 },
  sourcesWide: { paddingHorizontal: 14, paddingBottom: 10, marginTop: -2 },
  more: { alignSelf: 'center', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 99, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  moreText: { fontSize: 13, fontWeight: '600', color: colors.fg },
  feedContentWide: { flex: 1, minWidth: 0 },
  story: { padding: 16, gap: 12, borderRadius: 18 },
  storyWide: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, flex: 1 },
  storyHover: { backgroundColor: '#fbfaf8' },
  thumb: { width: 96, height: 72, borderRadius: 12, backgroundColor: colors.lineSoft },
  cover: { width: '100%', height: 180, borderRadius: 12, backgroundColor: colors.lineSoft },
  meta: { fontSize: 11, color: colors.muted },
  title: { fontSize: 16, fontWeight: '700', color: colors.fg, lineHeight: 22 },
  summary: { fontSize: 14, color: colors.body, lineHeight: 21 },
  readRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  readText: { fontSize: 12, fontWeight: '600', color: colors.accentDark },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  downloadError: { color: colors.danger, fontSize: 13 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 36, paddingHorizontal: 12, borderRadius: 99, justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.fg },
  input: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 12, fontSize: 13, color: colors.fg, backgroundColor: colors.bg },
  category: { fontSize: 11, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase' },
  sources: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center', paddingHorizontal: 16, paddingBottom: 14, marginTop: -4 },
  source: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
  sourceText: { fontSize: 11, fontWeight: '600', color: colors.accentDark },
  error: { color: colors.danger, fontSize: 12 },
});
