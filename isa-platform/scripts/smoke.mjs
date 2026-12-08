// Checks a deployment from the outside, as the deploy workflow does after every deploy (and you can, by hand):
//   node scripts/smoke.mjs https://isa-xxxx.vercel.app
// The page loads with its security headers, the API refuses an unauthenticated request, and the health endpoint
// answers (200 ok, or 503 degraded: data can be legitimately late; "down" means the deployment is broken).
const base = (process.argv[2] ?? '').replace(/\/$/, '');
if (!/^https?:\/\//.test(base)) {
  console.error('Usage: node scripts/smoke.mjs <deployment URL>');
  process.exit(2);
}
const problems = [];
const check = (ok, message) => (ok ? console.log(`✓ ${message}`) : problems.push(message));

const page = await fetch(`${base}/`);
check(page.status === 200 && (page.headers.get('content-type') ?? '').includes('text/html'), 'the app loads');
const csp = page.headers.get('content-security-policy') ?? '';
check(
  csp.includes("default-src 'self'") && csp.includes("frame-ancestors 'none'"),
  'a Content Security Policy is sent',
);
check(page.headers.get('x-content-type-options') === 'nosniff', 'X-Content-Type-Options is nosniff');

const screen = await fetch(`${base}/risk`);
check(screen.status === 200, 'a screen path serves the app (SPA fallback)');

const api = await fetch(`${base}/api/overview`);
check(api.status === 401, 'the API refuses a request without a session');
check((await fetch(`${base}/api/does-not-exist`)).status === 404, 'an unknown API path is a 404');

const health = await fetch(`${base}/api/health`);
const body = await health.json().catch(() => ({}));
check(
  (health.status === 200 && body.status === 'ok') || (health.status === 503 && body.status === 'degraded'),
  `the health endpoint answers (${health.status} ${body.status ?? 'no body'}${body.reasons?.length ? `: ${body.reasons.join('; ')}` : ''})`,
);

if (problems.length) {
  console.error(`Smoke check failed:\n  ✗ ${problems.join('\n  ✗ ')}`);
  process.exit(1);
}
console.log('Smoke check passed.');
