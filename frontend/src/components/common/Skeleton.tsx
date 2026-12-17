import type { ReactNode } from 'react';

export interface SkeletonProps {
  className?: string;
}

/** Decorative loading placeholder; hidden from assistive technology. */
export function Skeleton({ className = '' }: SkeletonProps) {
  return <span className={`skeleton ${className}`.trim()} aria-hidden="true" />;
}

export interface LoadingStateProps {
  /** Announced to assistive technology while the layout is loading. */
  label: string;
  className?: string;
  children: ReactNode;
}

/**
 * Accessible wrapper for skeleton layouts: exposes a single polite status
 * message while decorative skeleton shapes stay hidden from AT.
 */
export function LoadingState({
  label,
  className = '',
  children,
}: LoadingStateProps) {
  return (
    <div className={className} role="status">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}
