import type { ReactNode } from 'react';

export type Tone = 'neutral' | 'accent' | 'up' | 'down' | 'warn';

/** A short label on a tinted background. The words carry the meaning; the tint only reinforces it. */
export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`isa-badge isa-badge--${tone}`}>{children}</span>;
}

/** A coloured dot that always sits beside its word: a status never relies on colour alone. */
export function StatusDot({ tone = 'neutral', label }: { tone?: Exclude<Tone, 'accent'>; label: string }) {
  return (
    <span className={`isa-status isa-status--${tone}`}>
      <span className="isa-status__dot" aria-hidden="true" />
      {label}
    </span>
  );
}
