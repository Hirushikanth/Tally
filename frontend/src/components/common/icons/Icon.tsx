import type { ReactNode, SVGProps } from 'react';

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'children'> {
  /** Rendered square size in px. Defaults to 18 to match the sidebar icons. */
  size?: number;
}

/**
 * Shared line-icon frame: 24px grid, 1.8px round stroke, currentColor.
 * Icons are decorative by default; pair them with visible or sr-only text.
 */
export function IconBase({
  size = 18,
  children,
  ...props
}: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}
