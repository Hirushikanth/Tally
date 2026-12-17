import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOAST_DURATION_MS, useUIStore } from '@/store/ui.store';

beforeEach(() => {
  vi.useFakeTimers();
  useUIStore.setState({ toasts: [] });
});

afterEach(() => {
  for (const toast of useUIStore.getState().toasts) {
    useUIStore.getState().removeToast(toast.id);
  }
  vi.useRealTimers();
});

describe('toast timers', () => {
  it('auto-dismisses success toasts after 4 seconds', () => {
    useUIStore.getState().addToast({ message: 'Saved', type: 'success' });
    vi.advanceTimersByTime(TOAST_DURATION_MS.success - 1);
    expect(useUIStore.getState().toasts).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(useUIStore.getState().toasts).toHaveLength(0);
  });

  it('keeps error toasts for the longer error duration', () => {
    useUIStore.getState().addToast({ message: 'Failed', type: 'error' });
    vi.advanceTimersByTime(TOAST_DURATION_MS.success);
    expect(useUIStore.getState().toasts).toHaveLength(1);
    vi.advanceTimersByTime(TOAST_DURATION_MS.error - TOAST_DURATION_MS.success);
    expect(useUIStore.getState().toasts).toHaveLength(0);
  });

  it('pauses and resumes the remaining time', () => {
    useUIStore.getState().addToast({ message: 'Wait', type: 'error' });
    const id = useUIStore.getState().toasts[0]!.id;

    vi.advanceTimersByTime(3000);
    useUIStore.getState().pauseToast(id);
    vi.advanceTimersByTime(60_000);
    expect(useUIStore.getState().toasts).toHaveLength(1);

    useUIStore.getState().resumeToast(id);
    vi.advanceTimersByTime(TOAST_DURATION_MS.error - 3000 - 1);
    expect(useUIStore.getState().toasts).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(useUIStore.getState().toasts).toHaveLength(0);
  });

  it('clears the timer when a toast is manually removed', () => {
    useUIStore.getState().addToast({ message: 'Gone', type: 'info' });
    const id = useUIStore.getState().toasts[0]!.id;
    useUIStore.getState().removeToast(id);
    vi.advanceTimersByTime(TOAST_DURATION_MS.info + 1000);
    expect(useUIStore.getState().toasts).toHaveLength(0);
  });
});
