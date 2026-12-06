/** React Query hooks for the Health & Wellness Agent (backend: app/api/v1/health.py). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from './api';
import { optimistic } from './queries';
import type { SyncItem, SyncSource } from './health-sync';

export type HealthProfile = {
  enabled: boolean;
  consented_at: string | null;
  water_goal_ml: number;
  sleep_goal_min: number;
  exercise_goal_min: number;
  include_in_brief: boolean;
  /** Name medicines and appointments in alerts (they can show on a lock screen). */
  alert_details: boolean;
  ai_tips: boolean;
  steps_goal: number;
  sync_source: SyncSource | null;
  last_synced_at: string | null;
  /** Watches, rings and apps whose data came in through the phone. */
  devices: HealthDevice[];
};

export type HealthDevice = { name: string; last_seen: string; kinds: string[] };

export type HeartRateDay = { day: string; avg: number; min: number | null; max: number | null; resting: number | null };

export type Vitals = {
  heart_rate: HeartRateDay | null;
  /** Average blood oxygen (SpO2) %, latest day. */
  oxygen: number | null;
  oxygen_day: string | null;
  heart_week: HeartRateDay[];
};

export type VitalKind = 'blood_pressure' | 'pulse' | 'blood_sugar' | 'temperature';
export type LogKind = 'water' | 'meal' | 'sleep' | 'exercise' | 'weight' | 'mood' | 'steps' | VitalKind;
export const VITAL_KINDS: VitalKind[] = ['blood_pressure', 'pulse', 'blood_sugar', 'temperature'];
export type SugarContext = 'fasting' | 'before_meal' | 'after_meal' | 'bedtime' | 'random';
export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export type HealthLog = {
  id: string;
  kind: LogKind;
  logged_at: string;
  amount: number | null;
  meal_slot: MealSlot | null;
  note: string | null;
  data: Record<string, unknown>;
};

export type Dose = {
  id: string;
  medication_id: string;
  name: string;
  dose: string | null;
  scheduled_at: string;
  status: 'pending' | 'taken' | 'skipped' | 'missed';
  taken_at: string | null;
};

export type AppointmentKind = 'checkup' | 'test' | 'dental' | 'eye' | 'other';

export type Appointment = {
  id: string;
  title: string;
  starts_at: string;
  place: string | null;
  notes: string | null;
  status: 'upcoming' | 'done' | 'cancelled';
  doctor: string | null;
  specialty: string | null;
  phone: string | null;
  kind: AppointmentKind;
};

export type AppointmentInput = {
  title: string;
  starts_at: string;
  place?: string;
  notes?: string;
  doctor?: string;
  specialty?: string;
  phone?: string;
  kind?: AppointmentKind;
};

export type BloodGroup = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-';

/** Facts the person keeps to hand. Shown back as typed; nothing reads or judges them. */
export type MedicalInfo = {
  height_cm: number | null;
  birth_date: string | null;
  blood_group: BloodGroup | null;
  allergies: string[];
  conditions: string[];
  emergency_contact: { name: string; phone: string; relation: string | null } | null;
  updated_at?: string | null;
};

export type Tip = { key: string; title: string; why: string; source: 'ai' | 'rule' };

export type HealthToday = {
  date: string;
  goals: HealthProfile;
  water_ml: number;
  exercise_min: number;
  sleep_min: number | null;
  steps: number;
  meals: HealthLog[];
  doses: Dose[];
  tips: Tip[];
  disclaimer: string;
  appointments: Appointment[];
  refills: string[];
  vitals: Vitals;
};

export type HealthDay = { date: string; water_ml: number; exercise_min: number; sleep_min: number | null; steps: number };

/** A draft from plain words; post it (without `label`) to log it. */
export type LogDraft = LogInput & { label: string };

export type WorkoutGoal = 'general' | 'strength' | 'endurance' | 'flexibility';
export type WorkoutInput = { goal: WorkoutGoal; days: number[]; time: string; minutes: number; weeks: number };
export type WorkoutProposal = {
  approval_id: string;
  summary: string;
  sessions: { title: string; minutes: number; due_at: string }[];
};

export type HealthReport = {
  start: string;
  end: string;
  days: HealthDay[];
  goals: { water_ml: number; sleep_min: number; exercise_min: number; steps: number };
  averages: { water_ml: number | null; sleep_min: number | null; exercise_min: number | null; steps: number | null };
  goal_days: { water: number; sleep: number; exercise: number; steps: number | null };
  doses: { taken: number; total: number };
  appointments_next_week: number;
  highlights: string[];
  disclaimer: string;
};

export type DayMark = { date: string; status: 'taken' | 'late' | 'missed' | 'skipped' | 'pending' | 'none' };

export type Medication = {
  id: string;
  name: string;
  dose: string | null;
  times: string[];
  weekdays: number[];
  start_date: string;
  end_date: string | null;
  pills_left: number | null;
  refill_at: number | null;
  missed_alert: boolean;
  active: boolean;
  needs_refill: boolean;
  purpose: string | null;
  prescribed_by: string | null;
  instructions: string | null;
  last_7_days: DayMark[];
};

export type LogInput = {
  kind: LogKind;
  amount?: number;
  meal_slot?: MealSlot;
  note?: string;
  logged_at?: string;
  sleep_start?: string;
  quality?: number;
  systolic?: number;
  diastolic?: number;
  unit?: 'mg/dL' | 'mmol/L' | 'C' | 'F';
  context?: SugarContext;
};

export type MedicationInput = {
  name: string;
  dose?: string | null;
  times: string[];
  weekdays?: number[];
  end_date?: string | null;
  pills_left?: number | null;
  refill_at?: number | null;
  missed_alert?: boolean;
  purpose?: string | null;
  prescribed_by?: string | null;
  instructions?: string | null;
};

const KEYS = ['health'];

function useRefresh() {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: KEYS }), qc.invalidateQueries({ queryKey: ['brief'] })]);
}

export function useHealthProfile() {
  return useQuery({
    queryKey: ['health', 'profile'],
    queryFn: () => api.get<HealthProfile>('/api/v1/health/profile').then((r) => r.data),
  });
}

export function useUpdateHealthProfile() {
  const refresh = useRefresh();
  const qc = useQueryClient();
  return useMutation({
    ...optimistic<Partial<HealthProfile>, HealthProfile>(qc, { queryKey: ['health', 'profile'], exact: true }, (p, v) => ({ ...p, ...v })),
    meta: {
      success: (v: Partial<HealthProfile>) =>
        v.enabled === true ? 'Health agent turned on' : v.enabled === false ? 'Health agent turned off' : 'Saved',
    },
    mutationFn: (body: Partial<HealthProfile>) => api.put<HealthProfile>('/api/v1/health/profile', body).then((r) => r.data),
    onSuccess: refresh,
  });
}

export function useHealthToday(enabled: boolean) {
  return useQuery({
    queryKey: ['health', 'today'],
    queryFn: () => api.get<HealthToday>('/api/v1/health/today').then((r) => r.data),
    enabled,
    refetchInterval: 60_000,
  });
}

export function useHealthWeek(enabled: boolean) {
  return useQuery({
    queryKey: ['health', 'week'],
    queryFn: () => api.get<HealthDay[]>('/api/v1/health/week').then((r) => r.data),
    enabled,
  });
}

const LOGGED: Record<LogKind, string> = {
  water: 'Water logged', meal: 'Meal logged', sleep: 'Sleep logged', exercise: 'Exercise logged',
  weight: 'Weight logged', mood: 'Mood logged', steps: 'Steps logged',
  blood_pressure: 'Blood pressure saved', pulse: 'Pulse saved', blood_sugar: 'Blood sugar saved',
  temperature: 'Temperature saved',
};

export function useAddLog() {
  const refresh = useRefresh();
  return useMutation({
    meta: { success: (v: LogInput) => (v.kind === 'water' && v.amount ? `+${v.amount} ml water` : LOGGED[v.kind]) },
    mutationFn: (body: LogInput) => api.post<HealthLog>('/api/v1/health/logs', body).then((r) => r.data),
    onSuccess: refresh,
  });
}

export function useDeleteLog() {
  const refresh = useRefresh();
  return useMutation({
    meta: { success: 'Entry removed' },
    mutationFn: (id: string) => api.delete(`/api/v1/health/logs/${id}`),
    onSuccess: refresh,
  });
}

export function useMarkDose() {
  const refresh = useRefresh();
  return useMutation({
    meta: {
      success: (v: { status: Dose['status'] }) =>
        v.status === 'taken' ? 'Marked as taken' : v.status === 'skipped' ? 'Dose skipped' : 'Dose reset',
    },
    mutationFn: ({ id, status }: { id: string; status: 'taken' | 'skipped' | 'pending' }) =>
      api.post<Dose>(`/api/v1/health/doses/${id}`, { status }).then((r) => r.data),
    onSuccess: refresh,
  });
}

export function useMedications(enabled: boolean) {
  return useQuery({
    queryKey: ['health', 'medications'],
    queryFn: () => api.get<Medication[]>('/api/v1/health/medications').then((r) => r.data),
    enabled,
  });
}

export function useAddMedication() {
  const refresh = useRefresh();
  return useMutation({
    meta: { success: (v: MedicationInput) => `${v.name} added` },
    mutationFn: (body: MedicationInput) => api.post<Medication>('/api/v1/health/medications', body).then((r) => r.data),
    onSuccess: refresh,
  });
}

export function useUpdateMedication() {
  const refresh = useRefresh();
  return useMutation({
    meta: {
      success: (v: { changes: Partial<MedicationInput> & { active?: boolean } }) =>
        v.changes.active === false ? 'Medicine paused' : v.changes.active === true ? 'Medicine resumed' : 'Medicine updated',
    },
    mutationFn: ({ id, changes }: { id: string; changes: Partial<MedicationInput> & { active?: boolean } }) =>
      api.patch<Medication>(`/api/v1/health/medications/${id}`, changes).then((r) => r.data),
    onSuccess: refresh,
  });
}

export function useDeleteMedication() {
  const refresh = useRefresh();
  return useMutation({
    meta: { success: 'Medicine removed' },
    mutationFn: (id: string) => api.delete(`/api/v1/health/medications/${id}`),
    onSuccess: refresh,
  });
}

export function useAppointments(enabled: boolean) {
  return useQuery({
    queryKey: ['health', 'appointments'],
    queryFn: () => api.get<Appointment[]>('/api/v1/health/appointments').then((r) => r.data),
    enabled,
  });
}

export function useAddAppointment() {
  const refresh = useRefresh();
  return useMutation({
    meta: { success: 'Appointment added' },
    mutationFn: (body: AppointmentInput) =>
      api.post<Appointment>('/api/v1/health/appointments', body).then((r) => r.data),
    onSuccess: refresh,
  });
}

export function useUpdateAppointment() {
  const refresh = useRefresh();
  return useMutation({
    meta: {
      success: (v: { changes: Partial<Appointment> }) =>
        v.changes.status === 'done' ? 'Marked as done' : v.changes.status === 'cancelled' ? 'Appointment cancelled' : 'Appointment updated',
    },
    mutationFn: ({ id, changes }: { id: string; changes: Partial<Appointment> }) =>
      api.patch<Appointment>(`/api/v1/health/appointments/${id}`, changes).then((r) => r.data),
    onSuccess: refresh,
  });
}

export function useDeleteAppointment() {
  const refresh = useRefresh();
  return useMutation({
    meta: { success: 'Appointment removed' },
    mutationFn: (id: string) => api.delete(`/api/v1/health/appointments/${id}`),
    onSuccess: refresh,
  });
}

/** Vitals typed in over the last `days` days, newest first. */
export function useVitals(enabled: boolean, days = 90) {
  return useQuery({
    queryKey: ['health', 'vitals', days],
    enabled,
    queryFn: () =>
      api.get<HealthLog[]>('/api/v1/health/logs', {
        params: { days, kind: VITAL_KINDS },
        // ?kind=pulse&kind=blood_pressure, the way the server reads a list
        paramsSerializer: { indexes: null },
      }).then((r) => r.data),
  });
}

export function useMedicalInfo(enabled: boolean) {
  return useQuery({
    queryKey: ['health', 'medical'],
    enabled,
    queryFn: () => api.get<MedicalInfo>('/api/v1/health/medical').then((r) => r.data),
  });
}

export function useSaveMedicalInfo() {
  const qc = useQueryClient();
  return useMutation({
    meta: { success: 'Medical info saved' },
    mutationFn: (body: Omit<MedicalInfo, 'updated_at'>) => api.put<MedicalInfo>('/api/v1/health/medical', body).then((r) => r.data),
    onSuccess: (data) => qc.setQueryData(['health', 'medical'], data),
  });
}

export function useParseHealthText() {
  return useMutation({
    mutationFn: (text: string) =>
      api.post<{ entries: LogDraft[]; used_ai: boolean }>('/api/v1/health/parse', { text }).then((r) => r.data),
  });
}

/**
 * Logs every kept draft one by one, saying after each which one is saved (so a failure part
 * way leaves only the rest to log, not everything again), then refreshes once, either way.
 */
export function useLogDrafts() {
  const refresh = useRefresh();
  return useMutation({
    meta: { success: ({ drafts: v }: { drafts: LogDraft[] }) => (v.length === 1 ? v[0].label : `${v.length} entries logged`) },
    mutationFn: async ({ drafts, onLogged }: { drafts: LogDraft[]; onLogged?: (index: number) => void }) => {
      for (const [i, { label: _label, ...body }] of drafts.entries()) {
        await api.post('/api/v1/health/logs', body);
        onLogged?.(i);
      }
    },
    onSettled: refresh,
  });
}

export function useProposeWorkout() {
  const qc = useQueryClient();
  return useMutation({
    meta: { success: 'Plan sent to Approvals' },
    mutationFn: (body: WorkoutInput) => api.post<WorkoutProposal>('/api/v1/health/workout-plan', body).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['approvals'] }),
  });
}

export function useHealthReport(weeksBack: number) {
  return useQuery({
    queryKey: ['health', 'report', weeksBack],
    queryFn: () => api.get<HealthReport>('/api/v1/health/report', { params: { weeks_back: weeksBack } }).then((r) => r.data),
  });
}

export function useSyncHealth() {
  const refresh = useRefresh();
  return useMutation({
    // Quiet: the automatic sync runs in the background; "Sync now" says how it went itself.
    meta: { silent: true },
    mutationFn: (body: { source: SyncSource; items: SyncItem[] }) =>
      api.post<{ received: number; saved: number; last_synced_at: string }>('/api/v1/health/sync', body).then((r) => r.data),
    onSuccess: refresh,
  });
}

export function useStopSync() {
  const refresh = useRefresh();
  return useMutation({
    meta: { success: (removeData: boolean) => (removeData ? 'Sync stopped and synced data removed' : 'Sync stopped') },
    mutationFn: (removeData: boolean) =>
      api.delete<HealthProfile>('/api/v1/health/sync', { params: { remove_data: removeData } }).then((r) => r.data),
    onSuccess: refresh,
  });
}

// ---- small helpers shared by the screens ----

export const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function minutesText(min: number | null | undefined): string {
  if (min == null) return '–';
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? `${h} h${m ? ` ${m} m` : ''}` : `${m} min`;
}

export function litres(ml: number): string {
  const l = (ml / 1000).toFixed(ml % 1000 === 0 ? 0 : 2);
  return `${l.includes('.') ? l.replace(/0$/, '') : l} L`;
}

export function timeOf(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/** Bed and wake "HH:MM" typed today -> ISO times: wake is the latest past time, bed before it. */
export function sleepWindow(bed: string, wake: string, now = new Date()): { start: string; end: string } | null {
  if (!HHMM.test(bed) || !HHMM.test(wake)) return null;
  const [wh, wm] = wake.split(':').map(Number);
  const [bh, bm] = bed.split(':').map(Number);
  const end = new Date(now);
  end.setHours(wh, wm, 0, 0);
  if (end > now) end.setDate(end.getDate() - 1);
  const start = new Date(end);
  start.setHours(bh, bm, 0, 0);
  if (start >= end) start.setDate(start.getDate() - 1);
  return { start: start.toISOString(), end: end.toISOString() };
}
