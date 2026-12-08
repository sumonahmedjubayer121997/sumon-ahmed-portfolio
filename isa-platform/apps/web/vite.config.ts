import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin, type ViteDevServer } from 'vite';

const envDir = fileURLToPath(new URL('../..', import.meta.url));

const apiRoot = fileURLToPath(new URL('./', import.meta.url));

/**
 * Which file in api/ serves a path, and its [param] values, mirroring Vercel's file-system routing: a literal
 * file or folder wins over a [param] one, and a folder's index.ts serves the folder itself.
 */
export function resolveApi(pathname: string): { file: string; params: Record<string, string> } | null {
  const segments = pathname
    .replace(/^\/api\/?/, '')
    .split('/')
    .filter(Boolean)
    .map(decodeURIComponent);
  const params: Record<string, string> = {};
  let dir = join(apiRoot, 'api');
  const bracket = (names: string[], suffix: string) => names.find((n) => /^\[\w+\]/.test(n) && n.endsWith(suffix));
  for (const [i, seg] of segments.entries()) {
    if (!existsSync(dir)) return null;
    const names = readdirSync(dir);
    const last = i === segments.length - 1;
    if (last && names.includes(`${seg}.ts`)) return { file: join(dir, `${seg}.ts`), params };
    if (names.includes(seg) && statSync(join(dir, seg)).isDirectory()) {
      dir = join(dir, seg);
    } else {
      const file = last ? bracket(names, '].ts') : undefined;
      const folder = bracket(names, ']');
      const name = file ?? folder;
      if (!name) return null;
      params[name.slice(1, name.indexOf(']'))] = seg;
      if (file) return { file: join(dir, file), params };
      dir = join(dir, folder!);
    }
  }
  return existsSync(join(dir, 'index.ts')) ? { file: join(dir, 'index.ts'), params } : null;
}

async function toRequest(req: IncomingMessage, params: Record<string, string>): Promise<Request> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD' && chunks.length > 0;
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v); // as Vercel does for [param] segments
  return new Request(url, {
    method: req.method ?? 'GET',
    headers,
    ...(hasBody ? { body: Buffer.concat(chunks) } : {}),
  });
}

async function send(res: ServerResponse, response: Response): Promise<void> {
  res.statusCode = response.status;
  response.headers.forEach((value, key) => {
    if (key !== 'set-cookie') res.setHeader(key, value);
  });
  const cookies = response.headers.getSetCookie();
  if (cookies.length) res.setHeader('set-cookie', cookies);
  res.end(Buffer.from(await response.arrayBuffer()));
}

/**
 * Serves the Vercel functions in api/ from the Vite dev server, so `npm run dev` runs the app and its API
 * together. Production uses Vercel's own routing; this plugin is dev-only.
 */
function apiFunctions(): Plugin {
  return {
    name: 'isa-api-functions',
    apply: 'serve',
    configureServer(server: ViteDevServer) {
      server.middlewares.use((req, res, next) => {
        const pathname = (req.url ?? '').split('?')[0] ?? '';
        if (!pathname.startsWith('/api')) return next();
        const route = resolveApi(pathname);
        void (async () => {
          try {
            if (!route) throw Object.assign(new Error('Not found'), { status: 404 });
            // A root-relative URL with forward slashes: an absolute Windows path is not a valid module id.
            const id = '/' + relative(apiRoot, route.file).split(sep).join('/');
            const mod = (await server.ssrLoadModule(id)) as Record<string, (r: Request) => Promise<Response>>;
            const handler = mod[req.method ?? 'GET'];
            const response = handler
              ? await handler(await toRequest(req, route.params))
              : Response.json(
                  { error: { code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' } },
                  { status: 405 },
                );
            await send(res, response);
          } catch (e) {
            const status = (e as { status?: number }).status ?? 500;
            server.config.logger.error(`[api] ${pathname}: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
            res.statusCode = status;
            res.setHeader('content-type', 'application/json');
            res.end(
              JSON.stringify({
                error: {
                  code: status === 404 ? 'NOT_FOUND' : 'INTERNAL',
                  message: status === 404 ? 'No such endpoint.' : 'Server error.',
                },
              }),
            );
          }
        })();
      });
    },
  };
}

const PUBLIC_SHELL = [
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
];

/**
 * Emits /sw.js from sw/sw.template.js with this build's files to precache and a version derived from them, so
 * every deploy is a new worker with a new shell cache (guide chapter 34). Build only: the dev server never
 * registers a worker, so nothing in development is ever served stale.
 */
function serviceWorker(): Plugin {
  return {
    name: 'isa-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const built = Object.keys(bundle)
        .filter((f) => /\.(js|css|woff2)$/.test(f))
        .map((f) => `/${f}`);
      const precache = ['/index.html', ...built.sort(), ...PUBLIC_SHELL];
      const version = createHash('sha256').update(precache.join('\n')).digest('hex').slice(0, 12);
      const template = readFileSync(fileURLToPath(new URL('./sw/sw.template.js', import.meta.url)), 'utf8');
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template
          .replace("const VERSION = '__VERSION__';", `const VERSION = ${JSON.stringify(version)};`)
          .replace('const PRECACHE = __PRECACHE__;', `const PRECACHE = ${JSON.stringify(precache)};`),
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Server-only variables from isa-platform/.env, for the API functions in dev. Only VITE_ variables reach the
  // browser bundle, and scripts/check-secrets.mjs forbids secret-looking ones.
  Object.assign(process.env, { ...loadEnv(mode, envDir, ''), ...process.env });
  return {
    envDir,
    plugins: [react(), tailwindcss(), apiFunctions(), serviceWorker()],
    build: { target: 'es2022' },
  };
});
