/** React Query hooks for the Phase 1 API (tasks, approvals, reminders, notifications). */
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { AI_TIMEOUT_MS, api } from './api';
import type { PickedFile } from './pick-file';
import { API_BASE_URL } from './config';
import { savedDeviceToken, useAuth, type User } from './auth-store';

export type Task = {
  id: string;
  title: string;
  notes: string | null;
  due_at: string | null;
  priority: 'high' | 'normal' | 'low';
  status: 'open' | 'done';
  source_agent: string;
  completed_at: string | null;
  /** 'google_calendar' for tasks copied from a calendar event. */
  external_source?: string | null;
  ends_at?: string | null;
  location?: string | null;
};

export const fromCalendar = (t: Task) => t.external_source === 'google_calendar';

export type TaskSummary = { overdue: number; today_open: number; today_done: number; upcoming: number; someday: number };

export type Approval = {
  id: string;
  agent: string;
  action_type: string;
  level: 'L0' | 'L1' | 'L2' | 'L3';
  summary: string;
  payload: Record<string, unknown>;
  payload_hash: string;
  version: number;
  status: string;
  expires_at: string;
  created_at: string;
};

export type Reminder = { id: string; task_id: string | null; title: string; remind_at: string; status: string };

export type CalendarEvent = { id: string; title: string; start: string; end: string; all_day: boolean; location: string | null };

export type CalendarStatus = 'not_configured' | 'not_connected' | 'connected' | 'needs_reauth' | 'error';

export type Agenda = {
  date: string;
  timezone: string;
  overdue: Task[];
  today: Task[];
  reminders: Reminder[];
  calendar_status: CalendarStatus;
  events: CalendarEvent[];
};

export type CalendarData = {
  status: CalendarStatus;
  sync_to_tasks: boolean;
  synced_at: string | null;
  timezone: string;
  events: CalendarEvent[];
  /** Your own dated tasks in the range (calendar copies are the events). */
  tasks: Task[];
};

export type Integration = {
  provider: 'google' | 'microsoft';
  service: 'calendar' | 'gmail' | 'outlook';
  status: 'not_configured' | 'not_connected' | 'active' | 'needs_reauth';
  granted_scopes: string[];
  connected_at: string | null;
  last_used_at: string | null;
  last_error: string | null;
  connected_email: string | null;
};

export type NotificationItem = {
  id: string;
  source_agent: string;
  title: string;
  body: string;
  /** Where tapping it goes: an app path or an https article. Null: its agent's page. */
  link?: string | null;
  channels: string[];
  status: 'pending' | 'sent' | 'partial' | 'failed' | 'skipped';
  held_for_quiet_hours: boolean;
  deliver_after: string;
  results: Record<string, { ok?: boolean; detail?: string }>;
  created_at: string;
};

export type Preferences = {
  whatsapp_available: boolean;
  whatsapp_number: string | null;
  whatsapp_verified: boolean;
  push_enabled: boolean;
  email_enabled: boolean;
  whatsapp_enabled: boolean;
  quiet_hours_enabled: boolean;
  quiet_start: string;
  quiet_end: string;
  routing: Record<string, string[]>;
};

export type TaskView = 'today' | 'overdue' | 'upcoming' | 'someday' | 'done';

const get = async <T,>(url: string) => (await api.get<T>(url)).data;

export const useTasks = (view: TaskView) =>
  useQuery({ queryKey: ['tasks', view], queryFn: () => get<Task[]>(`/api/v1/tasks?view=${view}`) });

export const useTaskSummary = () =>
  useQuery({ queryKey: ['tasks', 'summary'], queryFn: () => get<TaskSummary>('/api/v1/tasks/summary') });

export const useAgenda = () => useQuery({ queryKey: ['agenda'], queryFn: () => get<Agenda>('/api/v1/agenda') });

export const useCalendar = (start: Date, end: Date) =>
  useQuery({
    queryKey: ['calendar', start.toISOString(), end.toISOString()],
    queryFn: () => get<CalendarData>(`/api/v1/calendar?start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}`),
  });

export function useCalendarSync() {
  const invalidate = useInvalidate();
  return useMutation({
    meta: { success: 'Calendar synced' },
    mutationFn: () => api.post<CalendarData>('/api/v1/calendar/sync').then((r) => r.data),
    onSuccess: invalidate,
  });
}

export function useCalendarSettings() {
  const invalidate = useInvalidate();
  const qc = useQueryClient();
  return useMutation({
    ...optimistic<{ sync_to_tasks: boolean }, CalendarData>(qc, { queryKey: ['calendar'] }, (c, v) => ({ ...c, ...v })),
    meta: { success: (v: { sync_to_tasks: boolean }) => (v.sync_to_tasks ? 'Events will appear in your tasks' : 'Events removed from your tasks') },
    mutationFn: (body: { sync_to_tasks: boolean }) => api.put<CalendarData>('/api/v1/calendar/settings', body).then((r) => r.data),
    onSuccess: invalidate,
  });
}

export const useApprovals = () =>
  useQuery({ queryKey: ['approvals'], queryFn: () => get<Approval[]>('/api/v1/approvals') });

/** Every outside app the agents can link to, its status and what it may do. */
export type Connector = {
  key: string;
  name: string;
  category: 'mail' | 'calendar' | 'messaging' | 'alerts' | 'tasks' | 'files' | 'media' | 'food' | 'maps';
  agent: string;
  provider: string;
  status: 'not_configured' | 'not_connected' | 'active' | 'needs_reauth' | 'paused' | 'coming_soon';
  account: string | null;
  can: string[];
  actions: string[];
  /** An Ionicons name: the app's logo where there is one. */
  icon: string;
  /** False: listed to show what's planned; it can't be connected yet. */
  live: boolean;
  /** What a server admin has to set up, in plain words. */
  setup: string[];
  cost: string;
  docs: string;
};

export const useConnectors = () =>
  useQuery({ queryKey: ['connectors'], queryFn: () => get<Connector[]>('/api/v1/connectors') });

export const useReminders = () =>
  useQuery({ queryKey: ['reminders'], queryFn: () => get<Reminder[]>('/api/v1/reminders'), refetchInterval: 60_000 });

export const useNotifications = () =>
  useQuery({ queryKey: ['notifications'], queryFn: () => get<NotificationItem[]>('/api/v1/notifications') });

export const usePreferences = () =>
  useQuery({ queryKey: ['preferences'], queryFn: () => get<Preferences>('/api/v1/notifications/preferences') });

/** Refresh everything a change could affect. */
/** What a task or approval change can affect, anywhere in the app. */
export const TASK_KEYS = ['tasks', 'agenda', 'calendar', 'approvals', 'reminders', 'notifications', 'trip', 'brief'];

function useInvalidate() {
  const qc = useQueryClient();
  return () => Promise.all(TASK_KEYS.map((k) => qc.invalidateQueries({ queryKey: [k] })));
}

export function useCreateTask() {
  const invalidate = useInvalidate();
  return useMutation({
    meta: { success: 'Task added' },
    mutationFn: (body: { title: string; due_at?: string | null; priority?: Task['priority'] }) =>
      api.post<Task>('/api/v1/tasks', body).then((r) => r.data),
    onSuccess: invalidate,
  });
}

export function useSetTaskDone() {
  const invalidate = useInvalidate();
  return useMutation({
    meta: { success: (v: { done: boolean }) => (v.done ? 'Task completed' : 'Task reopened') },
    mutationFn: ({ id, done }: { id: string; done: boolean }) => api.patch(`/api/v1/tasks/${id}`, { done }),
    onSuccess: invalidate,
  });
}

export type TaskChanges = Partial<Pick<Task, 'title' | 'notes' | 'due_at' | 'priority'>> & { done?: boolean };

export function useUpdateTask() {
  const invalidate = useInvalidate();
  return useMutation({
    meta: { success: (v: TaskChanges) => (v.done === undefined ? 'Task updated' : v.done ? 'Task completed' : 'Task reopened') },
    mutationFn: ({ id, ...changes }: TaskChanges & { id: string }) =>
      api.patch<Task>(`/api/v1/tasks/${id}`, changes).then((r) => r.data),
    onSuccess: invalidate,
  });
}

export function useDeleteTask() {
  const invalidate = useInvalidate();
  return useMutation({
    meta: { success: 'Task deleted' },
    mutationFn: (id: string) => api.delete(`/api/v1/tasks/${id}`),
    onSuccess: invalidate,
  });
}

/** Several tasks at once (desktop multi-select): complete or delete. */
export function useBulkTasks() {
  const invalidate = useInvalidate();
  return useMutation({
    meta: { success: (v: { ids: string[]; action: 'done' | 'delete' }) => `${v.ids.length} ${v.ids.length === 1 ? 'task' : 'tasks'} ${v.action === 'done' ? 'completed' : 'deleted'}` },
    mutationFn: async ({ ids, action }: { ids: string[]; action: 'done' | 'delete' }) => {
      const results = await Promise.allSettled(ids.map((id) => (action === 'done'
        ? api.patch(`/api/v1/tasks/${id}`, { done: true })
        : api.delete(`/api/v1/tasks/${id}`))));
      const failed = results.filter((r) => r.status === 'rejected').length;
      if (failed) {
        const did = action === 'done' ? 'completed' : 'deleted';
        throw new Error(`${ids.length - failed} of ${ids.length} ${did}; ${failed} couldn’t be. Try those again.`);
      }
    },
    // Refresh either way: some may have gone through even if others failed.
    onSettled: invalidate,
  });
}

export function useProposeReminder() {
  const invalidate = useInvalidate();
  return useMutation({
    meta: { success: 'Reminder sent for your approval' },
    mutationFn: ({ taskId, remindAt }: { taskId: string; remindAt?: string }) =>
      api.post<Approval>(`/api/v1/tasks/${taskId}/remind`, remindAt ? { remind_at: remindAt } : {}).then((r) => r.data),
    onSuccess: invalidate,
  });
}

export function useDecide() {
  const invalidate = useInvalidate();
  return useMutation({
    meta: { success: (v: { decision: 'approve' | 'reject' }) => (v.decision === 'approve' ? 'Approved and done' : 'Rejected') },
    mutationFn: ({ approval, decision }: { approval: Approval; decision: 'approve' | 'reject' }) =>
      decision === 'approve'
        ? api.post(`/api/v1/approvals/${approval.id}/approve`, { payload_hash: approval.payload_hash })
        : api.post(`/api/v1/approvals/${approval.id}/reject`),
    onSuccess: invalidate,
  });
}

export function useCancelReminder() {
  const invalidate = useInvalidate();
  return useMutation({
    meta: { success: 'Reminder cancelled' },
    mutationFn: (id: string) => api.delete(`/api/v1/reminders/${id}`),
    onSuccess: invalidate,
  });
}

/**
 * Settings saved a field at a time (chips and switches): show the change at once, and send the
 * saves one after another. Without this, two quick taps both start from the same old value and
 * the second save quietly undoes the first.
 */
function quickSettings<T extends object>(qc: QueryClient, key: readonly unknown[]) {
  return {
    scope: { id: JSON.stringify(key) },
    onMutate: async (changes: Partial<T>) => {
      await qc.cancelQueries({ queryKey: key, exact: true });
      const before = qc.getQueryData<T>(key);
      if (before) qc.setQueryData<T>(key, { ...before, ...changes });
      return { before };
    },
    onError: (_e: Error, _v: Partial<T>, ctx: { before?: T } | undefined) => {
      if (ctx?.before) qc.setQueryData(key, ctx.before);
    },
  };
}

/**
 * Show a switch's new value at once (in every cached copy the filter matches) and put the old
 * one back if the save fails. Saves for the same data run one after another.
 */
export function optimistic<V, T>(qc: QueryClient, filter: { queryKey: readonly unknown[]; exact?: boolean },
  apply: (before: T, v: V) => T) {
  return {
    scope: { id: `optimistic:${JSON.stringify(filter.queryKey)}` },
    onMutate: async (v: V) => {
      await qc.cancelQueries(filter);
      const before = qc.getQueriesData<T>(filter);
      qc.setQueriesData<T>(filter, (old) => (old === undefined ? old : apply(old, v)));
      return { before };
    },
    onError: (_e: Error, _v: V, ctx: { before: [readonly unknown[], T | undefined][] } | undefined) => {
      ctx?.before.forEach(([key, data]) => qc.setQueryData(key, data));
    },
  };
}

export function useUpdatePreferences() {
  const qc = useQueryClient();
  return useMutation({
    meta: { success: 'Alert settings saved' },
    mutationFn: (changes: Partial<Preferences>) =>
      api.put<Preferences>('/api/v1/notifications/preferences', changes).then((r) => r.data),
    ...quickSettings<Preferences>(qc, ['preferences']),
    onSuccess: (data) => qc.setQueryData(['preferences'], data),
  });
}

export function useSendTestAlert() {
  const qc = useQueryClient();
  return useMutation({
    meta: { success: 'Test alert sent' },
    mutationFn: () => api.post<NotificationItem>('/api/v1/notifications/test').then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

export const useIntegrations = () =>
  useQuery({ queryKey: ['integrations'], queryFn: () => get<Integration[]>('/api/v1/integrations') });

/** Which account each service is connected with. */
export const providerOf = (service: Integration['service']): Integration['provider'] =>
  service === 'outlook' ? 'microsoft' : 'google';

/** Ask the server for the consent URL (Google or Microsoft). The caller opens it in an auth
 * browser session. */
export async function startConnect(service: Integration['service'], returnTo: string): Promise<string> {
  const { data } = await api.post<{ authorization_url: string }>(
    `/api/v1/integrations/${providerOf(service)}/${service}/connect`,
    { return_to: returnTo },
  );
  return data.authorization_url;
}

/** Everything that shows connected data: refreshed after connecting or disconnecting Gmail,
 * Outlook or Calendar, so no screen keeps showing what it had before. */
export function refreshConnectedData(qc: QueryClient) {
  return Promise.all(['integrations', 'agenda', 'calendar', 'email', 'tasks', 'brief']
    .map((k) => qc.invalidateQueries({ queryKey: [k] })));
}

export function useDisconnect() {
  const qc = useQueryClient();
  return useMutation({
    meta: { success: 'Disconnected' },
    mutationFn: (service: Integration['service']) => api.post(`/api/v1/integrations/${providerOf(service)}/${service}/disconnect`),
    onSuccess: () => refreshConnectedData(qc),
  });
}

// ---------- formatting ----------

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

/** When a task is: "Today 10:00–10:30" for meetings, "Fri 5 Dec · all day" for all-day events. */
export function taskWhen(t: Task): string {
  if (!t.due_at) return 'No date';
  if (fromCalendar(t) && t.notes === 'All day') return formatDue(t.due_at).replace(/ \d{1,2}:\d{2}.*$/, '') + ' · all day';
  return t.ends_at ? `${formatDue(t.due_at)}–${formatTime(t.ends_at)}` : formatDue(t.due_at);
}

export function formatDue(iso: string | null): string {
  if (!iso) return 'No date';
  const d = new Date(iso);
  const today = new Date();
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (sameDay(d, today)) return `Today ${formatTime(iso)}`;
  if (sameDay(d, tomorrow)) return `Tomorrow ${formatTime(iso)}`;
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) + ` ${formatTime(iso)}`;
}

// ---------- Weather Agent ----------

export type Place = {
  id: string;
  label: string;
  name: string;
  latitude: number;
  longitude: number;
  timezone: string;
  is_primary: boolean;
  alerts_enabled: boolean;
};

export type PlaceSearchResult = { name: string; latitude: number; longitude: number; timezone: string; country_code?: string | null };

export type WeatherWarning = { kind: string; title: string; start: string; end: string; urgent: boolean };

export type AirQuality = { us_aqi: number | null; pm2_5: number | null; peak_aqi: number | null; peak_time: string | null; label: string | null };

export type Forecast = {
  place: { id: string; label: string; name: string };
  timezone: string;
  utc_offset_seconds?: number;
  current: {
    temperature: number; feels_like: number; wind_speed: number; precipitation: number; summary: string; weather_code: number; rain_probability: number;
    is_day?: boolean; local_time?: string; sunrise?: string | null; sunset?: string | null; uv_max?: number | null;
  };
  air?: AirQuality | null;
  /** Heatwave, extreme heat, severe cold, very high UV and unhealthy air (dates, not hours). */
  climate?: WeatherWarning[];
  hourly: { time: string; temperature: number; precipitation: number; precipitation_probability: number; weather_code: number; wind_gusts: number }[];
  daily: { date: string; temp_min: number; temp_max: number; precipitation_probability: number; weather_code: number; summary: string }[];
  warnings: WeatherWarning[];
};

export type ClimateWatch = { enabled: boolean; last_sent_on: string | null };
export const useClimateWatch = () =>
  useQuery({ queryKey: ['climate-watch'], queryFn: () => get<ClimateWatch>('/api/v1/weather/climate-watch') });
export function useSetClimateWatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) => api.put<ClimateWatch>('/api/v1/weather/climate-watch', { enabled }).then((r) => r.data),
    ...optimistic<boolean, ClimateWatch>(qc, { queryKey: ['climate-watch'], exact: true }, (w, enabled) => ({ ...w, enabled })),
    onSuccess: (data) => qc.setQueryData(['climate-watch'], data),
  });
}

export const usePlaces = () => useQuery({ queryKey: ['places'], queryFn: () => get<Place[]>('/api/v1/weather/places') });

export const useForecast = (placeId?: string | null, enabled = true) =>
  useQuery({
    queryKey: ['forecast', placeId ?? 'primary'],
    queryFn: () => get<Forecast>(`/api/v1/weather/forecast${placeId ? `?place_id=${placeId}` : ''}`),
    enabled,
    staleTime: 5 * 60_000,
  });

export async function searchPlaces(q: string): Promise<PlaceSearchResult[]> {
  return get<PlaceSearchResult[]>(`/api/v1/weather/search?q=${encodeURIComponent(q)}`);
}

/** Places matching what's typed so far. Pass an already-debounced query (2+ letters to search). */
export const usePlaceSearch = (q: string, enabled = true) =>
  useQuery({
    queryKey: ['place-search', q],
    queryFn: () => searchPlaces(q),
    enabled: enabled && q.length >= 2,
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });

function useInvalidateWeather() {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: ['places'] }), qc.invalidateQueries({ queryKey: ['forecast'] })]);
}

export function useAddPlace() {
  const invalidate = useInvalidateWeather();
  return useMutation({
    meta: { success: 'Place added' },
    mutationFn: (body: PlaceSearchResult & { label: string }) => api.post<Place>('/api/v1/weather/places', body).then((r) => r.data),
    onSuccess: invalidate,
  });
}

export function useUpdatePlace() {
  const invalidate = useInvalidateWeather();
  const qc = useQueryClient();
  return useMutation({
    ...optimistic<{ id: string; alerts_enabled?: boolean }, Place[]>(qc, { queryKey: ['places'], exact: true },
      (places, { id, ...changes }) => places.map((p) => (p.id === id ? { ...p, ...changes } : p))),
    meta: { success: 'Place updated' },
    mutationFn: ({ id, ...changes }: { id: string; label?: string; alerts_enabled?: boolean; is_primary?: boolean }) =>
      api.patch<Place>(`/api/v1/weather/places/${id}`, changes).then((r) => r.data),
    onSuccess: invalidate,
  });
}

export function useDeletePlace() {
  const invalidate = useInvalidateWeather();
  return useMutation({
    meta: { success: 'Place removed' }, mutationFn: (id: string) => api.delete(`/api/v1/weather/places/${id}`), onSuccess: invalidate });
}

// ---------- Email Agent ----------

export type EmailCategory = 'needs_reply' | 'bills' | 'updates' | 'low_priority' | 'other';

export type MailService = 'gmail' | 'outlook';

export type Mailbox = {
  service: MailService;
  name: string;
  status: 'active' | 'needs_reauth';
  email: string | null;
  last_sync_at: string | null;
  last_error: string | null;
};

export type EmailOverview = {
  /** 'active' when at least one mailbox (Gmail, Outlook) works. */
  status: 'not_connected' | 'active' | 'needs_reauth';
  counts: Record<EmailCategory, number>;
  last_sync_at: string | null;
  last_error: string | null;
  ai_enabled: boolean;
  /** Each connected mailbox, Gmail first. */
  mailboxes?: Mailbox[];
  /** Minutes between mailbox checks, from the server's .env. */
  sync_interval_minutes?: number;
  /** Days of inbox mail shown (the person's choice, 1 to 30). */
  sync_days?: number;
};

export type EmailMessage = {
  /** The provider's message id (Gmail or Outlook). */
  gmail_id: string;
  thread_id: string;
  source?: MailService;
  from_name: string | null;
  from_addr: string | null;
  subject: string;
  snippet: string;
  received_at: string;
  category: EmailCategory;
  is_unread: boolean;
};

export type ThreadInsight = {
  thread_id: string;
  message_count: number;
  summary: string[];
  action_items: { title: string; due_hint: string | null }[];
  needs_reply: boolean;
  generated_by: 'llm' | 'fallback';
};

export type Draft = { thread_id: string; to: string; subject: string; body: string; in_reply_to: string | null; generated_by: string };

/** How often an open Email page reloads and checks mail: the server's
 * GMAIL_SYNC_INTERVAL_MINUTES (.env), the same schedule the worker syncs on. */
const DEFAULT_EMAIL_INTERVAL_MIN = 5;
const emailIntervalMs = (o: EmailOverview | undefined) => (o?.sync_interval_minutes ?? DEFAULT_EMAIL_INTERVAL_MIN) * 60_000;

export const useEmailOverview = () =>
  useQuery({
    queryKey: ['email', 'overview'],
    queryFn: () => get<EmailOverview>('/api/v1/email/overview'),
    refetchInterval: (q) => emailIntervalMs(q.state.data),
  });

export const useEmailMessages = (category: EmailCategory | null, enabled = true, intervalMs = DEFAULT_EMAIL_INTERVAL_MIN * 60_000) =>
  useQuery({
    queryKey: ['email', 'messages', category ?? 'all'],
    queryFn: () => get<EmailMessage[]>(`/api/v1/email/messages${category ? `?category=${category}` : ''}`),
    enabled,
    refetchInterval: intervalMs,
  });

export const useThreadSummary = (threadId: string | null) =>
  useQuery({
    queryKey: ['email', 'summary', threadId],
    queryFn: () => api.get<ThreadInsight>(`/api/v1/email/threads/${threadId}/summary`, { timeout: AI_TIMEOUT_MS }).then((r) => r.data),
    enabled: !!threadId,
    retry: false,
  });

/** How many days of inbox mail to show. Mail is read live, so the new window applies at once. */
export function useEmailSyncDays() {
  const qc = useQueryClient();
  return useMutation({
    ...optimistic<number, EmailOverview>(qc, { queryKey: ['email', 'overview'], exact: true }, (o, days) => ({ ...o, sync_days: days })),
    meta: { success: (days: number) => `Showing the last ${days} day${days === 1 ? '' : 's'} of mail` },
    mutationFn: (days: number) => api.put<EmailOverview>('/api/v1/email/settings', { sync_days: days }).then((r) => r.data),
    onSuccess: (data) => {
      qc.setQueryData<EmailOverview>(['email', 'overview'], (o) => ({ ...o, ...data }));
      void qc.invalidateQueries({ queryKey: ['email', 'messages'] });
    },
  });
}

export function useSyncEmail() {
  const qc = useQueryClient();
  return useMutation({
    meta: { success: 'Email checked' },
    mutationFn: () => api.post('/api/v1/email/sync').then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['email'] }),
  });
}

/**
 * While the Email page is open, keep the mailboxes fresh: if they haven't been checked for a
 * few minutes (say the worker isn't running), check it now, quietly. At most once per
 * interval, so it stays well inside the sync rate limit.
 */
export function useAutoSyncEmail(overview: EmailOverview | undefined) {
  const qc = useQueryClient();
  const sync = useMutation({
    meta: { silent: true },
    mutationFn: () => api.post('/api/v1/email/sync').then((r) => r.data),
    onSettled: () => qc.invalidateQueries({ queryKey: ['email'] }),
  });
  const lastTry = useRef(0);
  const connected = overview?.status === 'active';
  const lastSync = overview?.last_sync_at ?? null;
  const every = emailIntervalMs(overview);
  const { mutate } = sync;
  useEffect(() => {
    if (!connected) return;
    const check = () => {
      const age = lastSync ? Date.now() - new Date(lastSync).getTime() : Infinity;
      if (age < every || Date.now() - lastTry.current < every) return;
      lastTry.current = Date.now();
      mutate();
    };
    check();
    // Look a few times per interval, so a check is never much later than due.
    const timer = setInterval(check, Math.min(every, 60_000));
    return () => clearInterval(timer);
  }, [connected, lastSync, every, mutate]);
  return sync.isPending;
}

export function useTasksFromThread() {
  const invalidate = useInvalidate();
  return useMutation({
    meta: { success: (_v: string, d: Approval[]) => (d.length ? `${d.length} ${d.length === 1 ? 'task' : 'tasks'} sent for your approval` : 'No tasks found in this email') },
    mutationFn: (threadId: string) => api.post<Approval[]>(`/api/v1/email/threads/${threadId}/tasks`, {}, { timeout: AI_TIMEOUT_MS }).then((r) => r.data),
    onSuccess: invalidate,
  });
}

export function useDraftReply() {
  return useMutation({
    meta: { success: 'Draft ready' },
    mutationFn: ({ threadId, instructions }: { threadId: string; instructions?: string }) =>
      api.post<Draft>(`/api/v1/email/threads/${threadId}/draft`, { instructions: instructions || null }, { timeout: AI_TIMEOUT_MS }).then((r) => r.data),
  });
}

export function useSaveDraft() {
  const invalidate = useInvalidate();
  return useMutation({
    meta: { success: 'Draft saved for your approval' },
    mutationFn: (draft: Draft) => api.post<Approval>(`/api/v1/email/threads/${draft.thread_id}/draft/save`, draft).then((r) => r.data),
    onSuccess: invalidate,
  });
}

export function formatAgo(iso: string): string {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

// ---------- News Agent ----------

export type NewsStory = {
  id: string;
  title: string;
  summary: string;
  summarized_by: 'llm' | 'fallback';
  topic: string;
  published_at: string;
  sources: { name: string; url: string }[];
  reason: string | null;
  image_url: string | null;
};

export type NewsPrefs = { topics: string[]; keywords: string[]; muted: string[]; digest_enabled: boolean; digest_time: string };

export const useNewsTopics = () =>
  useQuery({ queryKey: ['news', 'topics'], queryFn: () => get<{ key: string; label: string }[]>('/api/v1/news/topics'), staleTime: Infinity });

export const useNewsFeed = (topic: string | null) =>
  useQuery({
    queryKey: ['news', 'feed', topic ?? 'for-you'],
    queryFn: () => get<NewsStory[]>(`/api/v1/news/feed${topic ? `?topic=${topic}` : ''}`),
    refetchInterval: 5 * 60_000,
  });

export const useNewsPrefs = () => useQuery({ queryKey: ['news', 'prefs'], queryFn: () => get<NewsPrefs>('/api/v1/news/preferences') });

export function useUpdateNewsPrefs() {
  const qc = useQueryClient();
  return useMutation({
    meta: { success: 'News settings saved' },
    mutationFn: (changes: Partial<NewsPrefs>) => api.put<NewsPrefs>('/api/v1/news/preferences', changes).then((r) => r.data),
    ...quickSettings<NewsPrefs>(qc, ['news', 'prefs']),
    onSuccess: (data) => {
      qc.setQueryData(['news', 'prefs'], data);
      qc.invalidateQueries({ queryKey: ['news', 'feed'] });
    },
  });
}

export function useRefreshNews() {
  const qc = useQueryClient();
  return useMutation({
    meta: { success: 'News refreshed' },
    mutationFn: () => api.post<{ updated_stories: number }>('/api/v1/news/refresh').then((r) => r.data),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['news', 'feed'] });
    },
  });
}

/**
 * The latest news as a PDF. The server gives a link that works for 5 minutes; the browser
 * (a new tab on the web, the in-app browser on phones) opens it and can save or share it.
 */
export function useDownloadNews() {
  return useMutation({
    meta: { silent: true },
    mutationFn: async (topic: string | null) => {
      // On the web, open the tab now, while the tap still counts: a tab opened after the
      // request would be stopped by the pop-up blocker.
      const tab = Platform.OS === 'web' ? window.open('', '_blank') : null;
      try {
        const { data } = await api.post<{ url: string }>('/api/v1/news/download-link', { topic });
        const url = new URL(data.url, API_BASE_URL).toString();
        if (Platform.OS !== 'web') await WebBrowser.openBrowserAsync(url);
        else if (tab) tab.location.href = url;
        else window.location.assign(url);
      } catch (error) {
        tab?.close();
        throw error;
      }
    },
  });
}

// ---------- WhatsApp opt-in ----------

export function useWhatsAppStart() {
  return useMutation({
    meta: { success: 'Code sent on WhatsApp' },
    mutationFn: (phone: string) => api.post<{ sent_to: string }>('/api/v1/notifications/whatsapp/start', { phone }).then((r) => r.data),
  });
}

export function useWhatsAppVerify() {
  const qc = useQueryClient();
  return useMutation({
    meta: { success: 'WhatsApp alerts are on', silent: true },
    mutationFn: (code: string) => api.post<Preferences>('/api/v1/notifications/whatsapp/verify', { code }).then((r) => r.data),
    onSuccess: (data) => qc.setQueryData(['preferences'], data),
  });
}

export function useWhatsAppStop() {
  const qc = useQueryClient();
  return useMutation({
    meta: { success: 'WhatsApp alerts are off' },
    mutationFn: () => api.delete<Preferences>('/api/v1/notifications/whatsapp').then((r) => r.data),
    onSuccess: (data) => qc.setQueryData(['preferences'], data),
  });
}

// ---------- Travel Agent ----------

export type TripState = 'upcoming' | 'ongoing' | 'past';
export type BudgetStyle = 'budget' | 'mid' | 'comfort';

export type TripSummary = {
  id: string;
  destination: string;
  city: string;
  start_date: string;
  end_date: string;
  nights: number;
  travellers: number;
  days_until: number;
  state: TripState;
  flights_booked: boolean;
  stay_booked: boolean;
};

export type ItineraryDay = { date: string; title: string; morning: string; afternoon: string; evening: string };

export type TripDetail = TripSummary & {
  country_code: string | null;
  latitude: number;
  longitude: number;
  timezone: string;
  budget_style: BudgetStyle;
  interests: string[];
  notes: string;
  itinerary: ItineraryDay[];
  itinerary_generated_by: 'llm' | 'template';
  budget: {
    currency: string;
    symbol: string;
    lines: { category: string; label: string; low: number; high: number; basis: string }[];
    total_low: number;
    total_high: number;
    notes: string[];
  };
  links: { kind: 'stay' | 'transport'; name: string; url: string }[];
  home: string | null;
  packing_status: string | null;
};

export type TripForecast = {
  status: 'ok' | 'too_far' | 'past' | 'unavailable';
  available_from?: string;
  partial?: boolean;
  days: { date: string; temp_min: number; temp_max: number; rain_probability: number; weather_code: number; summary: string; severe: boolean }[];
};

export type Suggestion = {
  name: string; country_code: string; latitude: number; longitude: number; timezone: string;
  blurb: string; reason: string; tags: string[];
};

export type NewTrip = {
  destination: string; country_code?: string | null; latitude: number; longitude: number; timezone: string;
  start_date: string; end_date: string; travellers: number; budget_style: BudgetStyle; interests: string[]; notes?: string;
};

export type TripChanges = Partial<Pick<TripDetail, 'start_date' | 'end_date' | 'travellers' | 'budget_style' | 'interests' | 'notes' | 'flights_booked' | 'stay_booked'>>;

export const useTrips = () => useQuery({ queryKey: ['trips'], queryFn: () => get<TripSummary[]>('/api/v1/travel/trips') });

export const useTrip = (id: string | undefined) =>
  useQuery({ queryKey: ['trip', id], queryFn: () => get<TripDetail>(`/api/v1/travel/trips/${id}`), enabled: !!id });

export const useTripForecast = (id: string | undefined) =>
  useQuery({
    queryKey: ['trip', id, 'forecast'],
    queryFn: () => get<TripForecast>(`/api/v1/travel/trips/${id}/forecast`),
    enabled: !!id,
    staleTime: 10 * 60_000,
  });

export const useTravelInterests = () =>
  useQuery({ queryKey: ['travel', 'interests'], queryFn: () => get<{ key: string; label: string }[]>('/api/v1/travel/interests'), staleTime: Infinity });

export const useSuggestions = (month: number | null, interests: string[]) =>
  useQuery({
    queryKey: ['travel', 'suggestions', month, interests],
    queryFn: () => {
      const params = new URLSearchParams();
      if (month) params.append('month', String(month));
      interests.forEach((i) => params.append('interest', i));
      return get<Suggestion[]>(`/api/v1/travel/suggestions?${params.toString()}`);
    },
  });

function useSetTrip() {
  const qc = useQueryClient();
  return (trip: TripDetail) => {
    qc.setQueryData(['trip', trip.id], trip);
    qc.invalidateQueries({ queryKey: ['trips'] });
    qc.invalidateQueries({ queryKey: ['trip', trip.id, 'forecast'] });
  };
}

export function useCreateTrip() {
  const setTrip = useSetTrip();
  return useMutation({
    meta: { success: 'Trip planned' },
    mutationFn: (trip: NewTrip) => api.post<TripDetail>('/api/v1/travel/trips', trip).then((r) => r.data),
    onSuccess: setTrip,
  });
}

export function useUpdateTrip(id: string) {
  const setTrip = useSetTrip();
  const qc = useQueryClient();
  return useMutation({
    ...optimistic<TripChanges, TripDetail>(qc, { queryKey: ['trip', id], exact: true }, (t, v) => ({ ...t, ...v }) as TripDetail),
    meta: { success: 'Trip updated' },
    mutationFn: (changes: TripChanges) => api.patch<TripDetail>(`/api/v1/travel/trips/${id}`, changes).then((r) => r.data),
    onSuccess: setTrip,
  });
}

export function useReplanTrip(id: string) {
  const setTrip = useSetTrip();
  return useMutation({
    meta: { success: 'Day plan refreshed' },
    mutationFn: () => api.post<TripDetail>(`/api/v1/travel/trips/${id}/itinerary`).then((r) => r.data),
    onSuccess: setTrip,
  });
}

export function usePackingList(id: string) {
  const qc = useQueryClient();
  return useMutation({
    meta: { success: 'Packing list sent for your approval' },
    mutationFn: () => api.post<Approval>(`/api/v1/travel/trips/${id}/packing`).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['approvals'] });
      qc.invalidateQueries({ queryKey: ['trip', id] });
    },
  });
}

export function useDeleteTrip() {
  const qc = useQueryClient();
  return useMutation({
    meta: { success: 'Trip deleted' },
    mutationFn: (id: string) => api.delete(`/api/v1/travel/trips/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['trips'] }),
  });
}

/** "Thu 17 – Mon 21 Dec", from ISO dates (no time zone shift). */
export function formatTripDates(start: string, end: string): string {
  const d = (iso: string) => new Date(`${iso}T12:00:00Z`);
  const day = (x: Date) => x.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', timeZone: 'UTC' });
  const month = (x: Date) => x.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
  const a = d(start), b = d(end);
  if (start === end) return `${day(a)} ${month(a)}`;
  return month(a) === month(b) ? `${day(a)} – ${day(b)} ${month(b)}` : `${day(a)} ${month(a)} – ${day(b)} ${month(b)}`;
}

export function tripWhen(t: Pick<TripSummary, 'state' | 'days_until'>): string {
  if (t.state === 'past') return 'Past trip';
  if (t.state === 'ongoing') return 'On now';
  if (t.days_until === 1) return 'Tomorrow';
  return `In ${t.days_until} days`;
}

// ---------- Account ----------

export type Account = { email: string; created_at: string; sign_in_methods: string[]; has_password: boolean };

export const useAccount = () => useQuery({ queryKey: ['account'], queryFn: () => get<Account>('/api/v1/me/account') });

export function useChangePassword() {
  return useMutation({
    meta: { success: 'Password changed', silent: true },
    mutationFn: (body: { current_password: string; new_password: string }) => api.post('/api/v1/auth/password', body),
  });
}

export function useEmailExport() {
  return useMutation({
    meta: { success: (_v: void, d: { sent_to: string }) => `Your data is on its way to ${d.sent_to}` },
    mutationFn: () => api.post<{ sent_to: string }>('/api/v1/me/export/email').then((r) => r.data),
  });
}

export function useDeleteAccount() {
  return useMutation({
    meta: { silent: true },
    mutationFn: (body: { confirm_email: string; password?: string }) => api.post('/api/v1/me/delete', body),
  });
}

// ---------- Morning brief and standing rules ----------

export type BriefSection = { key: string; agent: string; title: string; lines: string[] };
export type Brief = { date: string; headline: string; sections: BriefSection[]; sent: boolean };
export type BriefSettings = { brief_enabled: boolean; brief_time: string; brief_sections: string[] };

export type RuleKind = 'reminder' | 'weather' | 'email' | 'health';
export type Rule = {
  id: string; kind: RuleKind; label: string; summary: string;
  params: Record<string, unknown>; enabled: boolean; created_at: string;
};
export type RuleDraft = { kind: RuleKind; params: Record<string, unknown>; summary: string };

export const useBrief = () => useQuery({ queryKey: ['brief'], queryFn: () => get<Brief>('/api/v1/assistant/brief') });

export const useBriefSettings = () =>
  useQuery({ queryKey: ['brief', 'settings'], queryFn: () => get<BriefSettings>('/api/v1/assistant/brief/settings') });

export function useUpdateBriefSettings() {
  const qc = useQueryClient();
  return useMutation({
    meta: { success: 'Brief settings saved' },
    mutationFn: (changes: Partial<BriefSettings>) =>
      api.put<BriefSettings>('/api/v1/assistant/brief/settings', changes).then((r) => r.data),
    ...quickSettings<BriefSettings>(qc, ['brief', 'settings']),
    onSuccess: (data) => {
      qc.setQueryData(['brief', 'settings'], data);
      qc.invalidateQueries({ queryKey: ['brief'], exact: true });
    },
  });
}

export function useSendBriefNow() {
  const qc = useQueryClient();
  return useMutation({
    meta: { success: 'Morning brief sent' },
    mutationFn: () => api.post<Brief>('/api/v1/assistant/brief/now').then((r) => r.data),
    onSuccess: (data) => {
      qc.setQueryData(['brief'], data);
      qc.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

export const useRules = () => useQuery({ queryKey: ['rules'], queryFn: () => get<Rule[]>('/api/v1/assistant/rules') });

export function useParseRule() {
  return useMutation({
    meta: { silent: true },
    mutationFn: (text: string) => api.post<RuleDraft>('/api/v1/assistant/rules/parse', { text }).then((r) => r.data),
  });
}

export function useCreateRule() {
  const qc = useQueryClient();
  return useMutation({
    meta: { success: 'Rule saved' },
    mutationFn: (draft: RuleDraft) =>
      api.post<Rule>('/api/v1/assistant/rules', { kind: draft.kind, params: draft.params }).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['rules'] }),
  });
}

export function useUpdateRule() {
  const qc = useQueryClient();
  return useMutation({
    ...optimistic<{ id: string; enabled?: boolean }, Rule[]>(qc, { queryKey: ['rules'], exact: true },
      (rules, { id, ...changes }) => rules.map((r) => (r.id === id ? { ...r, ...changes } : r))),
    meta: { success: (v: { enabled?: boolean }) => (v.enabled === false ? 'Rule paused' : v.enabled ? 'Rule turned on' : 'Rule updated') },
    mutationFn: ({ id, ...changes }: { id: string; enabled?: boolean }) =>
      api.patch<Rule>(`/api/v1/assistant/rules/${id}`, changes).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['rules'] }),
  });
}

export function useDeleteRule() {
  const qc = useQueryClient();
  return useMutation({
    meta: { success: 'Rule deleted' },
    mutationFn: (id: string) => api.delete(`/api/v1/assistant/rules/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['rules'] }),
  });
}

// ---------- Profile ----------

export function useUpdateProfile() {
  const setUser = useAuth((st) => st.setUser);
  return useMutation({
    meta: { success: 'Profile saved' },
    mutationFn: (changes: { display_name?: string; phone?: string }) =>
      api.patch<User>('/api/v1/me', changes).then((r) => r.data),
    onSuccess: (user) => setUser(user),
  });
}

export const isAdmin = (user: User | null | undefined) => !!user?.roles?.includes('admin');

// ---------- Admin ----------

export type AdminUser = {
  id: string; email: string; display_name: string | null; status: 'active' | 'disabled';
  roles: string[]; sign_in_methods: string[]; created_at: string; last_login_at: string | null;
  email_verified?: boolean;
  /** Has an authenticator app. */
  mfa_enabled?: boolean;
  /** true: required, false: exempt, null: follows the app-wide setting. */
  mfa_override?: boolean | null;
  /** Required right now. */
  mfa_required?: boolean;
};

/** Admin: the next step in the cycle default, required, exempt. */
export const nextMfaOverride = (current: boolean | null | undefined): boolean | null =>
  current == null ? true : current ? false : null;
export type AdminStats = { users: number; active_last_7_days: number; disabled: number; admins: number };
export type AdminJob = {
  name: string; last_run_at: string | null; last_started_at: string | null;
  last_completed_at: string | null; last_duration_ms: number | null;
  last_status: string | null; last_result_count: number | null; last_error_type: string | null;
};
export type AdminJobExecution = {
  id: string; job_name: string; started_at: string; completed_at: string;
  duration_ms: number; status: string; result_count: number; error_type: string | null;
};
export type AdminWorker = {
  worker_id: string; started_at: string; last_seen_at: string;
  poll_seconds: number; status: string; online: boolean;
};
export type AdminAuditEvent = {
  id: string; owner_user_id: string | null; owner_email: string | null;
  actor: string; action: string; target: string | null; created_at: string;
};
export type AdminRequestLog = {
  id: string; request_id: string; method: string; path: string;
  status_code: number; duration_ms: number; occurred_at: string;
};

export type AdminHealth = { name: string; state: 'ok' | 'warn' | 'down' | 'off'; detail: string };
export type AdminOverview = {
  users: number; new_users_7d: number; active_7d: number; admins: number; disabled: number;
  approvals_pending: number; approvals_decided_7d: number; approvals_approved_7d: number;
  alerts_7d: number; alerts_delivered_7d: number; errors_24h: number;
  signins: { day: string; users: number }[];
  agent_usage: { agent: string; count: number }[];
  health: AdminHealth[];
};
export type AdminRole = { name: string; description: string; users: number };

export const useAdminOverview = (enabled = true) =>
  useQuery({
    queryKey: ['admin', 'overview'],
    queryFn: () => get<AdminOverview>('/api/v1/admin/overview'),
    refetchInterval: 30_000,
    enabled,
  });

export const useAdminRoles = () =>
  useQuery({ queryKey: ['admin', 'roles'], queryFn: () => get<AdminRole[]>('/api/v1/admin/roles') });

export type AdminSetting = {
  key: string;
  env_name: string;
  label: string;
  help: string;
  unit: string;
  min: number;
  max: number;
  value: number;
  /** The server's .env value. */
  default: number;
  overridden: boolean;
  updated_at: string | null;
};
export type AdminSettingGroup = { key: string; title: string; settings: AdminSetting[] };

export const useAdminSettings = () =>
  useQuery({ queryKey: ['admin', 'settings'], queryFn: () => get<AdminSettingGroup[]>('/api/v1/admin/settings') });

/** Save several server settings at once; all or nothing. */
export function useSaveAdminSettings() {
  const qc = useQueryClient();
  return useMutation({
    meta: { success: 'Settings saved. They apply within half a minute.' },
    mutationFn: (values: Record<string, number>) =>
      api.put<AdminSettingGroup[]>('/api/v1/admin/settings', { values }).then((r) => r.data),
    onSuccess: (data) => qc.setQueryData(['admin', 'settings'], data),
  });
}

/** Back to the server's .env value. */
export function useResetAdminSetting() {
  const qc = useQueryClient();
  return useMutation({
    meta: { success: 'Back to the .env value' },
    mutationFn: (key: string) => api.delete<AdminSettingGroup[]>(`/api/v1/admin/settings/${key}`).then((r) => r.data),
    onSuccess: (data) => qc.setQueryData(['admin', 'settings'], data),
  });
}

export const useAdminStats = () => useQuery({ queryKey: ['admin', 'stats'], queryFn: () => get<AdminStats>('/api/v1/admin/stats') });

export const useAdminOperations = () =>
  useQuery({
    queryKey: ['admin', 'operations'],
    queryFn: () => get<{ jobs: AdminJob[]; recent_runs: AdminJobExecution[]; workers: AdminWorker[] }>('/api/v1/admin/operations'),
    refetchInterval: 15_000,
  });

export const useAdminAudit = (q: string, limit = 50) =>
  useQuery({
    queryKey: ['admin', 'audit', q, limit],
    queryFn: () => {
      const params = new URLSearchParams({ limit: String(limit) });
      if (q.trim()) params.set('q', q.trim());
      return get<AdminAuditEvent[]>(`/api/v1/admin/audit?${params.toString()}`);
    },
  });

/** One page of a list paged on the server; the total comes in the X-Total-Count header. */
export async function getPage<T>(path: string): Promise<{ items: T[]; total: number }> {
  const res = await api.get<T[]>(path);
  const total = Number(res.headers['x-total-count']);
  return { items: res.data, total: Number.isFinite(total) ? total : res.data.length };
}

export const useAdminAuditPage = (q: string, limit: number, offset: number) =>
  useQuery({
    queryKey: ['admin', 'audit-page', q, limit, offset],
    queryFn: () => {
      const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
      if (q.trim()) params.set('q', q.trim());
      return getPage<AdminAuditEvent>(`/api/v1/admin/audit?${params.toString()}`);
    },
    placeholderData: keepPreviousData,
  });

export const useAdminRequestLogs = (q: string, statusCode: string, limit = 25, offset = 0) =>
  useQuery({
    queryKey: ['admin', 'request-logs', q, statusCode, limit, offset],
    queryFn: () => {
      const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
      if (q.trim()) params.set('q', q.trim());
      if (/^[1-5]\d\d$/.test(statusCode)) params.set('status_code', statusCode);
      return getPage<AdminRequestLog>(`/api/v1/admin/request-logs?${params.toString()}`);
    },
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  });

export type UserSort = { key: 'name' | 'created_at' | 'last_login_at'; asc: boolean };

export const useAdminUsers = (q: string, role: string | null, page?: { limit: number; offset: number; sort?: UserSort }, mfa: 'on' | 'off' | null = null) =>
  useQuery({
    queryKey: ['admin', 'users', q, role, mfa, page],
    queryFn: () => {
      const params = new URLSearchParams({ limit: String(page?.limit ?? 100), offset: String(page?.offset ?? 0) });
      if (q.trim()) params.set('q', q.trim());
      if (role) params.set('role', role);
      if (mfa) params.set('mfa', mfa);
      if (page?.sort) {
        params.set('sort', page.sort.key);
        params.set('order', page.sort.asc ? 'asc' : 'desc');
      }
      return get<{ total: number; users: AdminUser[] }>(`/api/v1/admin/users?${params.toString()}`);
    },
    placeholderData: keepPreviousData,
  });

function useInvalidateAdmin() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['admin'] });
}

export function useChangeRole() {
  const invalidate = useInvalidateAdmin();
  return useMutation({
    meta: { success: (v: { grant: boolean }) => (v.grant ? 'Admin role given' : 'Admin role removed') },
    mutationFn: ({ id, role, grant }: { id: string; role: string; grant: boolean }) =>
      api.post<AdminUser>(`/api/v1/admin/users/${id}/roles`, { role, grant }).then((r) => r.data),
    onSuccess: invalidate,
  });
}

export function useChangeStatus() {
  const invalidate = useInvalidateAdmin();
  return useMutation({
    meta: { success: (v: { status: 'active' | 'disabled' }) => (v.status === 'disabled' ? 'Account disabled' : 'Account enabled') },
    mutationFn: ({ id, status }: { id: string; status: 'active' | 'disabled' }) =>
      api.post<AdminUser>(`/api/v1/admin/users/${id}/status`, { status }).then((r) => r.data),
    onSuccess: invalidate,
  });
}

export function useChangeMfa() {
  const invalidate = useInvalidateAdmin();
  return useMutation({
    meta: { success: (v: { reset?: boolean }) => (v.reset ? 'Two-step sign-in reset' : 'Two-step setting saved') },
    mutationFn: ({ id, override, reset }: { id: string; override: boolean | null; reset?: boolean }) =>
      api.post<AdminUser>(`/api/v1/admin/users/${id}/mfa`, { override, reset: !!reset }).then((r) => r.data),
    onSuccess: invalidate,
  });
}

export type BulkChange = { kind: 'status'; status: 'active' | 'disabled' } | { kind: 'mfa'; override: boolean | null };

/** The same change for several people at once. Each is sent on its own, so one failing (say, the last admin) doesn't stop the rest. */
export function useBulkChange() {
  const invalidate = useInvalidateAdmin();
  return useMutation({
    mutationFn: async ({ ids, change }: { ids: string[]; change: BulkChange }) => {
      const results = await Promise.allSettled(ids.map((id) => (change.kind === 'status'
        ? api.post(`/api/v1/admin/users/${id}/status`, { status: change.status })
        : api.post(`/api/v1/admin/users/${id}/mfa`, { override: change.override, reset: false }))));
      return { done: results.filter((r) => r.status === 'fulfilled').length, failed: results.filter((r) => r.status === 'rejected').length };
    },
    onSettled: invalidate,
  });
}

// ---------- Admin: agents, services and usage ----------

export type UsageTokens = {
  calls: number; errors: number; prompt_tokens: number; completion_tokens: number;
  cost_usd: number; unpriced_calls: number; avg_latency_ms: number | null;
};
export type UsageService = { service: string; calls: number; errors: number; avg_latency_ms: number | null };
export type UsageAgent = {
  key: string; title: string; description: string; phase: number | null; max_autonomy: string | null;
  capabilities: string[]; services: { key: string; label: string; configured: boolean }[];
  activity: { tasks: number; approvals: number; alerts: number };
  llm: UsageTokens; api: UsageService[];
};
export type UsageServiceInfo = {
  key: string; label: string; purpose: string; pricing: string; configured: boolean; endpoint: string | null;
  used_by: string[]; calls: number; errors: number; avg_latency_ms: number | null;
  last_call_at: string | null; last_error_at: string | null;
};
export type UsageModel = {
  model: string; profiles: string[]; calls: number; prompt_tokens: number; completion_tokens: number;
  input_per_million: number | null; output_per_million: number | null; cost_usd: number | null;
};
export type UsageDay = { day: string; llm_calls: number; prompt_tokens: number; completion_tokens: number; cost_usd: number; api_calls: number };
export type AdminUsage = {
  days: number; since: string; totals: UsageTokens; api_calls: number; api_errors: number;
  daily: UsageDay[]; agents: UsageAgent[]; services: UsageServiceInfo[]; models: UsageModel[];
};

export type AssistantUsage = {
  days: number; model: string | null; messages: number; replies: number; model_calls: number; errors: number;
  conversations: number; active_users: number; prompt_tokens: number; completion_tokens: number;
  tokens_per_message: number; avg_call_ms: number | null; cost_usd: number | null;
  by_day: { day: string; messages: number; prompt_tokens: number; completion_tokens: number }[];
  top_users: { user_id: string; name: string | null; email: string; messages: number; prompt_tokens: number; completion_tokens: number }[];
  recent: { at: string; user: string; conversation_id: string; step: 'lookup' | 'reply'; tools: string[]; model: string | null;
    prompt_tokens: number; completion_tokens: number; latency_ms: number }[];
};

export const useAssistantUsage = (days: number) =>
  useQuery({
    queryKey: ['admin', 'usage', 'assistant', days],
    queryFn: () => get<AssistantUsage>(`/api/v1/admin/usage/assistant?days=${days}`),
    refetchInterval: 60_000,
  });

export const useAdminUsage = (days: number) =>
  useQuery({
    queryKey: ['admin', 'usage', days],
    queryFn: () => get<AdminUsage>(`/api/v1/admin/usage?days=${days}`),
    refetchInterval: 60_000,
  });

export function useSetModelPrice() {
  const qc = useQueryClient();
  return useMutation({
    meta: { success: (v: { model: string }) => `Price saved for ${v.model}` },
    mutationFn: (body: { model: string; input_per_million: number; output_per_million: number }) =>
      api.put('/api/v1/admin/usage/prices', body).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'usage'] }),
  });
}

// ---------- confirming the email address ----------

/** Seconds to wait before another code can be sent, from a 429's Retry-After. */
export function retryAfter(error: unknown): number {
  const response = (error as { response?: { status?: number; headers?: Record<string, string> } })?.response;
  if (response?.status !== 429) return 0;
  const seconds = Number(response.headers?.['retry-after']);
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 60;
}

export function useSendEmailCode() {
  const setUser = useAuth((st) => st.setUser);
  return useMutation({
    mutationFn: async () =>
      (await api.post<{ status: 'sent' | 'already'; retry_after: number }>('/api/v1/auth/email/code')).data,
    // The screen shows its own errors, and a 429 is the countdown rather than an error.
    meta: { silent: true },
    onSuccess: (data) => {
      // Confirmed on another device already: catch up here.
      const user = useAuth.getState().user;
      if (data.status === 'already' && user && !user.email_verified) setUser({ ...user, email_verified: true });
    },
  });
}

export function useVerifyEmail() {
  const setUser = useAuth((st) => st.setUser);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (code: string) => (await api.post<User>('/api/v1/auth/email/verify', { code })).data,
    meta: { silent: true },  // shown under the code box
    onSuccess: (user) => {
      setUser(user);
      qc.invalidateQueries({ queryKey: ['account'] });
    },
  });
}

// ---------- trusted devices (skip the emailed sign-in confirmation) ----------

export type TrustedDevice = {
  id: string;
  label: string | null;
  created_at: string;
  last_used_at: string;
  expires_at: string;
  this_device: boolean;
};

export function useTrustedDevices(enabled = true) {
  return useQuery({
    queryKey: ['trusted-devices'],
    enabled,
    queryFn: async () => {
      // The website's own device is known from its cookie; the phone says which token it holds.
      const token = await savedDeviceToken();
      const { data } = await api.get<TrustedDevice[]>('/api/v1/auth/devices', {
        headers: token ? { 'X-Device-Token': token } : undefined,
      });
      return data;
    },
  });
}

export function useForgetDevice() {
  const qc = useQueryClient();
  return useMutation({
    meta: { success: (id: unknown) => (id === 'all' ? 'Every device will confirm by email next time' : 'Device removed') },
    mutationFn: (id: string) => api.delete(id === 'all' ? '/api/v1/auth/devices' : `/api/v1/auth/devices/${id}`),
    onSettled: () => qc.invalidateQueries({ queryKey: ['trusted-devices'] }),
  });
}

// ---------- Announcements ----------

export type Announcement = { id: string; title: string; message: string; level: 'info' | 'warning'; created_at: string; expires_at: string | null };

/** What the admins have announced and is still running. Shown once per person, by the notification centre. */
export const useAnnouncements = (enabled = true) =>
  useQuery({
    queryKey: ['announcements'],
    queryFn: () => get<Announcement[]>('/api/v1/announcements'),
    enabled,
    refetchInterval: 5 * 60_000,
  });

export type AdminAnnouncement = Announcement & { seen_count: number; audience: number };
export type AnnouncementReaders = { seen: { name: string; email: string; seen_at: string }[]; not_seen: number };

export const useAdminAnnouncements = () =>
  useQuery({ queryKey: ['admin', 'announcements'], queryFn: () => get<AdminAnnouncement[]>('/api/v1/admin/announcements') });

export const useAnnouncementReaders = (id: string, enabled: boolean) =>
  useQuery({ queryKey: ['admin', 'announcements', id, 'readers'], enabled,
    queryFn: () => get<AnnouncementReaders>(`/api/v1/admin/announcements/${id}/readers`) });

/** Tell the server this person was shown the announcement (so admins can see who read it). Best effort. */
export const markAnnouncementSeen = (id: string) => api.post(`/api/v1/announcements/${id}/seen`).catch(() => undefined);

export function usePostAnnouncement() {
  const qc = useQueryClient();
  return useMutation({
    meta: { success: 'Announcement posted' },
    mutationFn: (body: { title: string; message: string; level: 'info' | 'warning'; days: number }) =>
      api.post<Announcement>('/api/v1/admin/announcements', body).then((r) => r.data),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['admin', 'announcements'] }); void qc.invalidateQueries({ queryKey: ['announcements'] }); },
  });
}

export function useDeleteAnnouncement() {
  const qc = useQueryClient();
  return useMutation({
    meta: { success: 'Announcement removed' },
    mutationFn: (id: string) => api.delete(`/api/v1/admin/announcements/${id}`),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['admin', 'announcements'] }); void qc.invalidateQueries({ queryKey: ['announcements'] }); },
  });
}

// ---------- Documents ----------

export type DocCategory = 'health' | 'travel' | 'personal' | 'other';
export type UserDocument = {
  id: string; title: string; filename: string; category: DocCategory; mime: string; size_bytes: number;
  status: 'processing' | 'ready' | 'failed'; error: string | null; pages: number | null; created_at: string;
};
/** Which kinds of document the assistant may read in the chat. */
export type DocumentSettings = Record<DocCategory, boolean>;

export const useDocuments = () => useQuery({ queryKey: ['documents'], queryFn: () => get<UserDocument[]>('/api/v1/documents') });

export function useUploadDocument() {
  const qc = useQueryClient();
  return useMutation({
    meta: { success: 'Document added' },
    mutationFn: async ({ file, category, title }: { file: PickedFile; category: DocCategory; title: string }) => {
      const form = new FormData();
      form.append('category', category);
      if (title.trim()) form.append('title', title.trim());
      if (Platform.OS === 'web' && file.file) form.append('file', file.file, file.name);
      else form.append('file', { uri: file.uri, name: file.name, type: file.type } as unknown as Blob);
      // On the web the browser sets the multipart boundary itself.
      return api.post<UserDocument>('/api/v1/documents', form, {
        timeout: AI_TIMEOUT_MS,
        ...(Platform.OS === 'web' ? {} : { headers: { 'Content-Type': 'multipart/form-data' } }),
      }).then((r) => r.data);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['documents'] }),
  });
}

export function useDeleteDocument() {
  const qc = useQueryClient();
  return useMutation({
    meta: { success: 'Document deleted' },
    mutationFn: (id: string) => api.delete(`/api/v1/documents/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['documents'] }),
  });
}

export const useDocumentSettings = () =>
  useQuery({ queryKey: ['documents', 'settings'], queryFn: () => get<DocumentSettings>('/api/v1/documents/settings') });

export function useSaveDocumentSettings() {
  const qc = useQueryClient();
  return useMutation({
    meta: { success: 'Saved' },
    mutationFn: (body: DocumentSettings) => api.put<DocumentSettings>('/api/v1/documents/settings', body).then((r) => r.data),
    onSuccess: (data) => qc.setQueryData(['documents', 'settings'], data),
  });
}

/** Website only: fetches the file with the sign-in and saves it. */
export async function downloadDocument(doc: UserDocument) {
  const res = await api.get<Blob>(`/api/v1/documents/${doc.id}/file`, { responseType: 'blob' });
  const url = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = doc.filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
