// Enforces the token rules (guide Appendix A) wherever interface code lives:
//   1. No colour literal (hex, rgb(), hsl()) outside packages/ui/src/styles/tokens.css.
//   2. --ink-tertiary is never a text colour: at 2.8:1 it is for decoration and disabled states only.
//   3. CSS lengths come from tokens. Literal px is allowed only for hairlines and strokes (1px, 1.5px, 2px),
//      in media queries (which cannot read custom properties), and in tokens.css itself.
//   4. Tailwind spacing utilities use only the nine-value set: 1, 2, 3, 4, 5, 6, 8, 12, 16 (4 to 64px).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const SCAN = ['packages/ui/src', 'apps/web/src', 'apps/web/index.html'];
// Token definitions: tokens.css, and theme.css, which mirrors them for Tailwind (breakpoints must be literal there).
const TOKEN_FILES = new Set(['packages/ui/src/styles/tokens.css', 'packages/ui/src/styles/theme.css']);
const problems = [];

// The light and dark page backgrounds, as tokens.css defines them (the first --bg is light, the second dark).
const BG = (() => {
  const [light, dark] = [
    ...readFileSync(join(root, 'packages/ui/src/styles/tokens.css'), 'utf8').matchAll(/--bg:\s*(#[0-9a-fA-F]{6})/g),
  ].map((m) => m[1].toLowerCase());
  return { light, dark };
})();

function* files(path) {
  const abs = join(root, path);
  if (statSync(abs).isFile()) return yield abs;
  for (const name of readdirSync(abs)) {
    if (name === 'node_modules' || name === 'storybook-static' || name === 'dist') continue;
    yield* files(join(path, name));
  }
}

const COLOUR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/;
const TERTIARY_TEXT = /(?<![-\w])color:\s*var\(--ink-tertiary\)|\btext-ink-tertiary\b/;
const PX = /(?<![\w.-])(\d+(?:\.\d+)?)px\b/g;
const ALLOWED_PX = new Set(['0', '1', '1.5', '2']);
const SPACING_CLASS =
  /(?<![\w-])-?(?:p|px|py|pt|pr|pb|pl|ps|pe|m|mx|my|mt|mr|mb|ml|ms|me|gap|gap-x|gap-y|space-x|space-y|inset|inset-x|inset-y|top|right|bottom|left)-(\d+(?:\.\d+)?)(?![\w.])/g;
const ALLOWED_SPACING = new Set(['0', '1', '2', '3', '4', '5', '6', '8', '12', '16']);

for (const scan of SCAN) {
  for (const file of files(scan)) {
    const rel = relative(root, file);
    if (!/\.(css|tsx?|html)$/.test(rel) || TOKEN_FILES.has(rel) || /\.test\.tsx?$/.test(rel)) continue;
    const isColourMaths = rel.endsWith('/color.ts'); // parses hex values; contains none of its own
    // Blank out comments (keeping line numbers) so prose about values is not mistaken for values.
    const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
    text.split('\n').forEach((line, i) => {
      const at = `${rel}:${i + 1}`;
      const code = line.replace(/(^|[^:])\/\/.*$/, '$1');
      // The one place a colour must be literal: <meta name="theme-color"> cannot read CSS. It is allowed only when
      // it equals the --bg token for its scheme, so the browser chrome and the page can never drift apart.
      const themeColour =
        /<meta name="theme-color" content="(#[0-9a-fA-F]{6})" media="\(prefers-color-scheme: (light|dark)\)"/.exec(
          code,
        );
      if (themeColour) {
        if (themeColour[1].toLowerCase() !== BG[themeColour[2]])
          problems.push(
            `${at}: theme-color ${themeColour[1]} is not the ${themeColour[2]} --bg token (${BG[themeColour[2]]})`,
          );
      } else if (!isColourMaths && COLOUR.test(code)) problems.push(`${at}: colour literal outside tokens.css`);
      // Disabled controls are exempt from contrast requirements (WCAG 1.4.3); that is the one allowed use.
      const disabledRule = /:disabled/.test(
        text
          .split('\n')
          .slice(Math.max(0, i - 6), i + 1)
          .join('\n'),
      );
      if (TERTIARY_TEXT.test(code) && !disabledRule) problems.push(`${at}: --ink-tertiary used as a text colour`);
      if (rel.endsWith('.css') && !/@media|@container/.test(code)) {
        for (const [, n] of code.matchAll(PX))
          if (!ALLOWED_PX.has(n)) problems.push(`${at}: literal ${n}px; use a token`);
      }
      if (/\.(tsx|html)$/.test(rel) && /class(Name)?=/.test(code)) {
        for (const [, n] of code.matchAll(SPACING_CLASS)) {
          if (!ALLOWED_SPACING.has(n)) problems.push(`${at}: spacing utility "${n}" is outside the nine-value set`);
        }
      }
    });
  }
}

if (problems.length) {
  console.error(`Token check failed:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log('Token check passed.');
