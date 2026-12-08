import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

// Every story under Charts/, from the built Storybook's index: a new chart story is covered without editing this
// file. Unit tests of chart markup catch nothing; a screenshot of a known series catches what a person would see.
interface Entry {
  id: string;
  title: string;
  type: string;
}
const index = JSON.parse(readFileSync('packages/ui/storybook-static/index.json', 'utf8')) as {
  entries: Record<string, Entry>;
};
const stories = Object.values(index.entries).filter((e) => e.type === 'story' && e.title.startsWith('Charts'));

test('there are chart stories to compare', () => {
  expect(stories.length).toBeGreaterThan(10);
});

for (const story of stories) {
  for (const theme of ['light', 'dark'] as const) {
    test(`${story.id} (${theme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.goto(`/iframe.html?id=${story.id}&viewMode=story&globals=theme:${theme}`);
      await page.waitForSelector('#storybook-root > *');
      await page.evaluate(() => document.fonts.ready);
      // Charts size themselves from their container on the next frame; wait for that frame and one more.
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))),
      );
      await expect(page.locator('#storybook-root')).toHaveScreenshot(`${story.id}-${theme}.png`);
    });
  }
}
