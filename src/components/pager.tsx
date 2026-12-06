import { Ionicons } from '@expo/vector-icons';
import { useId, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Card } from '@/components/ui';
import { useResponsive } from '@/core/responsive';
import { colors } from '@/core/theme';

/**
 * Pages for long lists and tables. `usePaged` slices the items; `<Pager>` shows
 * "21–40 of 134" with previous / next and page numbers, and hides itself when everything fits
 * on one page. Put `<PageTop paged={…} />` just above the list so the website scrolls back to
 * the top of the list when the page changes.
 */

/** Rows per page everywhere: a list with more than this many rows gets a pager. */
export const PAGE_SIZE = 5;

export type PageInfo = {
  page: number; pages: number; total: number; size: number;
  setPage: (n: number) => void; anchor: string; // id of the PageTop marker
};
export type Paged<T> = PageInfo & { shown: T[] };

/** The current page (back to the first when resetKey changes) and the scroll-back anchor. */
function usePageState(resetKey: unknown) {
  const [state, setState] = useState({ page: 0, key: resetKey });
  const anchor = `page-top-${useId().replace(/:/g, '')}`;
  if (state.key !== resetKey) setState({ page: 0, key: resetKey }); // a new filter or search starts at page one
  const page = state.key === resetKey ? state.page : 0;
  const go = (n: number) => {
    setState({ page: n, key: resetKey });
    if (Platform.OS === 'web') {
      const el = typeof document === 'undefined' ? null : document.getElementById(anchor);
      // Only scroll when the top of the list is off screen above.
      if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  };
  return { page, go, anchor };
}

/** Pages over a list that is already loaded. */
export function usePaged<T>(items: readonly T[] | undefined, size = PAGE_SIZE, resetKey?: unknown): Paged<T> {
  const list = items ?? [];
  const { page: wanted, go, anchor } = usePageState(resetKey);
  const pages = Math.max(1, Math.ceil(list.length / size));
  const page = Math.min(wanted, pages - 1);
  return {
    shown: list.slice(page * size, page * size + size), page, pages, total: list.length, size, anchor,
    setPage: (n) => go(Math.max(0, Math.min(n, pages - 1))),
  };
}

/** Pages fetched from the server: use `offset` and `size` in the request, then `info(total)`. */
export function useServerPaged(size = PAGE_SIZE, resetKey?: unknown) {
  const { page, go, anchor } = usePageState(resetKey);
  return {
    page, offset: page * size, size,
    info: (total: number | undefined): PageInfo => {
      const pages = Math.max(1, Math.ceil((total ?? 0) / size));
      return { page, pages, total: total ?? 0, size, anchor, setPage: (n) => go(Math.max(0, Math.min(n, pages - 1))) };
    },
  };
}

/** Invisible marker at the top of a paged list (the website scrolls back to it). */
export function PageTop({ paged }: { paged: PageInfo }) {
  return <View nativeID={paged.anchor} style={{ height: 0 }} />;
}

/** Page numbers to show: first, last, and the ones around the current page, with gaps. */
function numbers(page: number, pages: number): (number | null)[] {
  const keep = new Set([0, pages - 1, page - 1, page, page + 1].filter((n) => n >= 0 && n < pages));
  const out: (number | null)[] = [];
  [...keep].sort((a, b) => a - b).forEach((n, i, all) => {
    if (i > 0 && n - all[i - 1] > 1) out.push(null);
    out.push(n);
  });
  return out;
}

export function Pager({ paged, noun = 'items', style }: { paged: PageInfo; noun?: string; style?: object }) {
  const { wide } = useResponsive();
  const { page, pages, total, size, setPage } = paged;
  if (pages <= 1) return null;
  const from = page * size + 1;
  const to = Math.min(total, from + size - 1);
  return (
    <View style={[styles.bar, style]} accessibilityRole="toolbar" accessibilityLabel={`Pages of ${noun}`}>
      <Text style={styles.count}>{from}–{to} of {total} {noun}</Text>
      <View style={styles.buttons}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous page" disabled={page === 0} onPress={() => setPage(page - 1)}
          style={[styles.btn, page === 0 && styles.off]}>
          <Ionicons name="chevron-back" size={16} color={colors.fg} />
        </Pressable>
        {wide ? numbers(page, pages).map((n, i) => n === null
          ? <Text key={`gap${i}`} style={styles.gap}>…</Text>
          : (
            <Pressable key={n} accessibilityRole="button" accessibilityLabel={`Page ${n + 1}`} accessibilityState={{ selected: n === page }}
              onPress={() => setPage(n)} style={[styles.btn, n === page && styles.on]}>
              <Text style={[styles.num, n === page && { color: '#fff' }]}>{n + 1}</Text>
            </Pressable>
          )) : <Text style={styles.num}>{page + 1} / {pages}</Text>}
        <Pressable accessibilityRole="button" accessibilityLabel="Next page" disabled={page >= pages - 1} onPress={() => setPage(page + 1)}
          style={[styles.btn, page >= pages - 1 && styles.off]}>
          <Ionicons name="chevron-forward" size={16} color={colors.fg} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', paddingHorizontal: 12, paddingVertical: 10 },
  count: { fontSize: 12, color: colors.muted },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  btn: { minWidth: 34, height: 34, paddingHorizontal: 8, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.7)', borderWidth: 1, borderColor: colors.line },
  on: { backgroundColor: colors.fg, borderColor: colors.fg },
  off: { opacity: 0.4 },
  num: { fontSize: 13, fontWeight: '600', color: colors.fg },
  gap: { fontSize: 13, color: colors.muted, paddingHorizontal: 2 },
});

/**
 * A paged list in one go: `render(item, last)` draws a row (`last` is true for the final row
 * when there is no pager under it). Wrapped in a Card unless card is false.
 */
export function PagedList<T>({ items, size = PAGE_SIZE, noun, resetKey, card = true, render }: {
  items: readonly T[]; size?: number; noun: string; resetKey?: unknown; card?: boolean;
  render: (item: T, last: boolean) => ReactNode;
}) {
  const paged = usePaged(items, size, resetKey);
  const body = (
    <>
      <PageTop paged={paged} />
      {paged.shown.map((it, i) => render(it, i === paged.shown.length - 1 && paged.pages === 1))}
      <Pager paged={paged} noun={noun} style={card ? undefined : { paddingHorizontal: 0 }} />
    </>
  );
  return card ? <Card>{body}</Card> : body;
}
