import { test, expect } from '@playwright/test';
import { openPlan, viewer } from './helpers';

test('opens a plan at the entrance without errors', async ({ page }) => {
  const errors = await openPlan(page);
  await expect(page.locator('canvas').first()).toBeVisible();
  expect(await viewer(page, (v) => v.rooms.get(v.st.currentRoom)?.name)).toBe('Recibidor');
  expect(errors).toEqual([]);
});

test('toggles the aerial view and shows the room labels', async ({ page }) => {
  await openPlan(page);
  await page.locator('#air').click();
  expect(await viewer(page, (v) => v.st.aerial)).toBe(true);
  await expect(page.locator('.room-label').first()).toBeVisible();
  await page.locator('#air').click();
  expect(await viewer(page, (v) => v.st.aerial)).toBe(false);
});

test('adds a catalog piece from the editor and undoes it', async ({ page }) => {
  await openPlan(page);
  const pieces = () => viewer(page, (v) => (v.raw.furniture ?? []).filter((f) => f.type === 'catalog').length);
  await page.locator('#edit').click();
  await expect(page.locator('#editPanel')).toBeVisible();
  await page.locator('#editFurnish').click();
  await page.locator('.catalog-add').first().click();
  expect(await pieces()).toBe(1);
  await page.locator('#editUndo').click();
  expect(await pieces()).toBe(0);
});

test('places a catalog piece from first person with B and F', async ({ page }) => {
  await openPlan(page);
  const pieces = () => viewer(page, (v) => (v.raw.furniture ?? []).filter((f) => f.type === 'catalog').length);
  await page.keyboard.press('b');
  await expect(page.locator('#catalogPanel')).toBeVisible();
  await page.locator('.catalog-add').first().click();
  await expect(page.locator('#grabHint')).toContainText('colocar');
  await page.keyboard.press('f');
  await expect.poll(pieces).toBe(1);
});
