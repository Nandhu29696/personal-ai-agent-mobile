/**
 * The assistant chat: streaming answers from POST /api/v1/assistant/chat (Server-Sent Events),
 * the saved conversations, and the state one chat view keeps.
 *
 * The stream is read with fetch (axios can't stream): expo/fetch on phones, the browser's on
 * the web. Same auth as everything else: the access token, refreshed once on a 401.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetch as expoFetch } from 'expo/fetch';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { create } from 'zustand';

import { accessToken, api, errorMessage, IS_WEB, refreshAccessToken } from './api';
import { API_BASE_URL } from './config';
import { getPage, TASK_KEYS } from './queries';

/** Tools that change the user's data, so pages showing it need fetching again. */
export const ACTION_TOOLS = new Set(['add_task', 'complete_task', 'log_health', 'update_weather_settings']);
/** What to fetch again after the assistant changed something. */
export const CHANGED_KEYS = [...TASK_KEYS, 'health', 'places', 'forecast', 'climate-watch'];

export type ChatCard = { kind: string } & Record<string, unknown>;

export type ChatEvent =
  | { type: 'start'; conversation_id: string }
  | { type: 'text'; delta: string }
  | { type: 'tool'; id: string; name: string; status: 'running' | 'done' | 'error'; card?: ChatCard | null }
  | { type: 'done'; message_id: string; conversation_id: string }
  | { type: 'error'; message: string };

export type ChatItem =
  | { id: string; role: 'user'; text: string }
  | { id: string; role: 'assistant'; text: string; streaming?: boolean; error?: boolean; stopped?: boolean }
  | { id: string; role: 'tool'; name: string; status: 'running' | 'done' | 'error'; card?: ChatCard | null };

export type ConversationSource = 'chat' | 'voice';
export type Conversation = { id: string; title: string; source: ConversationSource; updated_at: string };
type StoredMessage = { id: string; role: 'user' | 'assistant' | 'tool'; content: string; tool_name: string | null; card: ChatCard | null };

export class ChatError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

const doFetch = (Platform.OS === 'web' ? globalThis.fetch.bind(globalThis) : expoFetch) as typeof globalThis.fetch;

async function post(body: object, signal: AbortSignal, token: string | null) {
  return doFetch(`${API_BASE_URL}/api/v1/assistant/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(IS_WEB ? { 'X-Client': 'web' } : {}),
    },
    body: JSON.stringify(body),
    signal,
    ...(IS_WEB ? { credentials: 'include' as const } : {}),
  });
}

/** Send one message and call onEvent for each event as it arrives. Throws ChatError. */
export async function streamChat(message: string, conversationId: string | null,
  onEvent: (e: ChatEvent) => void, signal: AbortSignal, language?: string,
  source: ConversationSource = 'chat'): Promise<void> {
  const body = { message, conversation_id: conversationId, source, ...(language ? { language } : {}) };
  let res = await post(body, signal, accessToken());
  if (res.status === 401) res = await post(body, signal, await refreshAccessToken());
  if (!res.ok || !res.body) {
    let detail = `Request failed (${res.status}).`;
    try {
      const data = (await res.json()) as { detail?: unknown };
      if (typeof data.detail === 'string') detail = data.detail;
    } catch {
      // not JSON: keep the generic message
    }
    throw new ChatError(detail, res.status);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const handle = (block: string) => {
    for (const line of block.split(/\r?\n/)) {
      if (!line.startsWith('data:')) continue;
      try {
        onEvent(JSON.parse(line.slice(5)) as ChatEvent);
      } catch {
        // Not an event we understand (e.g. "[DONE]" from a proxy): skip it.
      }
    }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    // Events are separated by a blank line; keep any unfinished one for the next chunk.
    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() ?? '';
    blocks.forEach(handle);
  }
  // The stream may end without a final blank line: the last event still counts.
  handle(buffer + decoder.decode());
}

// --- Saved conversations ---------------------------------------------------------------

/** Saved conversations, newest first; `source` keeps only typed or only spoken ones. */
export const useConversations = (limit = 30, source?: ConversationSource) =>
  useQuery({
    queryKey: ['conversations', limit, source ?? 'all'],
    queryFn: () => getPage<Conversation>(`/api/v1/assistant/conversations?limit=${limit}${source ? `&source=${source}` : ''}`),
  });

/** One saved conversation's questions and answers (tool cards left out). */
export const useConversationText = (id: string | null) =>
  useQuery({
    queryKey: ['conversations', 'one', id],
    enabled: !!id,
    queryFn: async () => {
      const { data } = await api.get<{ messages: StoredMessage[] }>(`/api/v1/assistant/conversations/${id}`);
      return data.messages.filter((m) => m.role !== 'tool');
    },
  });

export function useDeleteConversation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/api/v1/assistant/conversations/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['conversations'] }),
  });
}

function fromStored(m: StoredMessage): ChatItem {
  if (m.role === 'tool') return { id: m.id, role: 'tool', name: m.tool_name ?? '', status: 'done', card: m.card };
  return { id: m.id, role: m.role, text: m.content };
}

// Without an AI model the server answers 503; the old quick look (no model needed) stands in.
type AskResponse = { results: { agent: string; summary: string }[] };
async function quickLook(question: string): Promise<string> {
  const { data } = await api.post<AskResponse>('/api/v1/agents/ask', { text: question });
  const lines = data.results.filter((r) => r.summary).map((r) => `- ${r.agent[0].toUpperCase()}${r.agent.slice(1)}: ${r.summary}`);
  return lines.length
    ? `The assistant isn't fully set up yet, so here's a quick look:\n${lines.join('\n')}`
    : "The assistant isn't set up yet (it needs an AI model). Try asking about tasks, weather, email, news, travel or health for a quick look.";
}

let nextId = 0;
const localId = () => `local-${++nextId}`;

/** One chat: its messages, sending (streamed), stopping, opening a saved one, starting over. */
export function useChat(initialId: string | null = null, onConversation?: (id: string | null) => void) {
  const [conversationId, setConversationId] = useState<string | null>(initialId);
  const [items, setItems] = useState<ChatItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(!!initialId);
  const abort = useRef<AbortController | null>(null);
  const qc = useQueryClient();

  const setConversation = useCallback((id: string | null) => {
    setConversationId(id);
    onConversation?.(id);
  }, [onConversation]);

  // The conversation asked for last: opening A then B quickly must show B, even if A's
  // answer arrives after B's (else B's id would sit over A's messages).
  const latest = useRef<string | null>(null);

  // Fetches first and only then sets state, so it can also run from the mount effect below.
  const load = useCallback(async (id: string) => {
    latest.current = id;
    try {
      const { data } = await api.get<{ messages: StoredMessage[] }>(`/api/v1/assistant/conversations/${id}`);
      if (latest.current !== id) return;
      setItems(data.messages.map(fromStored));
    } catch (e) {
      if (latest.current !== id) return;
      setItems([{ id: localId(), role: 'assistant', text: errorMessage(e), error: true }]);
      setConversation(null);
    } finally {
      if (latest.current === id) setLoading(false);
    }
  }, [setConversation]);

  const open = useCallback(async (id: string) => {
    abort.current?.abort();
    setLoading(true);
    setConversation(id);
    await load(id);
  }, [load, setConversation]);

  // A conversation chosen elsewhere (the panel remembers its last one): load it once.
  useEffect(() => {
    if (initialId) {
      api.get<{ messages: StoredMessage[] }>(`/api/v1/assistant/conversations/${initialId}`)
        // A question may already have been sent meanwhile: never replace it with the old ones.
        .then(({ data }) => setItems((prev) => (prev.length ? prev : data.messages.map(fromStored))))
        .catch(() => setConversation(null))  // gone (deleted, or pruned): start a new one
        .finally(() => setLoading(false));
    }
    return () => abort.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on mount
  }, []);

  const startOver = useCallback(() => {
    abort.current?.abort();
    latest.current = null; // a conversation still loading mustn't appear in the new chat
    setLoading(false);
    setItems([]);
    setConversation(null);
  }, [setConversation]);

  const stop = useCallback(() => abort.current?.abort(), []);

  const send = useCallback(async (raw: string) => {
    const message = raw.trim();
    if (!message || busy) return;
    const answerId = localId();
    setItems((prev) => [...prev, { id: localId(), role: 'user', text: message },
      { id: answerId, role: 'assistant', text: '', streaming: true }]);
    setBusy(true);
    const ctrl = new AbortController();
    abort.current = ctrl;
    let acted = false;  // the assistant changed something (added a task, logged water…)

    const update = (fn: (prev: ChatItem[]) => ChatItem[]) => setItems(fn);
    const answer = (patch: Partial<Extract<ChatItem, { role: 'assistant' }>>) =>
      update((prev) => prev.map((i) => (i.id === answerId && i.role === 'assistant' ? { ...i, ...patch } : i)));

    try {
      await streamChat(message, conversationId, (e) => {
        if (e.type === 'start') setConversation(e.conversation_id);
        else if (e.type === 'text') {
          update((prev) => prev.map((i) => (i.id === answerId && i.role === 'assistant' ? { ...i, text: i.text + e.delta } : i)));
        } else if (e.type === 'tool') {
          if (e.status === 'done' && ACTION_TOOLS.has(e.name)) acted = true;
          update((prev) => {
            const exists = prev.some((i) => i.id === e.id);
            const tool: ChatItem = { id: e.id, role: 'tool', name: e.name, status: e.status, card: e.card };
            if (exists) return prev.map((i) => (i.id === e.id ? tool : i));
            // Tool steps show above the answer they lead to.
            const at = prev.findIndex((i) => i.id === answerId);
            return [...prev.slice(0, at), tool, ...prev.slice(at)];
          });
        } else if (e.type === 'error') answer({ text: e.message, error: true });
      }, ctrl.signal);
    } catch (e) {
      if (ctrl.signal.aborted) {
        answer({ stopped: true });
      } else if (e instanceof ChatError && e.status === 503) {
        try {
          answer({ text: await quickLook(message) });
        } catch (inner) {
          answer({ text: errorMessage(inner), error: true });
        }
      } else {
        answer({ text: e instanceof ChatError ? e.message : `Can't reach the Personal AI Agent server at ${API_BASE_URL}.`, error: true });
      }
    } finally {
      // Whatever happened, the answer stops "typing"; an empty stopped answer disappears.
      update((prev) => prev
        .filter((i) => !(i.id === answerId && i.role === 'assistant' && !i.text && ctrl.signal.aborted))
        .map((i) => (i.id === answerId && i.role === 'assistant'
          ? { ...i, streaming: false, ...(!i.text ? { text: 'No answer came back. Try again.', error: true } : {}) }
          : i))
        .filter((i) => !(i.role === 'tool' && i.status === 'running' && ctrl.signal.aborted)));
      setBusy(false);
      abort.current = null;
      void qc.invalidateQueries({ queryKey: ['conversations'] });
      // The page behind the chat shows the change too, not only the chat.
      if (acted) for (const k of CHANGED_KEYS) void qc.invalidateQueries({ queryKey: [k] });
    }
  }, [busy, conversationId, qc, setConversation]);

  /** Ask the last question again, dropping the failed or stopped answer (and its tool steps). */
  const retry = useCallback(() => {
    if (busy) return;
    const at = items.map((i) => i.role).lastIndexOf('user');
    const last = items[at];
    if (!last || last.role !== 'user') return;
    setItems(items.slice(0, at));
    void send(last.text);
  }, [busy, items, send]);

  return { conversationId, items, busy, loading, send, retry, stop, open, startOver };
}

// --- The website's chat panel ------------------------------------------------------------

type PanelState = {
  open: boolean;
  /** The conversation the panel shows, kept while it is closed. */
  conversationId: string | null;
  /** A question asked from the top bar, sent when the panel shows it. */
  pending: string | null;
  ask: (question?: string) => void;
  close: () => void;
  setConversation: (id: string | null) => void;
  takePending: () => string | null;
};

export const useChatPanel = create<PanelState>((set, get) => ({
  open: false,
  conversationId: null,
  pending: null,
  ask: (question) => set({ open: true, pending: question?.trim() || null }),
  close: () => set({ open: false }),
  setConversation: (conversationId) => set({ conversationId }),
  takePending: () => {
    const q = get().pending;
    if (q) set({ pending: null });
    return q;
  },
}));
