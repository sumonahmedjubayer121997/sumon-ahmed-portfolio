import type { ApiError, ApiErrorCode } from '@isa/domain';

/** Derived figures change once per collection run, so a minute of browser caching is free. Private: never shared. */
export const CACHE_PRIVATE = 'private, max-age=60, stale-while-revalidate=300';
export const NO_STORE = 'no-store';

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': CACHE_PRIVATE, ...headers },
  });
}

const STATUS: Record<ApiErrorCode, number> = {
  NO_DATA: 200,
  STALE_DATA: 200,
  BAD_REQUEST: 400,
  UNAUTHORISED: 401,
  NOT_FOUND: 404,
  METHOD_NOT_ALLOWED: 405,
  RATE_LIMITED: 429,
  INTERNAL: 500,
  UPSTREAM_DOWN: 503,
};

/** An error response. Developer detail is logged on the server and never sent to the browser. */
export function apiError(code: ApiErrorCode, message: string, detail?: unknown): Response {
  if (detail !== undefined) console.error(`[api] ${code}: ${message}`, detail);
  const body: ApiError = { error: { code, message } };
  return json(body, STATUS[code], { 'cache-control': NO_STORE });
}

export class HttpError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
  }
}
