// Serves apps/web/.vercel/output locally, following its config.json routes the way Vercel does for the parts this
// app uses: header routes that continue, rewrites, the filesystem check, a status route and the SPA fallback. It
// imports each bundled function and calls its named HTTP-method export with a web Request, as Vercel's Node.js
// runtime does. For testing the exact deployment artifacts (npm run test:e2e:prod); never for production.
//
//   npm run build:vercel && node --env-file-if-exists=.env scripts/serve-vercel.mjs [port]
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const out = resolve('apps/web/.vercel/output');
if (!existsSync(join(out, 'config.json'))) {
  console.error('No build output. Run npm run build:vercel first.');
  process.exit(2);
}
const port = Number(process.argv[2] ?? 5198);
const { routes } = JSON.parse(readFileSync(join(out, 'config.json'), 'utf8'));
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.json': 'application/json',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};
const modules = new Map();

const staticFile = (path) => {
  const file = join(out, 'static', normalize(path).replace(/^(\.\.[/\\])+/, ''));
  return existsSync(file) && statSync(file).isFile() ? file : null;
};
const functionDir = (path) => {
  const dir = join(out, 'functions', `${path.replace(/^\//, '')}.func`);
  return existsSync(join(dir, 'index.mjs')) ? dir : null;
};

async function invoke(dir, req, url, headers, res) {
  let mod = modules.get(dir);
  if (!mod) {
    mod = await import(pathToFileURL(join(dir, 'index.mjs')).href);
    modules.set(dir, mod);
  }
  const handler = mod[req.method ?? 'GET'];
  if (!handler) return send(res, 405, headers, JSON.stringify({ error: { code: 'METHOD_NOT_ALLOWED' } }));
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const h = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') h.set(k, v);
  const body = chunks.length && req.method !== 'GET' && req.method !== 'HEAD' ? Buffer.concat(chunks) : undefined;
  const response = await handler(new Request(url, { method: req.method, headers: h, body }));
  const outHeaders = { ...headers };
  response.headers.forEach((v, k) => {
    if (k !== 'set-cookie') outHeaders[k] = v;
  });
  const cookies = response.headers.getSetCookie();
  if (cookies.length) outHeaders['set-cookie'] = cookies;
  res.writeHead(response.status, outHeaders);
  res.end(Buffer.from(await response.arrayBuffer()));
}

function send(res, status, headers, body) {
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(body);
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', `http://localhost:${port}`);
    let path = url.pathname;
    const headers = {};
    for (const r of routes) {
      if (r.handle === 'filesystem') {
        const file = staticFile(path);
        if (file) {
          res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', ...headers });
          return createReadStream(file).pipe(res);
        }
        const fn = functionDir(path);
        if (fn) return await invoke(fn, req, url, headers, res);
        continue;
      }
      const m = new RegExp(r.src).exec(path);
      if (!m) continue;
      if (r.headers) Object.assign(headers, r.headers);
      if (r.continue) continue;
      if (r.status && !r.dest) return send(res, r.status, headers, JSON.stringify({ error: { code: 'NOT_FOUND' } }));
      if (r.dest) {
        const dest = r.dest.replace(/\$(\d+)/g, (_, n) => encodeURIComponent(decodeURIComponent(m[Number(n)] ?? '')));
        const [destPath, destQuery] = dest.split('?');
        path = destPath;
        for (const [k, v] of new URLSearchParams(destQuery ?? '')) url.searchParams.set(k, v);
        const fn = functionDir(path);
        if (fn) return await invoke(fn, req, url, headers, res);
        const file = staticFile(path);
        if (file) {
          res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', ...headers });
          return createReadStream(file).pipe(res);
        }
      }
    }
    send(res, 404, headers, JSON.stringify({ error: { code: 'NOT_FOUND' } }));
  } catch (e) {
    console.error(e);
    send(res, 500, {}, JSON.stringify({ error: { code: 'INTERNAL' } }));
  }
}).listen(port, () => console.log(`Serving the Vercel build output on http://localhost:${port}`));
