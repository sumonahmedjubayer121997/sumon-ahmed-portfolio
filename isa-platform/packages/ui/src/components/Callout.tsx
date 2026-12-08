import type { ReactNode } from 'react';
import { Alert } from './icons';

/**
 * A message that belongs above the content: stale data, a policy change that would breach immediately, a sale
 * entering its cooling period. Carries an icon and a title, so it never relies on its tint.
 */
export function Callout({
  tone = 'info',
  title,
  children,
  live = false,
}: {
  tone?: 'info' | 'warn';
  title: string;
  children?: ReactNode;
  /** Announce it when it appears (role="status"). */
  live?: boolean;
}) {
  return (
    <div className={`isa-callout isa-callout--${tone}`} {...(live ? { role: 'status' } : {})}>
      <Alert className="isa-callout__icon" />
      <div>
        <p className="isa-callout__title">{title}</p>
        {children && <div className="isa-callout__body">{children}</div>}
      </div>
    </div>
  );
}
