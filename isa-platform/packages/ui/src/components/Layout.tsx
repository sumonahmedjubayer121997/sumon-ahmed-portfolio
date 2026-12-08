import type { ReactNode } from 'react';

export interface NavItem {
  label: string;
  href: string;
  current?: boolean;
}

/**
 * The page shell, mobile first. Under 640px: one column and a bottom tab bar. 640 to 1024px: two columns.
 * Over 1024px: sidebar navigation and content capped near 1280px. The skip link is the first thing in the page.
 */
export function Shell({ brand, nav, children }: { brand: string; nav: readonly NavItem[]; children: ReactNode }) {
  return (
    <div className="isa-shell">
      <a className="isa-skip" href="#main">
        Skip to content
      </a>
      <aside className="isa-shell__sidebar">
        <div className="isa-shell__brand">
          <span className="isa-shell__mark" aria-hidden="true" />
          {brand}
        </div>
        <nav aria-label="Main">
          <div className="isa-nav">
            {nav.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="isa-nav__link"
                {...(item.current ? { 'aria-current': 'page' as const } : {})}
              >
                {item.label}
              </a>
            ))}
          </div>
        </nav>
      </aside>
      <main id="main" className="isa-shell__main" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}

/** A section: a micro-label, 12px, then content. Sections sit 32px apart. */
export function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="isa-section" aria-label={label}>
      <span className="micro isa-section__label" aria-hidden="true">
        {label}
      </span>
      {children}
    </section>
  );
}

/** Cards in a responsive grid: one column on a phone, auto-fit columns of at least 300px above 640px. */
export function Grid({ children }: { children: ReactNode }) {
  return <div className="isa-grid">{children}</div>;
}
