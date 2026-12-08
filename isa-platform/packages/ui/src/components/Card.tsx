import type { HTMLAttributes, ReactNode } from 'react';

type CardSize = 'stat' | 'auto';

export interface CardProps extends HTMLAttributes<HTMLElement> {
  /** Fixed height for cards in lists and stat rows; skeletons use the same size, so nothing shifts on load. */
  size?: CardSize;
  as?: 'section' | 'article' | 'div';
  children: ReactNode;
}

/** The container every screen uses. Raised by surface inversion and a hairline, not by shadow. */
export function Card({ size = 'auto', as: Tag = 'div', className, children, ...rest }: CardProps) {
  return (
    <Tag className={['isa-card', size === 'stat' && 'isa-card--stat', className].filter(Boolean).join(' ')} {...rest}>
      {children}
    </Tag>
  );
}

export function CardHeader({ label, action }: { label: string; action?: ReactNode }) {
  return (
    <div className="isa-card__header">
      <span className="micro">{label}</span>
      {action}
    </div>
  );
}

export function Tile({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={['isa-tile', className].filter(Boolean).join(' ')}>{children}</div>;
}

export function Divider() {
  return <hr className="isa-divider" />;
}
