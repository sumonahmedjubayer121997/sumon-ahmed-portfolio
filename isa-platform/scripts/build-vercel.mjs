// Builds the deployment in Vercel's Build Output API format (v3), ready for `vercel deploy --prebuilt`.
//
//   npm run build:vercel        ->  apps/web/.vercel/output/{config.json, static/, functions/}
//
// Why not let Vercel compile api/ itself: it compiles each TypeScript file separately into ES modules but keeps
// the extensionless imports (`../server/context`), which Node refuses, and the workspace packages point at .ts
// sources that are not shipped. Every function failed with ERR_MODULE_NOT_FOUND (found in step 46; the Vite dev
// server resolves those imports, so nothing showed locally). Here each function is bundled with esbuild into one
// self-contained file, so what deploys is exactly what `npm run test:e2e:prod` loads and tests.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { build } from 'esbuild';

const web = 'apps/web';
const out = join(web, '.vercel', 'output');

if (!process.argv.includes('--skip-vite')) {
  execFileSync('npm', ['run', 'build', '-w', web], { stdio: 'inherit', shell: process.platform === 'win32' });
}
// Start from an empty output folder, as any build does: stale functions must not survive a rename.
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'functions'), { recursive: true });
cpSync(join(web, 'dist'), join(out, 'static'), { recursive: true });

// ---- functions: one bundle per file in api/, at the same route ----
const entries = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (name.endsWith('.ts')) entries.push(p);
  }
};
walk(join(web, 'api'));

/** api/holdings/index.ts -> api/holdings ; api/holdings/[ticker].ts -> api/holdings/[ticker] */
const routeOf = (entry) =>
  relative(web, entry)
    .split(sep)
    .join('/')
    .replace(/\.ts$/, '')
    .replace(/\/index$/, '');

const rewrites = [];
for (const entry of entries) {
  const route = routeOf(entry);
  const funcDir = join(out, 'functions', `${route}.func`);
  mkdirSync(funcDir, { recursive: true });
  await build({
    entryPoints: [entry],
    outfile: join(funcDir, 'index.mjs'),
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'esm',
    sourcemap: 'linked',
    legalComments: 'none',
    logLevel: 'warning',
    // A few dependencies still call require(); give the ES module one.
    banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  });
  writeFileSync(
    join(funcDir, '.vc-config.json'),
    JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', maxDuration: 10 }, null, 2),
  );
  // Dynamic segments ([ticker], [id]) become query parameters, which is how the endpoints read them.
  const params = [...route.matchAll(/\[(\w+)\]/g)].map((m) => m[1]);
  if (params.length) {
    const src = '^/' + route.replace(/\[\w+\]/g, '([^/]+)') + '/?$';
    const query = params.map((p, n) => `${p}=$${n + 1}`).join('&');
    rewrites.push({ src, dest: `/${route}?${query}` });
  }
}

// ---- security headers, with a Content Security Policy built from the page as built ----
// The theme script is inline (it must run before first paint), so its hash is computed here from dist/index.html:
// it can never go stale, and no other inline script can run.
const html = readFileSync(join(web, 'dist', 'index.html'), 'utf8');
const inlineHashes = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(
  (m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`,
);
const sentry = process.env.VITE_SENTRY_DSN ? ` ${new URL(process.env.VITE_SENTRY_DSN).origin}` : '';
const csp = [
  "default-src 'self'",
  `script-src 'self' ${inlineHashes.join(' ')}`.trim(),
  "style-src 'self' 'unsafe-inline'", // React style attributes (chart sizes) need it; no inline <style> is loaded
  "img-src 'self' data:",
  "font-src 'self'",
  `connect-src 'self'${sentry}`,
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');
const securityHeaders = {
  'Content-Security-Policy': csp,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'X-Robots-Tag': 'noindex, nofollow',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
};

const config = {
  version: 3,
  routes: [
    { src: '/(.*)', headers: securityHeaders, continue: true },
    // Hashed file names never change content: cache them for a year.
    { src: '/assets/(.*)', headers: { 'Cache-Control': 'public, max-age=31536000, immutable' }, continue: true },
    // The service worker and the manifest are checked on every visit, or an update would never reach the phone.
    { src: '^/(sw\\.js|manifest\\.webmanifest)$', headers: { 'Cache-Control': 'no-cache' }, continue: true },
    { src: '^/manifest\\.webmanifest$', headers: { 'Content-Type': 'application/manifest+json' }, continue: true },
    ...rewrites,
    { handle: 'filesystem' },
    // An unknown API path is a 404, never the app's HTML.
    { src: '^/api(/.*)?$', status: 404 },
    // Every other path is a screen of the single-page app.
    { src: '/(.*)', dest: '/index.html' },
  ],
};
writeFileSync(join(out, 'config.json'), JSON.stringify(config, null, 2));

if (!existsSync(join(out, 'static', 'index.html'))) throw new Error('static/index.html is missing');
const kb = (p) => (statSync(p).size / 1024).toFixed(0);
console.log(
  `Vercel output in ${out}: ${entries.length} functions, ${rewrites.length} dynamic routes, ` +
    `CSP with ${inlineHashes.length} inline script hash.`,
);
for (const entry of entries) {
  const route = routeOf(entry);
  console.log(`  /${route.padEnd(32)} ${kb(join(out, 'functions', `${route}.func`, 'index.mjs')).padStart(5)} KB`);
}
