// Accessibility check for the component library (guide chapters 15 and 29).
//
// Serves the built Storybook, opens every story in both themes at phone width, and runs axe-core with the
// WCAG 2.0, 2.1 and 2.2 A and AA rules. Any violation fails the run. With --screenshots <dir>, also saves a
// phone-width screenshot of every story, for the "open the Storybook on a phone" check.
//
//   npm run build-storybook && npm run test:a11y [-- --screenshots out/]
//
// Uses Playwright's Chromium; set PLAYWRIGHT_CHROMIUM_PATH to use an existing browser binary instead.
import { AxeBuilder } from '@axe-core/playwright';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../packages/ui/storybook-static/', import.meta.url));
if (!existsSync(join(root, 'index.json'))) {
  console.error('Build Storybook first: npm run build-storybook');
  process.exit(2);
}
const shotsArg = process.argv.indexOf('--screenshots');
const shotsDir = shotsArg > 0 ? process.argv[shotsArg + 1] : null;
if (shotsDir) mkdirSync(shotsDir, { recursive: true });

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0])).replace(/^(\.\.[/\\])+/, '');
  let file = join(root, path);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) {
    res.statusCode = 404;
    return res.end();
  }
  res.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const index = JSON.parse(readFileSync(join(root, 'index.json'), 'utf8'));
const stories = Object.values(index.entries).filter((e) => e.type === 'story');

const browser = await chromium.launch(
  process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {},
);
// Reduced motion: the skeleton pulse would otherwise be caught mid-fade, and screenshots should be stable.
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
const page = await context.newPage();

let failures = 0;
let rulesPassed = 0;
for (const story of stories) {
  for (const theme of ['light', 'dark']) {
    await page.goto(`${base}/iframe.html?id=${story.id}&viewMode=story&globals=theme:${theme}`);
    await page.waitForSelector('#storybook-root > *', { timeout: 15_000 });
    await page.evaluate(() => document.fonts.ready);
    const results = await new AxeBuilder({ page })
      .include('#storybook-root')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const label = `${story.title} / ${story.name} (${theme})`;
    rulesPassed += results.passes.length;
    if (results.violations.length) {
      failures += results.violations.length;
      console.log(`✗ ${label}`);
      for (const v of results.violations) {
        console.log(`    ${v.id}: ${v.help}`);
        for (const n of v.nodes.slice(0, 3))
          console.log(`      ${n.target.join(' ')} — ${n.failureSummary?.split('\n').slice(1).join(' ').trim()}`);
      }
    } else {
      console.log(`✓ ${label}`);
    }
    if (shotsDir) await page.screenshot({ path: join(shotsDir, `${story.id}--${theme}.png`), fullPage: true });
  }
}

// Layout stability (guide chapter 14): a loading state must reserve exactly the space of the loaded one, so every
// card sits in the same place in both. Pairs are stories whose ids differ only by loading/ready.
const PAIRS = [
  ['layout-page-shell--loading', 'layout-page-shell--loaded'],
  ['components-stattile--loading', 'components-stattile--ready'],
  ['components-sparkline--in-list-loading', 'components-sparkline--in-list-ready'],
];
const cardRects = async (id) => {
  await page.goto(`${base}/iframe.html?id=${id}&viewMode=story&globals=theme:light`);
  await page.waitForSelector('#storybook-root > *');
  await page.evaluate(() => document.fonts.ready);
  return page.$$eval('.isa-card', (els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height].map(Math.round);
    }),
  );
};
for (const [a, b] of PAIRS) {
  const [ra, rb] = [await cardRects(a), await cardRects(b)];
  if (JSON.stringify(ra) === JSON.stringify(rb) && ra.length) {
    console.log(`✓ no layout shift: ${a} → ${b} (${ra.length} cards)`);
  } else {
    failures++;
    console.log(`✗ layout shift between ${a} and ${b}:\n    ${JSON.stringify(ra)}\n    ${JSON.stringify(rb)}`);
  }
}

await browser.close();
server.close();
console.log(
  `\n${stories.length} stories × 2 themes checked (${rulesPassed} rule checks passed); ${failures} failure${failures === 1 ? '' : 's'}.`,
);
process.exit(failures ? 1 : 0);
