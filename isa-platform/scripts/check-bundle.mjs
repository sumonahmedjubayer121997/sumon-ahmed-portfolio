// The performance budget (guide chapter 27, step 42), checked against the production build in CI.
//
// Initial JavaScript is what the browser must download, parse and run before the overview can render: the
// entry script and every chunk it imports statically, followed recursively. Chunks loaded with import() are
// not initial; they are listed so a heavy screen is visible, and the largest is held to its own budget.
// Sizes are gzip, as served. Run after `npm run build -w apps/web`.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const BUDGET_INITIAL_JS = 250 * 1024;
const BUDGET_LAZY_CHUNK = 100 * 1024;
const BUDGET_CSS = 30 * 1024;

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'apps/web/dist');
const indexHtml = join(dist, 'index.html');
if (!existsSync(indexHtml)) {
  console.error('No build found at apps/web/dist. Run: npm run build -w apps/web');
  process.exit(1);
}

const html = readFileSync(indexHtml, 'utf8');
const gz = (file) => gzipSync(readFileSync(join(dist, file)), { level: 9 }).length;
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
const attr = (tag, name) => tag.match(new RegExp(`${name}="([^"]+)"`))?.[1];
const tags = html.match(/<(script|link)\b[^>]*>/g) ?? [];

const entries = tags
  .filter((t) => (t.startsWith('<script') && /type="module"/.test(t)) || /rel="modulepreload"/.test(t))
  .map((t) => attr(t, 'src') ?? attr(t, 'href'))
  .filter(Boolean)
  .map((p) => p.replace(/^\//, ''));
const css = tags.filter((t) => /rel="stylesheet"/.test(t)).map((t) => attr(t, 'href').replace(/^\//, ''));

// Follow static imports only: `import"./x.js"`, `from"./x.js"`. A dynamic `import("./x.js")` is lazy.
// Minifiers quote with any of ' " `.
const staticImport = /(?:\bfrom\s*|\bimport\s*)["'`](\.{1,2}\/[^"'`]+\.js)["'`]/g;
const dynamicImport = /\bimport\(\s*["'`](\.{1,2}\/[^"'`]+\.js)["'`]\s*\)/g;
const initial = new Set();
const lazy = new Set();
const visit = (file) => {
  if (initial.has(file)) return;
  initial.add(file);
  const code = readFileSync(join(dist, file), 'utf8');
  for (const [, rel] of code.matchAll(staticImport)) visit(posix.join(posix.dirname(file), rel));
  for (const [, rel] of code.matchAll(dynamicImport)) lazy.add(posix.join(posix.dirname(file), rel));
};
entries.forEach(visit);

// Lazy chunks pull in their own static imports, which may be shared; count each chunk once, under its own name.
const lazyAll = new Set();
const visitLazy = (file) => {
  if (initial.has(file) || lazyAll.has(file)) return;
  lazyAll.add(file);
  const code = readFileSync(join(dist, file), 'utf8');
  for (const [, rel] of code.matchAll(staticImport)) visitLazy(posix.join(posix.dirname(file), rel));
};
lazy.forEach(visitLazy);

const initialJs = [...initial].reduce((n, f) => n + gz(f), 0);
const cssSize = css.reduce((n, f) => n + gz(f), 0);
const lazySizes = [...lazyAll].map((f) => [f, gz(f)]).sort((a, b) => b[1] - a[1]);
const largestLazy = lazySizes[0]?.[1] ?? 0;

console.log('Initial JavaScript (before the overview renders):');
for (const f of initial) console.log(`  ${f.padEnd(44)} ${kb(gz(f)).padStart(9)}`);
console.log(`  ${'total'.padEnd(44)} ${kb(initialJs).padStart(9)}  budget ${kb(BUDGET_INITIAL_JS)}`);
console.log(`CSS: ${kb(cssSize)}  budget ${kb(BUDGET_CSS)}`);
console.log('Loaded on demand (screens with charts, and what they share):');
for (const [f, n] of lazySizes) console.log(`  ${f.padEnd(44)} ${kb(n).padStart(9)}`);

const failures = [
  initialJs > BUDGET_INITIAL_JS && `initial JavaScript is ${kb(initialJs)}, over the ${kb(BUDGET_INITIAL_JS)} budget`,
  cssSize > BUDGET_CSS && `CSS is ${kb(cssSize)}, over the ${kb(BUDGET_CSS)} budget`,
  largestLazy > BUDGET_LAZY_CHUNK &&
    `the largest on-demand chunk is ${kb(largestLazy)}, over the ${kb(BUDGET_LAZY_CHUNK)} budget`,
].filter(Boolean);
if (failures.length) {
  for (const f of failures) console.error(`✗ ${f}`);
  console.error('Compare the chunk list above with the last passing CI run to find what grew.');
  process.exit(1);
}
console.log('Bundle budget passed.');
