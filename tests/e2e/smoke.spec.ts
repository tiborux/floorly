import { test, expect } from '@playwright/test';
import { openPlan, openEmptyFlat, viewer } from './helpers';

test('opens a plan at the entrance without errors', async ({ page }) => {
  const errors = await openPlan(page);
  await expect(page.locator('canvas').first()).toBeVisible();
  expect(await viewer(page, (v) => v.rooms.get(v.st.currentRoom)?.name)).toBe('Recibidor');
  expect(errors).toEqual([]);
});

test('toggles the aerial view and shows the room labels', async ({ page }) => {
  await openPlan(page);
  await page.locator('#modePlan').click();
  expect(await viewer(page, (v) => v.st.aerial)).toBe(true);
  await expect(page.locator('#modePlan')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.room-label').first()).toBeVisible({ timeout: 20_000 }); // software rendering of a furnished flat is slow
  await page.locator('#modeWalk').click();
  expect(await viewer(page, (v) => v.st.aerial)).toBe(false);
  await expect(page.locator('#modeWalk')).toHaveAttribute('aria-pressed', 'true');
});

test('each view shows only its own tools', async ({ page }) => {
  await openPlan(page);
  await expect(page.locator('#toggleMap')).toBeVisible(); // walking: the minimap switch...
  await expect(page.locator('#edit')).toBeHidden(); // ...but no plan editing
  await page.locator('#modePlan').click();
  await expect(page.locator('#edit')).toBeVisible();
  await expect(page.locator('#toggleMap')).toBeHidden();
  await expect(page.locator('#furnish3d')).toBeHidden(); // the editor has its own catalog button
});

test('leaving the plan view closes the editor', async ({ page }) => {
  await openPlan(page);
  await page.locator('#modePlan').click();
  await page.locator('#edit').click();
  await expect(page.locator('#editPanel')).toBeVisible();
  await page.locator('#modeWalk').click();
  await expect(page.locator('#editPanel')).toBeHidden();
});

test('adds a catalog piece from the editor and undoes it', async ({ page }) => {
  await openEmptyFlat(page);
  const pieces = () => viewer(page, (v) => (v.raw.furniture ?? []).filter((f) => f.type === 'catalog').length);
  await page.locator('#modePlan').click();
  await page.locator('#edit').click();
  await expect(page.locator('#editPanel')).toBeVisible();
  await page.locator('#editFurnish').click();
  await page.locator('.catalog-add').first().click();
  expect(await pieces()).toBe(1);
  await page.locator('#editUndo').click();
  expect(await pieces()).toBe(0);
});

test('places a catalog piece from first person with B and F', async ({ page }) => {
  await openEmptyFlat(page);
  const pieces = () => viewer(page, (v) => (v.raw.furniture ?? []).filter((f) => f.type === 'catalog').length);
  await page.keyboard.press('b');
  await expect(page.locator('#catalogPanel')).toBeVisible();
  await page.locator('.catalog-add').first().click();
  await expect(page.locator('#grabHint')).toContainText('colocar');
  await page.keyboard.press('f');
  await expect.poll(pieces).toBe(1);
});

test('the view switch buttons sit evenly inside their pill', async ({ page }) => {
  await openPlan(page);
  const gaps = await page.evaluate(() => {
    const box = (id: string) => document.getElementById(id)!.getBoundingClientRect();
    const pill = box('modeSwitch'), walk = box('modeWalk'), plan = box('modePlan');
    return { left: walk.left - pill.left, right: pill.right - plan.right, top: walk.top - pill.top, bottom: pill.bottom - walk.bottom };
  });
  expect(Math.abs(gaps.top - gaps.bottom)).toBeLessThan(0.6); // it used to overflow by 2px at the bottom
  expect(Math.abs(gaps.left - gaps.right)).toBeLessThan(0.6);
  expect(Math.abs(gaps.left - gaps.top)).toBeLessThan(0.6);
});

test('every single-row pill is the same height, top and bottom', async ({ page }) => {
  await page.setViewportSize({ width: 1432, height: 900 });
  await openPlan(page);
  const heights = await page.evaluate(() => {
    const sel = ['.pill.brand', '.select-pill:not(.with-icon)', '.select-pill.with-icon', '#modeSwitch', '.toolbar', '#planInfo', '#ficha', '#hint'];
    return Object.fromEntries(sel.map((s) => [s, +document.querySelector(s)!.getBoundingClientRect().height.toFixed(1)]));
  });
  for (const [selector, h] of Object.entries(heights)) expect(h, selector).toBeCloseTo(42, 0);
});
