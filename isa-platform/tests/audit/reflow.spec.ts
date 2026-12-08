import { expect, test } from '@playwright/test';
import { open, resolve, SCREENS, signIn } from './helpers';

// 200% browser zoom on a 1280px window is a 640px viewport; WCAG 1.4.10 asks for reflow down to 320px. At both,
// the page must not scroll sideways: wide tables scroll inside their own region, never the whole page.
for (const width of [640, 320]) {
  test.describe(`${width}px wide`, () => {
    test.use({ viewport: { width, height: 800 } });
    for (const screen of SCREENS) {
      test(`${screen} reflows without sideways scrolling`, async ({ page }) => {
        await signIn(page);
        await open(page, await resolve(page, screen));
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow).toBeLessThanOrEqual(0);
      });
    }
  });
}

test('reduced motion: the hero figure shows its final value at once, without counting up', async ({ page }) => {
  await signIn(page);
  await open(page, '/risk');
  const hero = page.locator('h1.hero');
  const first = await hero.textContent();
  await page.waitForTimeout(800);
  expect(await hero.textContent()).toBe(first);
  const transition = await page
    .locator('.isa-disclosure__panel')
    .first()
    .evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(transition).toBe('0s');
});
