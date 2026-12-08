import type { Page } from '@playwright/test';

export const SCREENS = [
  '/',
  '/holdings',
  '/holdings/:first',
  '/allocation',
  '/risk',
  '/watchlist',
  '/journal',
  '/settings',
];

export async function signIn(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByLabel('Password').fill(process.env.APP_PASSWORD ?? '');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByText('Am I inside my policy?').waitFor();
}

/** Resolves /holdings/:first to the first holding in the table, so the audit follows whatever data is loaded. */
export async function resolve(page: Page, path: string): Promise<string> {
  if (!path.includes(':first')) return path;
  await page.goto('/holdings');
  const href = await page.getByRole('table').getByRole('link').first().getAttribute('href');
  return href!;
}

/** Loads a screen and waits until its data has arrived and the charts have drawn. */
export async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 15_000 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null)))));
}
