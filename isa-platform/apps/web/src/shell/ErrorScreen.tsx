import { Card, ErrorState } from '@isa/ui';
import { isRouteErrorResponse, Link, useRouteError } from 'react-router';

/** The route-level fallback: reached only if something fails outside every card's own boundary. */
export function ErrorScreen() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error instanceof Error
      ? error.message
      : 'Unknown error';
  return (
    <main id="main" className="isa-shell__main">
      <Card>
        <ErrorState
          title="This screen failed to load"
          message={message}
          action={
            <Link className="isa-link" to="/">
              Back to the overview
            </Link>
          }
        />
      </Card>
    </main>
  );
}

export function NotFound() {
  return (
    <Card>
      <p className="card-title">Nothing here</p>
      <p className="body text-ink-secondary">
        There is no screen at this address.{' '}
        <Link className="isa-link" to="/">
          Go to the overview
        </Link>
        .
      </p>
    </Card>
  );
}
