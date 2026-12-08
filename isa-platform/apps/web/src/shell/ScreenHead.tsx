import type { ReactNode } from 'react';

/** The one serif heading on a screen, with the single question the screen answers beneath it. */
export function ScreenHead({ title, question, actions }: { title: string; question: string; actions?: ReactNode }) {
  return (
    <header className="isa-screen-head">
      <div className="isa-screen-head__text">
        <h1 className="display">{title}</h1>
        <p className="caption">{question}</p>
      </div>
      {actions}
    </header>
  );
}
