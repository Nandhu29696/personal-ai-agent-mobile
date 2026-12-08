import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { useAuth } from '@/core/auth-store';
import { getToken, setToken } from '@/core/token-storage';
import { markAnnouncementSeen, useAnnouncements, useApprovals, usePreferences, useReminders } from '@/core/queries';
import { toast } from '@/core/toast';

/**
 * In-app notifications, shown as pop-ups while the app is open:
 *  - a welcome when you arrive (just signed in, or opened the app with a session still valid),
 *  - actions waiting for your OK,
 *  - reminders when they fall due (held during your quiet hours, like every other reminder),
 *  - announcements from the admins, once each,
 *  - the connection dropping and coming back.
 * Messages about something you just did ("Task added") come from the action itself.
 */
export function NotificationCentre() {
  const user = useAuth((s) => s.user);
  const entry = useAuth((s) => s.entry);
  const userId = user?.id;
  const approvals = useApprovals();
  const announcements = useAnnouncements(!!userId);
  const reminders = useReminders();
  const prefs = usePreferences();

  // ---- welcome, once per visit ----
  const welcomed = useRef<string | null>(null);
  useEffect(() => {
    if (!userId || welcomed.current === userId) return;
    welcomed.current = userId;
    const first = (user?.display_name ?? '').trim().split(/\s+/)[0];
    const who = first || 'there';
    if (entry === 'signin') toast.success(`Welcome back, ${who}!`);
    else toast.info(`Welcome back, ${who}. You’re still signed in.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // ---- actions waiting for your OK, once per visit ----
  const askedAbout = useRef(false);
  useEffect(() => {
    if (askedAbout.current || !approvals.data) return;
    askedAbout.current = true;
    const waiting = approvals.data.length;
    if (waiting) {
      toast.info(`${waiting} ${waiting === 1 ? 'action is' : 'actions are'} waiting for your OK.`,
        { title: 'Approvals', href: '/approvals', ms: 8000 });
    }
  }, [approvals.data]);

  // ---- announcements: each one once per person on this device ----
  useEffect(() => {
    if (!userId || !announcements.data) return;
    let live = true;
    (async () => {
      const key = `announcements_seen_${userId}`;
      let seen: string[] = [];
      try { seen = JSON.parse((await getToken(key)) ?? '[]') as string[]; } catch { /* start fresh */ }
      const fresh = announcements.data.filter((a) => !seen.includes(a.id)).reverse();
      if (!live || !fresh.length) return;
      for (const a of fresh) {
        const show = a.level === 'warning' ? toast.warning : toast.info;
        show(a.message, { title: a.title, ms: 12_000 });
        void markAnnouncementSeen(a.id);
      }
      await setToken(key, JSON.stringify([...seen, ...fresh.map((a) => a.id)].slice(-50)));
    })();
    return () => { live = false; };
  }, [userId, announcements.data]);

  // ---- reminders that fall due while the app is open ----
  const remindedIds = useRef(new Set<string>());
  const inQuiet = () => {
    const p = prefs.data;
    if (!p?.quiet_hours_enabled) return false;
    const now = new Date();
    const minutes = now.getHours() * 60 + now.getMinutes();
    const [sh, sm] = p.quiet_start.split(':').map(Number);
    const [eh, em] = p.quiet_end.split(':').map(Number);
    const start = sh * 60 + sm;
    const end = eh * 60 + em;
    return start <= end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
  };
  useEffect(() => {
    if (!userId) return;
    const check = () => {
      if (inQuiet()) return;
      const now = Date.now();
      for (const r of reminders.data ?? []) {
        if (r.status !== 'scheduled' || remindedIds.current.has(r.id)) continue;
        const at = new Date(r.remind_at).getTime();
        // Only ones that fell due in the last hour: older ones were missed, not new.
        if (at <= now && now - at < 3_600_000) {
          remindedIds.current.add(r.id);
          toast.info(r.title, { title: 'Reminder', href: '/tasks', ms: 15_000 });
        }
      }
    };
    check();
    const timer = setInterval(check, 15_000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, reminders.data, prefs.data]);

  // ---- connection lost and back (website) ----
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const off = () => toast.warning('You’re offline. Changes will wait until the connection is back.', { title: 'No connection', ms: 8000 });
    const on = () => toast.success('You’re back online.');
    window.addEventListener('offline', off);
    window.addEventListener('online', on);
    return () => { window.removeEventListener('offline', off); window.removeEventListener('online', on); };
  }, []);

  return null;
}
