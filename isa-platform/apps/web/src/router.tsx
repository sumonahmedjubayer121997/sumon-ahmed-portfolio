import { lazy } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router';
import { AppShell } from './shell/AppShell';
import { ErrorScreen, NotFound } from './shell/ErrorScreen';
import { Journal } from './screens/Journal';
import { Overview } from './screens/Overview';
import { Settings } from './screens/Settings';
import { Watchlist } from './screens/Watchlist';

// Every screen with a chart loads on demand, so the overview never pays for the chart code (D-027). Named
// exports are mapped to the default that lazy() expects.
const Holdings = lazy(() => import('./screens/Holdings').then((m) => ({ default: m.Holdings })));
const HoldingDetail = lazy(() => import('./screens/HoldingDetail'));
const Allocation = lazy(() => import('./screens/Allocation').then((m) => ({ default: m.Allocation })));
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
