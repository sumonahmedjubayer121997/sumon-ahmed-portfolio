import { expect, test } from '@playwright/test';

// The one end-to-end test (guide chapter 28). Sign in, read the overview, open a holding, change a filter and
// see a number: authentication, routing, data fetching, rendering and URL state, which is most of the ways the
// application can be completely broken. One reliable path is worth more than twelve brittle journeys.
test('sign in, read the verdict, open a holding, change the range, see a price', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/');
  await page.getByLabel('Password').fill(process.env.APP_PASSWORD ?? '');
  await page.getByRole('button', { name: 'Sign in' }).click();

  // The overview answers its question first, then shows the value in pounds.
  await expect(page.getByText('Am I inside my policy?')).toBeVisible();
  await expect(page.getByText(/£\d{1,3}(,\d{3})+/).first()).toBeVisible();

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Holdings' }).click();
  await expect(page).toHaveURL(/\/holdings$/);
  const first = page.getByRole('table').getByRole('link').first();
  const ticker = (await first.textContent())!.trim();
  await first.click();
  await expect(page).toHaveURL(new RegExp(`/holdings/${ticker.replace('.', '\\.')}`));
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  await page.getByRole('radio', { name: '3M' }).click();
  await expect(page).toHaveURL(/range=3M/);
  await expect(page.getByText('Price · 3M')).toBeVisible();
  // A price in its own currency (pence for a London listing quoted in GBX), beside the date it was struck on.
  await expect(page.getByText(/\d[\d,]*\.\d{2}(p| [A-Z]{3}) on \d{1,2} [A-Z][a-z]{2} \d{4}/).first()).toBeVisible();
  await expect(page.getByRole('img', { name: /closing prices|Sample/ }).first()).toBeVisible();

  expect(errors).toEqual([]);
});
