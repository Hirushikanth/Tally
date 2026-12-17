import { Component, type ErrorInfo, type ReactNode } from 'react';
import * as Sentry from '@sentry/react';
import { StateMessage } from './StateMessage';
import { AlertTriangleIcon } from './icons';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Catches render errors in the subtree and shows a fallback UI with a
 * "Reload" action instead of a blank screen.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, info.componentStack);
    // No-op when Sentry was never initialized (no VITE_SENTRY_DSN).
    if (Sentry.isInitialized()) {
      Sentry.captureException(error, {
        extra: { componentStack: info.componentStack },
      });
    }
  }

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      return (
        <StateMessage
          tone="error"
          className="app-error-state"
          icon={<AlertTriangleIcon size={24} />}
          title="Something went wrong"
          titleAs="h1"
          description="An unexpected error occurred while rendering this page. Reload to try again."
          action={
            <button
              type="button"
              className="btn btn-primary"
              onClick={this.handleReload}
            >
              Reload page
            </button>
          }
        />
      );
    }

    return this.props.children;
  }
}
