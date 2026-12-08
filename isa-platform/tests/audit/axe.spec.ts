import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { open, resolve, SCREENS, signIn } from './helpers';

// axe on every screen (guide chapter 29), both themes, desktop and phone, and again with every "View as table"
// panel open: a chart's table is its accessible equivalent, so it is audited as much as the chart.
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const VIEWS = [
  { name: 'desktop light', colorScheme: 'light', viewport: { width: 1280, height: 900 } },
  { name: 'phone dark', colorScheme: 'dark', viewport: { width: 390, height: 844 } },
] as const;

for (const view of VIEWS) {
  test.describe(view.name, () => {
    test.use({ colorScheme: view.colorScheme, viewport: view.viewport });
    for (const screen of SCREENS) {
      test(`${screen} has no detectable violations, with its tables open`, async ({ page }) => {
        await signIn(page);
        const path = await resolve(page, screen);
        await open(page, path);
        const closed = await new AxeBuilder({ page }).withTags(TAGS).analyze();
        // Open them one at a time: each opened panel leaves the "closed" set, so re-query after every click.
        const closedTrigger = page.locator('.isa-disclosure__trigger[data-state="closed"]');
        while ((await closedTrigger.count()) > 0) await closedTrigger.first().click();
        const opened = await new AxeBuilder({ page }).withTags(TAGS).analyze();
        const report = [...closed.violations, ...opened.violations].map(
          (v) =>
            `${v.id}: ${v.help} — ${v.nodes
              .map((n) => n.target.join(' '))
              .slice(0, 3)
              .join(' | ')}`,
        );
        expect(report).toEqual([]);
      });
    }
  });
}
