import { create } from 'zustand';

/** Short-lived messages after an action ("Task added", "Couldn't save"). Shown by components/toaster.tsx. */

export type ToastTone = 'success' | 'error' | 'info' | 'warning';
/** `title` makes it a notification (bold first line); `href` makes it open that page when tapped. */
export type ToastOptions = { title?: string; href?: string; ms?: number };
export type Toast = { id: number; message: string; tone: ToastTone } & ToastOptions;

type ToastState = {
  toasts: Toast[];
  show: (message: string, tone?: ToastTone, options?: ToastOptions) => void;
  dismiss: (id: number) => void;
};

let nextId = 1;
const SHOWN_FOR_MS = { success: 3500, info: 3500, warning: 8000, error: 6000 } as const;

export const useToasts = create<ToastState>((set, get) => ({
  toasts: [],
  show: (message, tone = 'success', options = {}) => {
    const id = nextId++;
    // Newest last; keep at most four on screen.
    set({ toasts: [...get().toasts.filter((t) => t.message !== message), { id, message, tone, ...options }].slice(-4) });
    setTimeout(() => get().dismiss(id), options.ms ?? SHOWN_FOR_MS[tone]);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}));

export const toast = {
  success: (message: string) => useToasts.getState().show(message, 'success'),
  error: (message: string) => useToasts.getState().show(message, 'error'),
  info: (message: string, options?: ToastOptions) => useToasts.getState().show(message, 'info', options),
  warning: (message: string, options?: ToastOptions) => useToasts.getState().show(message, 'warning', options),
};

/**
 * What a mutation announces when it finishes. Set as `meta` on useMutation:
 * success is a message or a function of the variables and result; `silent` skips the
 * error toast for actions that show their own error inline.
 */
export type MutationToastMeta = {
  success?: string | ((variables: never, data: never) => string | null);
  silent?: boolean;
};

declare module '@tanstack/react-query' {
  interface Register {
    mutationMeta: MutationToastMeta;
  }
}
