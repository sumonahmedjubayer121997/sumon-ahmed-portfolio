import { lazy } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router';
import { AppShell } from './shell/AppShell';
import { ErrorScreen, NotFound } from './shell/ErrorScreen';
import { Allocation } from './screens/Allocation';
import { Holdings } from './screens/Holdings';
import { Journal } from './screens/Journal';
import { Overview } from './screens/Overview';
import { Settings } from './screens/Settings';
import { Watchlist } from './screens/Watchlist';

// The heaviest screens (charts arrive in Phase 4) load on demand: the overview should not pay for them.
const HoldingDetail = lazy(() => import('./screens/HoldingDetail'));
const Risk = lazy(() => import('./screens/Risk'));

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <AppShell />,
    errorElement: <ErrorScreen />,
    children: [
      { index: true, element: <Overview /> },
      { path: 'holdings', element: <Holdings /> },
      { path: 'holdings/:ticker', element: <HoldingDetail /> },
      { path: 'allocation', element: <Allocation /> },
      { path: 'risk', element: <Risk /> },
      { path: 'watchlist', element: <Watchlist /> },
      { path: 'journal', element: <Journal /> },
      { path: 'settings', element: <Settings /> },
      { path: '*', element: <NotFound /> },
    ],
  },
];

export const createRouter = () => createBrowserRouter(routes);
