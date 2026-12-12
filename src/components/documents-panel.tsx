import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { TextField } from '@/components/fields';
import { FormModal } from '@/components/form-modal';
import { Button, Card, Pill, SectionTitle, text } from '@/components/ui';
import { errorMessage } from '@/core/api';
import { confirmAction } from '@/core/confirm';
import { pickFile, type PickedFile } from '@/core/pick-file';
import {
  downloadDocument,
  useDeleteDocument,
  useDocumentSettings,
  useDocuments,
  useSaveDocumentSettings,
  useUploadDocument,
  type DocCategory,
  type UserDocument,
} from '@/core/queries';
import { toast } from '@/core/toast';
import { colors, radius } from '@/core/theme';

type Icon = React.ComponentProps<typeof Ionicons>['name'];
export const CATEGORIES: { key: DocCategory; label: string; icon: Icon; hint: string }[] = [
  { key: 'health', label: 'Medical', icon: 'heart-outline', hint: 'Lab results, prescriptions, scans, insurance' },
  { key: 'travel', label: 'Travel', icon: 'airplane-outline', hint: 'Flights, hotels, tickets, invoices' },
  { key: 'personal', label: 'Personal', icon: 'person-outline', hint: 'IDs, passports, contracts, letters' },
  { key: 'other', label: 'Other', icon: 'document-outline', hint: 'Anything else' },
];
/** What a document is, per kind. The choice goes in front of the title, so it can be searched. */
export const KINDS: Record<DocCategory, string[]> = {
  health: ['Lab report', 'Prescription', 'Scan or X-ray', 'Insurance'],
  travel: ['Flight', 'Hotel', 'Ticket', 'Invoice'],
  personal: ['ID or passport', 'Contract', 'Insurance', 'Letter'],
  other: [],
};
export const label = (c: DocCategory) => CATEGORIES.find((x) => x.key === c)?.label ?? c;
export const isCategory = (v: unknown): v is DocCategory => CATEGORIES.some((c) => c.key === v);

const size = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const added = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const stem = (name: string) => name.replace(/\.[^.]+$/, '');

/** The popup: pick what it is, an optional title and the file, then upload. `locked` fixes the kind. */
export function AddDocument({ initial, locked, onClose }: { initial: DocCategory; locked?: boolean; onClose: () => void }) {
  const upload = useUploadDocument();
  const [category, setCategory] = useState<DocCategory>(initial);
  const [kind, setKind] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<PickedFile | null>(null);
  const kinds = KINDS[category];

  const choose = async () => {
    try {
      const picked = await pickFile();
      if (picked) setFile(picked);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const send = () => {
    if (!file) return;
    const name = title.trim() || (kind ? stem(file.name) : '');
    upload.mutate({ file, category, title: kind ? `${kind} – ${name}` : name }, { onSuccess: onClose });
  };

  return (
    <FormModal visible title={locked ? `Add a ${label(category).toLowerCase()} document` : 'Add a document'} onClose={onClose}>
      <Text style={text.muted}>PDF, Word (.docx), text files or photos (PNG, JPG), up to 10 MB. Scans and photos are read on our server, so they can be searched too.</Text>
      {!locked && (
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Kind of document">
          {CATEGORIES.map((c) => (
            <Pressable key={c.key} accessibilityRole="radio" aria-checked={category === c.key}
              onPress={() => { setCategory(c.key); setKind(null); }}
              style={[styles.chip, category === c.key && styles.chipOn]}>
              <Ionicons name={c.icon} size={15} color={category === c.key ? '#fff' : colors.body} />
              <Text style={[styles.chipText, category === c.key && { color: '#fff' }]}>{c.label}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <Text style={text.muted}>{CATEGORIES.find((c) => c.key === category)?.hint}</Text>
      {kinds.length > 0 && (
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="What is it">
          {kinds.map((k) => (
            <Pressable key={k} accessibilityRole="radio" aria-checked={kind === k} onPress={() => setKind(kind === k ? null : k)}
              style={[styles.chip, styles.chipSmall, kind === k && styles.chipOn]}>
              <Text style={[styles.chipText, kind === k && { color: '#fff' }]}>{k}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <TextField label="Title (optional)" value={title} onChangeText={setTitle} maxLength={180} />
      <Pressable accessibilityRole="button" accessibilityLabel={file ? `Chosen file: ${file.name}. Choose a different file` : 'Choose a file'}
        onPress={choose} style={styles.drop}>
        <Ionicons name={file ? 'document-text-outline' : 'cloud-upload-outline'} size={22} color={colors.accentDark} />
        <View style={{ flex: 1 }}>
          <Text style={text.strong} numberOfLines={1}>{file ? file.name : 'Choose a file'}</Text>
          {!!file?.size && <Text style={text.muted}>{size(file.size)}</Text>}
        </View>
      </Pressable>
      {upload.isError && <Text style={styles.error} accessibilityRole="alert">{errorMessage(upload.error)}</Text>}
      <Button label={upload.isPending ? 'Uploading…' : 'Upload'} icon="arrow-up" disabled={!file || upload.isPending} onPress={send} />
    </FormModal>
  );
}

export function DocumentRow({ doc, last, showKind }: { doc: UserDocument; last: boolean; showKind?: boolean }) {
  const remove = useDeleteDocument();
  const ready = doc.status === 'ready';
  return (
    <View style={[styles.row, !last && styles.divider]}>
      <View style={styles.rowIcon}><Ionicons name="document-text-outline" size={20} color={colors.accentDark} /></View>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <Text style={text.strong} numberOfLines={2}>{doc.title}</Text>
        <Text style={text.muted} numberOfLines={1}>{doc.filename} · {size(doc.size_bytes)} · {added(doc.created_at)}{doc.pages ? ` · ${doc.pages} ${doc.pages === 1 ? 'page' : 'pages'}` : ''}</Text>
        {doc.status === 'failed' && <Text style={styles.error}>{doc.error ?? 'This file can’t be read.'} It’s kept, but the assistant can’t use it.</Text>}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 6 }}>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {showKind && <Pill label={label(doc.category)} />}
          {ready ? <Pill label="Searchable" /> : <Pill label={doc.status === 'failed' ? 'Not readable' : 'Reading…'} color={colors.warn} bg={colors.warnSoft} />}
        </View>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          {Platform.OS === 'web' && (
            <Pressable accessibilityRole="button" accessibilityLabel={`Download ${doc.title}`} hitSlop={6} style={styles.icon}
              onPress={() => downloadDocument(doc).catch((e) => toast.error(errorMessage(e)))}>
              <Ionicons name="download-outline" size={19} color={colors.body} />
            </Pressable>
          )}
          <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${doc.title}`} hitSlop={6} disabled={remove.isPending} style={styles.icon}
            onPress={() => confirmAction('Delete this document?', `“${doc.title}” and the text read from it are removed for good.`, 'Delete', () => remove.mutate(doc.id))}>
            <Ionicons name="trash-outline" size={19} color={colors.danger} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

/** The switch for one kind: may the assistant read these documents when answering in the chat? */
export function AccessSwitch({ category }: { category: DocCategory }) {
  const settings = useDocumentSettings();
  const save = useSaveDocumentSettings();
  const on = settings.data;
  if (!on) return settings.isLoading ? <ActivityIndicator color={colors.accent} /> : null;
  return (
    <View style={styles.access}>
      <Text style={[text.muted, { flex: 1 }]}>
        {on[category] ? 'The assistant can read these to answer your questions.' : 'The assistant can’t read these yet.'}
      </Text>
      <Switch accessibilityLabel={`Let the assistant read my ${category} documents`} value={on[category]} disabled={save.isPending}
        trackColor={{ true: colors.accent }} onValueChange={(v) => save.mutate({ ...on, [category]: v })} />
    </View>
  );
}

/**
 * The documents of one kind, for the screen they belong to (Travel, Health, Settings): the newest
 * few, an Add button, and the assistant switch. "All" opens the full list.
 */
export function DocumentsPanel({ category, title, limit = 3 }: { category: DocCategory; title: string; limit?: number }) {
  const docs = useDocuments();
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState(false);
  const mine = (docs.data ?? []).filter((d) => d.category === category);
  const shown = all ? mine : mine.slice(0, limit);
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.head}>
        <SectionTitle>{title}</SectionTitle>
        <Pressable accessibilityRole="button" accessibilityLabel={`Add to ${title}`} onPress={() => setAdding(true)} style={styles.add}>
          <Ionicons name="add" size={16} color={colors.accentDark} />
          <Text style={styles.addText}>Add</Text>
        </Pressable>
      </View>
      <Card>
        {docs.isLoading ? <ActivityIndicator color={colors.accent} style={{ margin: 16 }} />
          : docs.isError ? <Text style={[styles.error, { padding: 14 }]}>{errorMessage(docs.error)}</Text>
          : !mine.length ? (
            <View style={{ padding: 16, gap: 10 }}>
              <Text style={text.muted}>{CATEGORIES.find((c) => c.key === category)?.hint}. Add one and ask the assistant about it.</Text>
              <View style={{ flexDirection: 'row' }}><Button label="Add a document" icon="cloud-upload-outline" variant="secondary" onPress={() => setAdding(true)} /></View>
            </View>
          ) : (
            <View style={{ paddingHorizontal: 14 }}>
              {shown.map((d, i) => <DocumentRow key={d.id} doc={d} last={i === shown.length - 1 && mine.length <= limit} />)}
              {mine.length > limit && (
                <Pressable accessibilityRole="button" onPress={() => setAll(!all)} style={styles.more}>
                  <Text style={styles.addText}>{all ? 'Show fewer' : `Show all ${mine.length}`}</Text>
                </Pressable>
              )}
            </View>
          )}
        <View style={[styles.divider, { paddingHorizontal: 14, paddingBottom: 6, borderBottomWidth: 0, borderTopWidth: 1, borderTopColor: colors.lineSoft }]}>
          <AccessSwitch category={category} />
        </View>
      </Card>
      <Pressable accessibilityRole="link" onPress={() => router.push(`/documents?category=${category}`)}>
        <Text style={styles.addText}>Manage all documents</Text>
      </Pressable>
      {adding && <AddDocument initial={category} locked onClose={() => setAdding(false)} />}
    </View>
  );
}

export const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'center' },
  chipSmall: { minHeight: 34, paddingHorizontal: 12 },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.fg },
  drop: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.accent, backgroundColor: colors.accentSoft },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 14 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.lineSoft },
  rowIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  error: { color: colors.danger, fontSize: 12 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  add: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 36, paddingHorizontal: 10 },
  addText: { color: colors.accentDark, fontSize: 13, fontWeight: '700' },
  more: { minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  access: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
});
