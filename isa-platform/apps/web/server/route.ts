import { EnvError } from '@isa/domain';
import { apiError, HttpError } from './http';
import type { Context } from './context';
import { isAuthenticated } from './session';

export type Handler = (request: Request, ctx: Context) => Promise<Response>;

const CONNECTION_ERRORS =
  /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|ECONNRESET|CONNECT_TIMEOUT|CONNECTION_|EAI_AGAIN|password authentication failed/i;

/**
 * Wraps a screen endpoint: GET only, a valid session required, and failures mapped to typed errors.
 * A database that cannot be reached is UPSTREAM_DOWN (503), never an empty screen: a broken system must
 * not look like a working one with nothing to show.
 */
export function route(handler: Handler, options: { auth?: boolean; methods?: string[] } = {}) {
  const methods = options.methods ?? ['GET'];
  return async (request: Request, context: Context | (() => Context)): Promise<Response> => {
    if (!methods.includes(request.method)) {
      return apiError('METHOD_NOT_ALLOWED', `Use ${methods.join(' or ')}.`);
    }
    try {
      // Built here, inside the try: a missing or invalid .env becomes a readable error, not "Server error".
      const ctx = typeof context === 'function' ? context() : context;
      if (options.auth !== false && !isAuthenticated(request, ctx.env.SESSION_SECRET, ctx.now())) {
        return apiError('UNAUTHORISED', 'Sign in to see this.');
      }
      return await handler(request, ctx);
    } catch (e) {
      if (e instanceof EnvError) {
        // Names the variables and the rule each breaks; never their values.
        const problems = e.message.replace(/^Invalid environment:\s*/, '').replace(/\s*\n\s*/g, '; ');
        return apiError(
          'INTERNAL',
          `The server is not set up: ${problems}. Fix isa-platform/.env and restart it (npm run doctor checks it).`,
          e,
        );
      }
      if (e instanceof HttpError) return apiError(e.code, e.message);
      const text = e instanceof Error ? `${e.message} ${(e as { code?: string }).code ?? ''}` : String(e);
      if (CONNECTION_ERRORS.test(text)) return apiError('UPSTREAM_DOWN', 'The database cannot be reached.', e);
      return apiError('INTERNAL', 'Something went wrong computing this response.', e);
    }
  };
}
