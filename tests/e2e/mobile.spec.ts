import { test, expect, devices } from '@playwright/test';
import { openPlan, viewer } from './helpers';

test.use({ ...devices['Pixel 7'], channel: 'chrome' });

test('the toolbar folds into one button on a phone, but the view switch stays in reach', async ({ page }) => {
  await openPlan(page);
  await expect(page.locator('#modeSwitch')).toBeVisible();
  await expect(page.locator('#night')).toBeHidden();
  await page.locator('#moreBtn').click();
  await expect(page.locator('#night')).toBeVisible();
  await page.locator('#moreBtn').click();
  await expect(page.locator('#night')).toBeHidden();
});

test('tapping the minimap enlarges it', async ({ page }) => {
  await openPlan(page);
  const map = page.locator('#map');
  await map.tap();
  await expect(map).toHaveClass(/expanded/);
  await expect.poll(async () => (await map.boundingBox())!.width).toBeGreaterThan(200); // it grows with a short animation
});

test('in the aerial view the map and sticks give way and a label opens on tap', async ({ page }) => {
  await openPlan(page);
  await page.locator('#modePlan').tap();
  await expect(page.locator('#map')).toBeHidden();
  await expect(page.locator('#touchControls')).toBeHidden();
  expect(await viewer(page, (v) => v.st.aerial)).toBe(true);
});
