import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { ApiRequestError } from './api/client';
import { keys } from './api/keys';
import { startErrorTracking } from './lib/monitoring';
import { registerServiceWorker } from './lib/offline';
import { createRouter } from './router';
import './index.css';

const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({
    // A session that expired mid-use sends the app back to sign-in, wherever it was.
    onError: (error) => {
      if (error instanceof ApiRequestError && error.status === 401)
        queryClient.setQueryData(keys.session(), { authenticated: false });
    },
  }),
  defaultOptions: {
    queries: {
      // Derived figures change once per collection run; the API caches for a minute too.
      staleTime: 60_000,
      // Retrying a 4xx cannot help; retry network and server failures once.
      retry: (count, error) =>
        count < 1 && !(error instanceof ApiRequestError && error.status >= 400 && error.status < 500),
    },
  },
});

// Off unless a DSN is configured; loaded separately so the first download never pays for it.
void startErrorTracking(import.meta.env.VITE_SENTRY_DSN as string | undefined);
// Installable, and readable offline with a visible banner (production builds only).
registerServiceWorker();

const root = document.getElementById('root');
if (!root) throw new Error('#root is missing from index.html');

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={createRouter()} />
    </QueryClientProvider>
  </StrictMode>,
);
