import { Button } from './Button';
import { StateMessage } from './StateMessage';
import { AlertTriangleIcon } from './icons';

interface QueryErrorStateProps {
  message?: string;
  onRetry?: () => void;
}

/**
 * Inline error card for failed data queries — shown instead of empty states
 * so a network failure is never mistaken for "no data yet".
 */
export function QueryErrorState({ message, onRetry }: QueryErrorStateProps) {
  return (
    <StateMessage
      tone="error"
      role="alert"
      className="glass query-error-state"
      icon={<AlertTriangleIcon size={24} />}
      title="Something went wrong"
      description={
        message ??
        'We could not load this data. Check your connection and try again.'
      }
      action={
        onRetry ? (
          <Button variant="primary" onClick={onRetry}>
            Retry
          </Button>
        ) : undefined
      }
    />
  );
}
