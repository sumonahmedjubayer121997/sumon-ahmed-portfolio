import type { CSSProperties, ReactNode } from 'react';
import { Alert } from './icons';

/** A placeholder with the final dimensions of what it stands in for. Hidden from assistive technology. */
export function Skeleton({ width = '100%', height, radius }: { width?: string; height: string; radius?: string }) {
  const style: CSSProperties = { width, height, ...(radius ? { borderRadius: radius } : {}) };
  return <span className="isa-skeleton" style={style} aria-hidden="true" />;
}

/**
 * Nothing to show, and that is normal: a new watchlist, a holding bought this morning. Says why, calmly.
 * Visually distinct from ErrorState, which means something is broken.
 */
export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="isa-state isa-state--empty" role="status">
      <p className="isa-state__title">{title}</p>
      {children && <p className="isa-state__text">{children}</p>}
    </div>
  );
}

/** Something failed. Names what failed, carries an icon and the word, and is announced. */
export function ErrorState({
  title = "Couldn't load this",
  message,
  action,
}: {
  title?: string;
  message: string;
  action?: ReactNode;
}) {
  return (
    <div className="isa-state isa-state--error" role="alert">
      <p className="isa-state__title">
        <Alert className="isa-state__icon" />
        {title}
      </p>
      <p className="isa-state__text">{message}</p>
      {action}
    </div>
  );
}
