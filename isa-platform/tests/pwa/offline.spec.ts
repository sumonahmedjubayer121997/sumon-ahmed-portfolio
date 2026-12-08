import { expect, test } from '@playwright/test';
import { open, signIn } from '../audit/helpers';

// The installable app (guide chapter 34), against the production build, where the service worker exists. The
// rules under test: the shell works offline; data offline is the last copy, under a visible banner; a screen with
// no recent copy says so; signing out removes every saved copy from the device.

test('installable: a manifest with the icons a phone needs, and a worker that controls the page', async ({ page }) => {
  const manifest = (await (await page.request.get('/manifest.webmanifest')).json()) as {
    icons: { src: string; sizes: string; purpose?: string }[];
  };
  expect(manifest).toMatchObject({ name: 'ISA Monitor', display: 'standalone', start_url: '/' });
  const sizes = manifest.icons.map((i) => `${i.sizes}${i.purpose ? ` ${i.purpose}` : ''}`);
  expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512', '512x512 maskable']));
  for (const icon of manifest.icons) expect((await page.request.get(icon.src)).status()).toBe(200);
  const sw = await page.request.get('/sw.js');
  expect(sw.headers()['cache-control']).toBe('no-cache');

  await signIn(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  expect(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
});

test('offline: the last copy, under a banner; a screen never opened says it has nothing; sign-out clears it', async ({
  page,
  context,
}) => {
  await signIn(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // now controlled, so the next loads are cached
  await open(page, '/');
  await open(page, '/risk');
  await context.setOffline(true);

  await page.reload();
  await expect(page.getByText('You are offline')).toBeVisible();
  await expect(page.getByText(/Showing the copy saved at/)).toBeVisible();
  await expect(page.locator('h1.hero')).toHaveText(/£[\d,]+/);

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Journal' }).click();
  await expect(page.getByText(/no copy of this from the last 24 hours/).first()).toBeVisible();

  await context.setOffline(false);
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByLabel('Password')).toBeVisible();
  expect(await page.evaluate(() => caches.has('isa-data'))).toBe(false);
});
