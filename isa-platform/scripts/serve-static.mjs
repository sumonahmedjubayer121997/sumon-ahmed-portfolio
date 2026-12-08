// A static file server for built output, used by the Playwright configs:
//   node scripts/serve-static.mjs <dir> <port>
// Serves index.html for unknown paths only when --spa is given.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';

const [dir, port = '6007'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const spa = process.argv.includes('--spa');
if (!dir || !existsSync(dir)) {
  console.error(`Nothing to serve at ${dir ?? '(no directory given)'}. Build it first.`);
  process.exit(2);
}
const root = resolve(dir);
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};
createServer((req, res) => {
  const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0])).replace(/^(\.\.[/\\])+/, '');
  let file = join(root, path);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) {
    if (!spa) {
      res.statusCode = 404;
      return res.end();
    }
    file = join(root, 'index.html');
  }
  res.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
  createReadStream(file).pipe(res);
}).listen(Number(port), '127.0.0.1', () => console.log(`Serving ${dir} on http://127.0.0.1:${port}`));
