import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin, type ViteDevServer } from 'vite';

const envDir = fileURLToPath(new URL('../..', import.meta.url));

/** Which file in api/ serves a path, mirroring Vercel's file-system routing. */
function apiFile(pathname: string): string | null {
  const parts = pathname
    .replace(/^\/api\/?/, '')
    .split('/')
    .filter(Boolean);
  if (parts.length === 1) return parts[0] === 'holdings' ? '/api/holdings/index.ts' : `/api/${parts[0]}.ts`;
  if (parts.length === 2 && parts[0] === 'holdings') return '/api/holdings/[ticker].ts';
  return null;
}

async function toRequest(req: IncomingMessage): Promise<Request> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD' && chunks.length > 0;
  return new Request(new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`), {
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
        const file = apiFile(pathname);
        void (async () => {
          try {
            if (!file) throw Object.assign(new Error('Not found'), { status: 404 });
            const mod = (await server.ssrLoadModule(file)) as Record<string, (r: Request) => Promise<Response>>;
            const handler = mod[req.method ?? 'GET'];
            const response = handler
              ? await handler(await toRequest(req))
              : Response.json(
                  { error: { code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' } },
                  { status: 405 },
                );
            await send(res, response);
          } catch (e) {
            const status = (e as { status?: number }).status ?? 500;
            server.config.logger.error(`[api] ${pathname}: ${e instanceof Error ? e.message : String(e)}`);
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

export default defineConfig(({ mode }) => {
  // Server-only variables from isa-platform/.env, for the API functions in dev. Only VITE_ variables reach the
  // browser bundle, and scripts/check-secrets.mjs forbids secret-looking ones.
  Object.assign(process.env, { ...loadEnv(mode, envDir, ''), ...process.env });
  return {
    envDir,
    plugins: [react(), tailwindcss(), apiFunctions()],
    build: { target: 'es2022' },
  };
});
