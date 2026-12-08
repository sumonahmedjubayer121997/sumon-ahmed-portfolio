import { useEffect, useRef, type ReactNode } from 'react';

export interface NavItem {
  label: string;
  href: string;
  current?: boolean;
}

/**
 * The page shell, mobile first. Under 640px: one column and a bottom tab bar. 640 to 1024px: two columns.
 * Over 1024px: sidebar navigation and content capped near 1280px. The skip link is the first thing in the page.
 */
export interface NavLinkProps {
  className: string;
  'aria-current'?: 'page';
  children: ReactNode;
}

export interface ShellProps {
  brand: string;
  nav: readonly NavItem[];
  /** Renders each navigation link; defaults to a plain anchor. Apps pass their router's link here. */
  renderLink?: (item: NavItem, props: NavLinkProps) => ReactNode;
  /** Shown above the content on every screen, such as the stale-data banner. */
  banner?: ReactNode;
  children: ReactNode;
}

const anchor = (item: NavItem, props: NavLinkProps) => (
  <a href={item.href} {...props}>
    {props.children}
  </a>
);

export function Shell({ brand, nav, renderLink = anchor, banner, children }: ShellProps) {
  const navRef = useRef<HTMLDivElement>(null);
  const current = nav.find((n) => n.current)?.href;
  // On a phone the tab bar scrolls sideways; keep the current screen's tab visible.
  useEffect(() => {
    navRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [current]);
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
          <div className="isa-nav" ref={navRef}>
            {nav.map((item) => (
              <span key={item.href} className="isa-nav__item">
                {renderLink(item, {
                  className: 'isa-nav__link',
                  ...(item.current ? { 'aria-current': 'page' as const } : {}),
                  children: item.label,
                })}
              </span>
            ))}
          </div>
        </nav>
      </aside>
      <main id="main" className="isa-shell__main" tabIndex={-1}>
        {banner}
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
