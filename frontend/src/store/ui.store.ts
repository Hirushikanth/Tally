import { create } from 'zustand';

interface UIState {
  // Active trip shown in the dashboard
  activeTripId: string | null;
  setActiveTripId: (id: string | null) => void;

  // Add expense modal
  addExpenseModalOpen: boolean;
  setAddExpenseModalOpen: (open: boolean) => void;

  // Add loan modal
  addLoanModalOpen: boolean;
  setAddLoanModalOpen: (open: boolean) => void;

  // Add cash movement modal (repayment / settlement)
  addCashMovementModalOpen: boolean;
  setAddCashMovementModalOpen: (open: boolean) => void;

  // Add member modal
  addMemberModalOpen: boolean;
  setAddMemberModalOpen: (open: boolean) => void;

  // New trip modal
  newTripModalOpen: boolean;
  setNewTripModalOpen: (open: boolean) => void;

  // Toast notifications
  toasts: Toast[];
  addToast: (toast: Omit<Toast, 'id'>) => string;
  removeToast: (id: string) => void;
  pauseToast: (id: string) => void;
  resumeToast: (id: string) => void;
}

export interface Toast {
  id: string;
  message: string;
  /** `slow` is the dismiss-only cold-start notice (no auto-dismiss). */
  type: 'success' | 'error' | 'info' | 'slow';
}

/** Auto-dismiss durations: errors stay up long enough to read. */
export const TOAST_DURATION_MS: Record<Exclude<Toast['type'], 'slow'>, number> =
  {
    success: 4000,
    info: 4000,
    error: 8000,
  };

let toastIdCounter = 0;

interface ToastTimer {
  handle: ReturnType<typeof setTimeout> | null;
  startedAt: number;
  remaining: number;
}

const toastTimers = new Map<string, ToastTimer>();

function scheduleToast(id: string, remaining: number, remove: (id: string) => void) {
  const handle = setTimeout(() => {
    toastTimers.delete(id);
    remove(id);
  }, remaining);
  toastTimers.set(id, { handle, startedAt: Date.now(), remaining });
}

function clearToastTimer(id: string) {
  const timer = toastTimers.get(id);
  if (!timer) return;
  if (timer.handle !== null) clearTimeout(timer.handle);
  toastTimers.delete(id);
}

export const useUIStore = create<UIState>((set, get) => ({
  activeTripId: null,
  setActiveTripId: (id) => set({ activeTripId: id }),

  addExpenseModalOpen: false,
  setAddExpenseModalOpen: (open) => set({ addExpenseModalOpen: open }),

  addLoanModalOpen: false,
  setAddLoanModalOpen: (open) => set({ addLoanModalOpen: open }),

  addCashMovementModalOpen: false,
  setAddCashMovementModalOpen: (open) => set({ addCashMovementModalOpen: open }),

  addMemberModalOpen: false,
  setAddMemberModalOpen: (open) => set({ addMemberModalOpen: open }),

  newTripModalOpen: false,
  setNewTripModalOpen: (open) => set({ newTripModalOpen: open }),

  toasts: [],
  addToast: (toast) => {
    const id = String(++toastIdCounter);
    set({ toasts: [...get().toasts, { ...toast, id }] });
    if (toast.type !== 'slow') {
      scheduleToast(id, TOAST_DURATION_MS[toast.type], (toastId) =>
        get().removeToast(toastId),
      );
    }
    return id;
  },
  removeToast: (id) => {
    clearToastTimer(id);
    set({ toasts: get().toasts.filter((t) => t.id !== id) });
  },
  pauseToast: (id) => {
    const timer = toastTimers.get(id);
    if (!timer || timer.handle === null) return;
    clearTimeout(timer.handle);
    const elapsed = Date.now() - timer.startedAt;
    timer.remaining = Math.max(0, timer.remaining - elapsed);
    timer.handle = null;
  },
  resumeToast: (id) => {
    const timer = toastTimers.get(id);
    if (!timer || timer.handle !== null) return;
    scheduleToast(id, timer.remaining, (toastId) => get().removeToast(toastId));
  },
}));
