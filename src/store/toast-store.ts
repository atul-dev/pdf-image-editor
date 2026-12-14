import { create } from 'zustand';

export type ToastVariant = 'default' | 'success' | 'error' | 'warning';

export interface Toast {
  id: number;
  title: string;
  description?: string;
  variant: ToastVariant;
}

interface ToastState {
  toasts: Toast[];
  push(toast: Omit<Toast, 'id'>, durationMs?: number): number;
  dismiss(id: number): void;
}

let nextToastId = 1;

export const useToastStore = create<ToastState>()((set, get) => ({
  toasts: [],
  push(toast, durationMs) {
    const id = nextToastId++;
    set({ toasts: [...get().toasts.slice(-3), { ...toast, id }] });
    const duration = durationMs ?? (toast.variant === 'error' ? 9000 : 4500);
    if (duration > 0) setTimeout(() => get().dismiss(id), duration);
    return id;
  },
  dismiss(id) {
    set({ toasts: get().toasts.filter((t) => t.id !== id) });
  },
}));

export const toast = {
  success: (title: string, description?: string) => useToastStore.getState().push({ title, description, variant: 'success' }),
  error: (title: string, description?: string) => useToastStore.getState().push({ title, description, variant: 'error' }),
  warning: (title: string, description?: string) => useToastStore.getState().push({ title, description, variant: 'warning' }),
  info: (title: string, description?: string) => useToastStore.getState().push({ title, description, variant: 'default' }),
};
