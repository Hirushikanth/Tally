import { useUIStore } from '@/store/ui.store';
import {
  AlertTriangleIcon,
  CheckIcon,
  CloseIcon,
  InfoIcon,
} from '@/components/common/icons';

export function ToastContainer() {
  const toasts = useUIStore((s) => s.toasts);
  const removeToast = useUIStore((s) => s.removeToast);
  const pauseToast = useUIStore((s) => s.pauseToast);
  const resumeToast = useUIStore((s) => s.resumeToast);

  return (
    <div className="toast-container">
      {toasts.map((toast) => {
        const isError = toast.type === 'error';
        return (
          <div
            key={toast.id}
            className={`toast ${toast.type} toast-enter`}
            role={isError ? 'alert' : 'status'}
            onClick={() => removeToast(toast.id)}
            onMouseEnter={() => pauseToast(toast.id)}
            onMouseLeave={() => resumeToast(toast.id)}
            onFocus={() => pauseToast(toast.id)}
            onBlur={() => resumeToast(toast.id)}
          >
            <span className="toast-icon" aria-hidden="true">
              {toast.type === 'success' ? (
                <CheckIcon size={16} />
              ) : isError ? (
                <AlertTriangleIcon size={16} />
              ) : (
                <InfoIcon size={16} />
              )}
            </span>
            <span className="toast-message">{toast.message}</span>
            <button
              type="button"
              className="toast-dismiss"
              aria-label={`Dismiss notification: ${toast.message}`}
              onClick={(event) => {
                event.stopPropagation();
                removeToast(toast.id);
              }}
            >
              <CloseIcon size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
