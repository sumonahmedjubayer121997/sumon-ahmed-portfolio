// @vitest-environment jsdom
import type { ApiMeta, ApiResponse, OverviewData, RiskData } from '@isa/domain';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseFilters } from './lib/filters';
import { routes } from './router';
import { CardBoundary } from './shell/CardBoundary';
import { PolicyPreview } from './screens/Settings';

const meta = (over: Partial<ApiMeta> = {}): ApiMeta => ({
  asOf: '2026-12-07T16:37:00.000Z',
  computedAt: '2026-12-07T16:40:00.000Z',
  codeVersion: 'test',
  stale: false,
  failingRuns: 0,
  sample: false,
  notice: null,
  ...over,
});

const overview = (over: Partial<OverviewData> = {}): OverviewData => ({
  verdict: { inPolicy: false, breachCount: 1, policyVersionId: 1, policyEffectiveFrom: '2026-10-23' },
  breaches: [
    {
      rule: 'drift_band',
      instrumentId: 2,
      subject: 'SCHP',
      limit: 0.05,
      actual: -0.07,
      message: 'SCHP is 2.5% against a target of 10.0%, outside the 5.0% band.',
    },
  ],
  value: {
    totalGbp: 100_300,
    costGbp: 126_498,
    cashGbp: 1250,
    changeGbp: 1200,
    changePct: 0.012,
    changeSince: '2026-12-04',
  },
  holdings: [{ instrumentId: 2, ticker: 'SCHP', name: 'Semis', valueGbp: 2535, weight: 0.025, sparkline: [1, 2, 3] }],
  upcoming: [],
  ...over,
});

const risk: RiskData = {
  expectedShortfall: { gbp: 5559, confidence: 0.95, horizonTradingDays: 21, method: 'historical-simulation' },
  portfolioVolAnnualised: 0.107,
  contributions: [
    { instrumentId: 1, ticker: 'CORE', weight: 0.7, riskShare: 0.9 },
    { instrumentId: 2, ticker: 'SCHP', weight: 0.3, riskShare: 0.1 },
    { instrumentId: 3, ticker: 'GILT', weight: 0.0, riskShare: 0.0 },
  ],
  correlation: {
    instruments: [
      { id: 1, ticker: 'CORE' },
      { id: 2, ticker: 'SCHP' },
      { id: 3, ticker: 'GILT' },
    ],
    pairs: [
      { i: 1, j: 2, rho: 0.4, n: 250 },
      { i: 1, j: 3, rho: -0.1, n: 250 },
    ],
  },
  drawdown: { current: -0.2, max: -0.21, series: [] },
  effectiveHoldings: 1.7,
  stress: [],
};

type Handler = (url: string, init?: RequestInit) => { status: number; body?: unknown };
let handler: Handler;

function respond(url: string, init?: RequestInit) {
  const { status, body } = handler(url, init);
  return Promise.resolve(
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    }),
  );
}

function renderApp(path: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

const ok = <T,>(data: T, m: Partial<ApiMeta> = {}): { status: number; body: ApiResponse<T> } => ({
  status: 200,
  body: { data, meta: meta(m) },
});

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(respond));
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({
    matches: false,
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  Element.prototype.scrollIntoView = vi.fn();
  handler = (url) =>
    url === '/api/session'
      ? { status: 200, body: { authenticated: true } }
      : { status: 404, body: { error: { code: 'NOT_FOUND', message: 'nope' } } };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('session', () => {
  it('asks for the password when signed out, and opens the overview after signing in', async () => {
    let signedIn = false;
    handler = (url, init) => {
      if (url === '/api/session' && init?.method === 'POST') return ((signedIn = true), { status: 204 });
      if (url === '/api/session') return { status: 200, body: { authenticated: signedIn } };
      return ok(overview());
    };
    renderApp('/');
    fireEvent.change(await screen.findByLabelText('Password'), { target: { value: 'secret password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: '1 breach' })).toBeTruthy();
  });
});

describe('overview: a verdict, not a summary', () => {
  it('leads with the verdict and states each breach as a sentence', async () => {
    handler = (url) => (url === '/api/session' ? { status: 200, body: { authenticated: true } } : ok(overview()));
    renderApp('/');
    expect(await screen.findByRole('heading', { name: '1 breach' })).toBeTruthy();
    expect(screen.getByText(/SCHP is 2.5% against a target of 10.0%/)).toBeTruthy();
    expect(screen.getByText('since 4 Dec 2026')).toBeTruthy(); // a change always states its period
  });

  it('omits the breaches section entirely when in policy (absent, not empty)', async () => {
    const inPolicy = overview({
      verdict: { inPolicy: true, breachCount: 0, policyVersionId: 1, policyEffectiveFrom: '2026-10-23' },
      breaches: [],
    });
    handler = (url) => (url === '/api/session' ? { status: 200, body: { authenticated: true } } : ok(inPolicy));
    renderApp('/');
    expect(await screen.findByRole('heading', { name: 'In policy' })).toBeTruthy();
    expect(screen.queryByText('What is outside policy')).toBeNull();
  });

  it('says there is no data yet, rather than showing zeros', async () => {
    const none = overview({
      verdict: { inPolicy: null, breachCount: 0, policyVersionId: null, policyEffectiveFrom: null },
      breaches: [],
      value: null,
      holdings: [],
    });
    handler = (url) =>
      url === '/api/session'
        ? { status: 200, body: { authenticated: true } }
        : ok(none, { asOf: null, notice: { code: 'NO_DATA', message: 'Nothing yet' } });
    renderApp('/');
    expect(await screen.findByRole('heading', { name: 'No data yet' })).toBeTruthy();
    expect(screen.getByText('No holdings yet')).toBeTruthy();
  });

  it('shows a readable error in every card when the endpoint fails, never a blank screen', async () => {
    handler = (url) =>
      url === '/api/session'
        ? { status: 200, body: { authenticated: true } }
        : { status: 503, body: { error: { code: 'UPSTREAM_DOWN', message: 'The database cannot be reached.' } } };
    renderApp('/');
    expect(await screen.findByText('The verdict could not be loaded')).toBeTruthy();
    expect(screen.getAllByText('The database cannot be reached.').length).toBeGreaterThanOrEqual(3);
  });

  it('shows the stale banner when the server says the data is overdue', async () => {
    handler = (url) =>
      url === '/api/session' ? { status: 200, body: { authenticated: true } } : ok(overview(), { stale: true });
    renderApp('/');
    expect(await screen.findByText('This data is out of date')).toBeTruthy();
  });
});

describe('per-card error boundaries', () => {
  it('a card that throws shows its own failure while its neighbours keep working', () => {
    const Boom = () => {
      throw new Error('Unexpected shape in risk data');
    };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <>
        <CardBoundary label="Risk contribution">
          <Boom />
        </CardBoundary>
        <CardBoundary label="Holdings">
          <p>Holdings are fine</p>
        </CardBoundary>
      </>,
    );
    expect(screen.getByText('This panel failed to display')).toBeTruthy();
    expect(screen.getByText('Unexpected shape in risk data')).toBeTruthy();
    expect(screen.getByText('Holdings are fine')).toBeTruthy();
  });
});

describe('view state lives in the URL', () => {
  it('parses filters with defaults, so a hand-edited URL degrades instead of crashing', () => {
    expect(parseFilters(new URLSearchParams('range=2W&dir=sideways&ticker='))).toEqual({
      range: '1Y',
      ticker: undefined,
      sort: undefined,
      dir: undefined,
    });
    expect(parseFilters(new URLSearchParams('range=3M&sort=drift&dir=asc&ticker=SCHP'))).toEqual({
      range: '3M',
      ticker: 'SCHP',
      sort: 'drift',
      dir: 'asc',
    });
  });

  it('cross-filters: selecting a holding dims unrelated correlation pairs, and selecting it again clears', async () => {
    handler = (url) => (url === '/api/session' ? { status: 200, body: { authenticated: true } } : ok(risk));
    const router = renderApp('/risk');
    // The holding buttons and the correlation table sit behind their charts' table views.
    fireEvent.click(await screen.findByRole('button', { name: 'View as table, and select a holding' }));
    const chip = await screen.findByRole('button', { name: 'GILT' });
    fireEvent.click(chip);
    await waitFor(() => expect(router.state.location.search).toBe('?ticker=GILT'));
    fireEvent.click(screen.getByRole('button', { name: 'View as table' }));
    const rows = within(screen.getByRole('table', { name: /Correlation of daily returns/ }))
      .getAllByRole('row')
      .slice(1);
    expect(rows.map((r) => r.className)).toEqual(['is-dim', '']); // CORE·SCHP dimmed, CORE·GILT kept
    fireEvent.click(screen.getByRole('button', { name: 'GILT' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });
});

describe('journal form', () => {
  it('validates on blur, not while typing, and warns that an agitated sale will be held', async () => {
    handler = (url) => {
      if (url === '/api/session') return { status: 200, body: { authenticated: true } };
      if (url === '/api/watchlist')
        return ok({ nearThreshold: 0.05, items: [], candidates: [{ instrumentId: 2, ticker: 'SCHP', name: 'Semis' }] });
      return ok({ entries: [], reviewsDue: [], reconsiderDue: [] }, { notice: { code: 'NO_DATA', message: 'none' } });
    };
    renderApp('/journal');
    fireEvent.click(await screen.findByRole('button', { name: /New entry/ }));
    const thesis = screen.getByLabelText('Thesis');
    fireEvent.change(thesis, { target: { value: '' } });
    expect(screen.queryByText('The thesis is required')).toBeNull();
    fireEvent.blur(thesis);
    expect(await screen.findByText('The thesis is required')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Sell'));
    fireEvent.click(screen.getByLabelText('5'));
    expect(await screen.findByText(/A sale at state 5 is held for 7 days/)).toBeTruthy();
  });
});

describe('policy preview', () => {
  const breach = (subject: string) => ({
    rule: 'drift_band' as const,
    instrumentId: 1,
    subject,
    limit: 0.05,
    actual: 0.1,
    message: `${subject} drifted.`,
  });
  it('separates breaches a change would create from ones that already exist', () => {
    render(<PolicyPreview breaches={[breach('A'), breach('B')]} existing={new Set(['drift_band:1'])} />);
    expect(screen.getByText('No new breaches; 2 existing breaches would remain')).toBeTruthy();
    cleanup();
    render(<PolicyPreview breaches={[{ ...breach('C'), instrumentId: 3 }]} existing={new Set()} />);
    expect(screen.getByText('This change would create 1 new breach')).toBeTruthy();
  });
});

describe('the banner above every screen', () => {
  it('says collection is failing after two failed runs, and labels sample data', async () => {
    handler = (url) =>
      url === '/api/session'
        ? { status: 200, body: { authenticated: true } }
        : ok(overview(), { failingRuns: 2, sample: true });
    renderApp('/');
    expect(await screen.findByText('Collection is failing')).toBeTruthy();
    expect(screen.getByText(/The last 2 collections failed/)).toBeTruthy();
    expect(screen.getByText('Sample data:')).toBeTruthy(); // the quiet label, not a warning
  });
});

describe('risk when even the worst periods were gains', () => {
  it('says so, instead of "a bad month costs about −£X"', async () => {
    const calm = {
      ...risk,
      expectedShortfall: { ...risk.expectedShortfall, gbp: -1234 },
    };
    handler = (url) => (url === '/api/session' ? { status: 200, body: { authenticated: true } } : ok(calm));
    renderApp('/risk');
    expect(await screen.findByText('Even a bad month gained about')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('£1,234');
    expect(screen.getByText(/No period in the record lost money/)).toBeTruthy();
  });
});

describe('signing out', () => {
  it('returns to the sign-in screen at once (it stayed on the screen until step 49)', async () => {
    let signedIn = true;
    handler = (url, init) => {
      if (url === '/api/session' && init?.method === 'DELETE') {
        signedIn = false;
        return { status: 204 };
      }
      if (url === '/api/session') return { status: 200, body: { authenticated: signedIn } };
      if (url === '/api/usage') return { status: 200, body: { data: { screens: [], alerts: [], sinceDays: 90 } } };
      return signedIn ? ok(overview()) : { status: 401, body: { error: { code: 'UNAUTHORISED', message: 'x' } } };
    };
    renderApp('/settings');
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByLabelText('Password')).toBeTruthy();
  });
});
