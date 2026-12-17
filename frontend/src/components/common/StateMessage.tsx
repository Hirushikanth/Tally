import type { AriaRole, ReactNode } from 'react';

export interface StateMessageProps {
  /** Decorative SVG icon rendered in a token-coloured badge. */
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  /** Primary recovery or next-step action. */
  action?: ReactNode;
  /** `error` switches the icon badge to the owe / alert tone. */
  tone?: 'default' | 'error';
  role?: AriaRole;
  as?: 'div' | 'section';
  titleAs?: 'div' | 'p' | 'h1' | 'h2';
  /** When set, wires `aria-labelledby` to the title element. */
  titleId?: string;
  align?: 'center' | 'start';
  className?: string;
}

/**
 * Shared empty / error state: icon, title, description and optional action,
 * styled with design tokens so every page presents failures the same way.
 */
export function StateMessage({
  icon,
  title,
  description,
  action,
  tone = 'default',
  role,
  as: Wrapper = 'div',
  titleAs: Title = 'div',
  titleId,
  align = 'center',
  className = '',
}: StateMessageProps) {
  const classes = [
    'empty-state',
    'state-message',
    tone === 'error' ? 'state-message--error' : '',
    align === 'start' ? 'state-message--start' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <Wrapper
      className={classes}
      role={role}
      aria-labelledby={titleId}
    >
      {icon && (
        <div className="state-message-icon" aria-hidden="true">
          {icon}
        </div>
      )}
      <Title id={titleId} className="state-message-title">
        {title}
      </Title>
      {description && (
        <div className="state-message-desc">{description}</div>
      )}
      {action && <div className="state-message-action">{action}</div>}
    </Wrapper>
  );
}
