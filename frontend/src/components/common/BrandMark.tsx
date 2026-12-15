interface BrandMarkProps {
  size?: number;
  className?: string;
}

/**
 * Tally brand mark: a vertical zero line between two offset bars
 * (copper for "owes", teal for "is owed").
 */
export function BrandMark({ size = 30, className = '' }: BrandMarkProps) {
  return (
    <svg
      className={`brand-mark ${className}`.trim()}
      width={size}
      height={size}
      viewBox="0 0 30 30"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="3" y="8" width="11" height="5" rx="2" fill="var(--owe)" />
      <rect x="16" y="17" width="11" height="5" rx="2" fill="var(--owed)" />
      <rect
        x="14.3"
        y="3"
        width="1.6"
        height="24"
        rx="0.8"
        fill="currentColor"
      />
    </svg>
  );
}
