import { Card, Shell, Skeleton, type NavItem } from '@isa/ui';
import { Suspense, useEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { useSession } from '../api/queries';
import { SignIn } from '../screens/SignIn';
import { StaleBanner } from './StaleBanner';

const NAV: { label: string; href: string }[] = [
  { label: 'Overview', href: '/' },
  { label: 'Holdings', href: '/holdings' },
  { label: 'Allocation', href: '/allocation' },
  { label: 'Risk', href: '/risk' },
  { label: 'Watchlist', href: '/watchlist' },
  { label: 'Journal', href: '/journal' },
  { label: 'Settings', href: '/settings' },
];

function ScreenSkeleton() {
  return (
    <div aria-busy="true">
      <Skeleton height="var(--s-8)" width="40%" />
      <div style={{ marginTop: 'var(--s-6)' }}>
        <Card size="stat">
          <Skeleton height="var(--s-3)" width="30%" />
          <Skeleton height="var(--s-6)" width="50%" />
        </Card>
      </div>
    </div>
  );
}

/** The screen's name, for the document title. */
export function screenName(pathname: string): string {
  if (pathname.startsWith('/holdings/')) return decodeURIComponent(pathname.split('/')[2] ?? 'Holding');
  return NAV.find((n) => n.href === pathname)?.label ?? 'Not found';
}

/**
 * On moving to another screen: name it in the document title, and move focus to the content, top of the page.
 * Without this, focus stays on the link just followed and a screen reader announces nothing (found by the
 * keyboard audit, step 44). A change of filters is not a new screen and leaves focus where it is.
 */
function useScreenChange(pathname: string) {
  const first = useRef(true);
  useEffect(() => {
    document.title = `${screenName(pathname)} · ISA`;
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo(0, 0);
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [pathname]);
}

/** Skip link, navigation (bottom tab bar on phones, sidebar on desktop), stale banner, then the screen. */
export function AppShell() {
  const { pathname } = useLocation();
  useScreenChange(pathname);
  const session = useSession();
  if (session.isPending) return <ScreenSkeleton />;
  if (!session.data?.authenticated) return <SignIn />;
  const nav: NavItem[] = NAV.map((n) => ({
    ...n,
    current: n.href === '/' ? pathname === '/' : pathname === n.href || pathname.startsWith(`${n.href}/`),
  }));
  return (
    <Shell
      brand="ISA"
      nav={nav}
      banner={<StaleBanner />}
      renderLink={(item, props) => (
        <NavLink
          to={item.href}
          end={item.href === '/'}
          className={props.className}
          aria-current={props['aria-current']}
        >
          {props.children}
        </NavLink>
      )}
    >
      <Suspense fallback={<ScreenSkeleton />}>
        <Outlet />
      </Suspense>
    </Shell>
  );
}
