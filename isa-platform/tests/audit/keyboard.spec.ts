import { expect, test, type Page } from '@playwright/test';
import { open, resolve, SCREENS, signIn } from './helpers';

// The "unplug the mouse" check (guide chapter 29), scripted so it runs on every change: walk each screen with
// Tab alone and record where focus goes. Every control a pointer can use must be reachable, every stop must
// show where focus is, the skip link comes first, and focus must leave the page rather than loop inside it.

interface Stop {
  key: string;
  label: string;
  indicator: boolean;
}

/** Describes the focused element: a stable key, a readable label, and whether a focus indicator is drawn. */
const describeFocus = (page: Page) =>
  page.evaluate((): Stop | null => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    const cs = getComputedStyle(el);
    const outline = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0;
    const ring = cs.boxShadow !== 'none';
    const path: string[] = [];
    for (let e: Element | null = el; e && e !== document.body; e = e.parentElement) {
      path.unshift(`${e.tagName}:${Array.prototype.indexOf.call(e.parentElement?.children ?? [], e)}`);
    }
    const label = (el.getAttribute('aria-label') ?? el.textContent ?? el.tagName).trim().slice(0, 50);
    return { key: path.join('/'), label: `${el.tagName.toLowerCase()} "${label}"`, indicator: outline || ring };
  });

/**
 * Controls a pointer user can reach: visible, enabled, not inert, and in the tab order. Composite widgets are
 * one Tab stop with arrow keys inside, by design: a Radix radio group's root hands focus to its checked item, and
 * a native radio group is one stop per name. Those count as reached when any of their items is.
 */
const reachableTargets = (page: Page) =>
  page.evaluate(() => {
    const sel = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]';
    const out: string[] = [];
    const radioGroups = new Set<string>();
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
      if (el.tabIndex < 0 || el.closest('[inert]')) continue;
      if (el.matches('[role="radiogroup"], [role="tablist"], [role="toolbar"]')) continue;
      if (el instanceof HTMLInputElement && el.type === 'radio') {
        const others = document.querySelectorAll<HTMLInputElement>(`input[type="radio"][name="${el.name}"]`);
        const stop = Array.from(others).find((r) => r.checked) ?? others[0];
        if (el !== stop || radioGroups.has(el.name)) continue;
        radioGroups.add(el.name);
      }
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden') continue;
      const path: string[] = [];
      for (let e: Element | null = el; e && e !== document.body; e = e.parentElement) {
        path.unshift(`${e.tagName}:${Array.prototype.indexOf.call(e.parentElement?.children ?? [], e)}`);
      }
      out.push(path.join('/'));
    }
    return out;
  });

for (const screen of SCREENS) {
  test(`${screen}: every control reachable by Tab, focus always visible, skip link first, no trap`, async ({
    page,
  }) => {
    await signIn(page);
    const path = await resolve(page, screen);
    await open(page, path);
    expect(await page.locator('[tabindex]:not([tabindex="0"]):not([tabindex="-1"])').count(), 'positive tabindex').toBe(
      0,
    );

    // A fresh load: the first Tab starts from the top of the document, where the skip link must be.
    await page.reload();
    await open(page, path);
    const stops: Stop[] = [];
    for (let i = 0; i < 400; i++) {
      await page.keyboard.press('Tab');
      const stop = await describeFocus(page);
      if (!stop || (stops.length && stop.key === stops[0]!.key)) break; // left the page, or wrapped round
      stops.push(stop);
    }
    expect(stops.length, 'tab stops').toBeGreaterThan(3);
    expect(stops.length, 'focus never left the page: a trap or an endless list').toBeLessThan(400);
    expect(stops[0]!.label).toMatch(/Skip to content/);
    expect(
      stops.filter((s) => !s.indicator).map((s) => s.label),
      'stops with no visible focus',
    ).toEqual([]);

    const visited = new Set(stops.map((s) => s.key));
    const missed = (await reachableTargets(page)).filter((k) => !visited.has(k));
    expect(missed, 'controls Tab never reached').toEqual([]);
  });
}

test('following a link moves focus to the new screen and names it in the title', async ({ page }) => {
  await signIn(page);
  await open(page, '/');
  const link = page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Risk' });
  await link.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/risk$/);
  await expect(page).toHaveTitle('Risk · ISA');
  expect(await page.evaluate(() => document.activeElement?.id)).toBe('main');
  // Once the screen has loaded, the next Tab goes into it, not back along the navigation.
  await page.locator('h1.hero').waitFor();
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'));
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => Boolean(document.activeElement?.closest('main')))).toBe(true);
});
