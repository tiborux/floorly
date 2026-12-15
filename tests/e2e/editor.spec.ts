import { test, expect, type Page } from '@playwright/test';
import { openPlan, openEmptyFlat, viewer } from './helpers';

// Drives the wall editor with a real mouse. Plan coordinates are turned into screen pixels through the live camera, the
// same way the editor turns pixels back into plan coordinates, so the tests do not depend on the window size.

// The editor splits walls where they meet, so the number of walls is not stable: compare total wall length and the bounding box.
const walls = (page: Page) => viewer(page, (v) => v.raw.walls.map((w) => [...w.from, ...w.to, w.thickness]));
const length = (page: Page) => viewer(page, (v) => Math.round(v.raw.walls.reduce((n, w) => n + Math.hypot(w.to[0] - w.from[0], w.to[1] - w.from[1]), 0) * 10) / 10);
const bbox = (page: Page) => viewer(page, (v) => {
  const xs = v.raw.walls.flatMap((w) => [w.from[0], w.to[0]]), ys = v.raw.walls.flatMap((w) => [w.from[1], w.to[1]]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map((n) => Math.round(n * 10) / 10);
});
const ON = /(^|\s)on(\s|$)/; // the buttons carry the class "on" while a tool is active; /on/ would also match "icon-btn"
const furniture = (page: Page) => viewer(page, (v) => (v.raw.furniture ?? []).length);

async function screenOf(page: Page, x: number, y: number) {
  return page.evaluate(([px, py]) => {
    const v = window.__viewer!;
    const k = (v.raw.unitCm ?? 1) / 100;
    const p = new (v.camera.position.constructor as new (x: number, y: number, z: number) => typeof v.camera.position)(px * k, 0.2, py * k);
    p.project(v.camera);
    const r = v.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
  }, [x, y]);
}

async function startEditing(page: Page, empty = false) {
  await (empty ? openEmptyFlat(page) : openPlan(page));
  await page.locator('#modePlan').click();
  await page.locator('#edit').click();
  await expect(page.locator('#editPanel')).toBeVisible();
  await page.waitForTimeout(600); // the camera flies to the aerial view
}

/** The midpoint of every wall, longest first (long walls are the easiest to hit). */
async function midpoints(page: Page) {
  return viewer(page, (v) =>
    v.raw.walls
      .map((w, i) => ({ i, x: (w.from[0] + w.to[0]) / 2, y: (w.from[1] + w.to[1]) / 2, len: Math.hypot(w.to[0] - w.from[0], w.to[1] - w.from[1]) }))
      .sort((a, b) => b.len - a.len),
  );
}

async function click(page: Page, x: number, y: number) {
  const s = await screenOf(page, x, y);
  await page.mouse.move(s.x, s.y);
  await page.mouse.down();
  await page.mouse.up();
}

test.describe('wall editor', () => {
  test('selecting a wall and dragging it sideways moves it, and undo brings it back', async ({ page }) => {
    await startEditing(page);
    const before = await bbox(page);
    const unit = await viewer(page, (v) => v.raw.unitCm ?? 1);
    // Press on wall midpoints, longest first, until one is picked (the idle hint goes away once a wall is selected).
    let grab: { x: number; y: number } | null = null;
    for (const m of await midpoints(page)) {
      const s = await screenOf(page, m.x, m.y);
      await page.mouse.move(s.x, s.y);
      await page.mouse.down();
      if (!(await page.locator('#editInfo').innerText()).startsWith('Arrastra un muro')) {
        grab = { x: m.x, y: m.y };
        break;
      }
      await page.mouse.up();
    }
    expect(grab).not.toBeNull();
    const { x, y } = grab!;
    const off = 40 / unit; // 40 cm along both axes, so the wall moves whichever way it runs (only its normal component counts)
    const a = await screenOf(page, x, y), b = await screenOf(page, x + off, y + off);
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2);
    await page.mouse.move(b.x, b.y);
    await expect(page.locator('#editInfo')).toContainText('Moviendo');
    await page.mouse.up();
    await expect(page.locator('#editUndo')).toBeEnabled();
    expect(await bbox(page)).not.toEqual(before);
    await page.locator('#editUndo').click();
    expect(await bbox(page)).toEqual(before);
  });

  test('demolishing an interior wall shortens the walls, and undo restores them', async ({ page }) => {
    await startEditing(page);
    const before = await length(page);
    await page.locator('#editDemolish').click();
    for (const m of await midpoints(page)) { // exterior walls are protected, so try them longest first until one falls
      await click(page, m.x, m.y);
      if ((await length(page)) < before) break;
    }
    expect(await length(page)).toBeLessThan(before);
    await page.locator('#editUndo').click();
    expect(await length(page)).toBe(before);
  });

  test('drawing a new wall adds it, and a too-short one is ignored', async ({ page }) => {
    await startEditing(page);
    const before = await length(page);
    const room = await viewer(page, (v) => {
      const r = v.raw.rooms.find((q) => q.polygon && q.polygon.length > 2)!;
      const xs = r.polygon!.map((p) => p[0]), ys = r.polygon!.map((p) => p[1]);
      return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, unit: v.raw.unitCm ?? 1 };
    });
    await page.locator('#editAdd').click();
    const step = 120 / room.unit;
    await click(page, room.x, room.y); // first corner
    await click(page, room.x + step, room.y); // second corner
    await expect.poll(() => length(page)).toBeGreaterThan(before + step * 0.5);
    const withWall = await length(page);
    await click(page, room.x, room.y + step); // a new first corner...
    await click(page, room.x + 2 / room.unit, room.y + step); // ...and a 2 cm "wall"
    expect(await length(page)).toBe(withWall);
    await page.locator('#editUndo').click();
    expect(await length(page)).toBeLessThan(withWall);
  });

  test('edits survive a reload, and reset throws them away', async ({ page }) => {
    await startEditing(page);
    const before = await length(page);
    await page.locator('#editDemolish').click();
    for (const m of await midpoints(page)) {
      await click(page, m.x, m.y);
      if ((await length(page)) < before) break;
    }
    const edited = await walls(page);
    expect(await length(page)).toBeLessThan(before);
    await page.reload();
    await page.waitForFunction(() => !!window.__viewer?.plan, undefined, { timeout: 45_000 });
    expect(await walls(page)).toEqual(edited);
    await page.locator('#modePlan').click();
    await page.locator('#edit').click();
    await page.locator('#editReset').click();
    expect(await length(page)).toBe(before);
  });

  test('keyboard: Escape leaves demolish mode and then the editor', async ({ page }) => {
    await startEditing(page);
    await page.locator('#editDemolish').click();
    await expect(page.locator('#editDemolish')).toHaveClass(ON);
    await page.keyboard.press('Escape');
    await expect(page.locator('#editDemolish')).not.toHaveClass(ON);
    await expect(page.locator('#editPanel')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#editPanel')).toBeHidden();
  });

  test('moving a catalog piece by dragging it, rotating it with R and removing it with Delete', async ({ page }) => {
    await startEditing(page, true);
    await page.locator('#editFurnish').click();
    await page.locator('.catalog-add').first().click();
    expect(await furniture(page)).toBe(1);
    const piece = () => viewer(page, (v) => ({ ...v.raw.furniture![0] }) as { x: number; y: number; rot?: number });
    const at = await piece();
    const unit = await viewer(page, (v) => v.raw.unitCm ?? 1);
    const a = await screenOf(page, at.x, at.y), b = await screenOf(page, at.x + 60 / unit, at.y);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2);
    await page.mouse.move(b.x, b.y);
    await page.mouse.up();
    await expect.poll(async () => (await piece()).x).not.toBe(at.x);
    const rot = (await piece()).rot ?? 0;
    await page.keyboard.press('r');
    await expect.poll(async () => (await piece()).rot ?? 0).not.toBe(rot);
    await page.keyboard.press('Delete');
    await expect.poll(() => furniture(page)).toBe(0);
  });

  test('turning a catalog piece over (upside down) with V or the button, and undoing it', async ({ page }) => {
    await startEditing(page, true);
    await page.locator('#editFurnish').click();
    await page.locator('.catalog-add').first().click();
    const flip = () => viewer(page, (v) => !!(v.raw.furniture![0] as { flip?: boolean }).flip);
    await expect(page.locator('#editFlip')).toBeVisible();
    expect(await flip()).toBe(false);
    await page.keyboard.press('v');
    await expect.poll(flip).toBe(true);
    await page.locator('#editFlip').click();
    await expect.poll(flip).toBe(false);
    expect(await viewer(page, (v) => 'flip' in v.raw.furniture![0])).toBe(false); // nothing saved when it is upright
    await page.keyboard.press('v');
    await expect.poll(flip).toBe(true);
    await page.keyboard.press('Control+z');
    await expect.poll(flip).toBe(false);
  });
});

test.describe('"Mi piso" tab', () => {
  test('lists placed pieces, saves a version, and brings it back after the piece is removed', async ({ page }) => {
    await startEditing(page, true);
    await expect(page.locator('.catalog-tabs')).toBeHidden(); // no editor, no tabs
    await page.locator('#editFurnish').click();
    await expect(page.locator('.catalog-tabs')).toBeVisible();
    await page.locator('.catalog-add').first().click();
    expect(await furniture(page)).toBe(1);

    await page.getByRole('tab', { name: 'Mi piso' }).click();
    await page.locator('.mine-view select').selectOption('all');
    await expect(page.locator('.mine-view .catalog-card')).toHaveCount(1);

    await page.locator('.mine-view input[type=text]').fill('Con una pieza');
    await page.getByRole('button', { name: 'Guardar versión' }).click();
    await expect(page.locator('.mine-view .catalog-card')).toHaveCount(2); // the piece and the version

    await page.getByRole('button', { name: /^Quitar /, exact: false }).first().click(); // take the piece out from the list
    await expect.poll(() => furniture(page)).toBe(0);

    await page.getByTitle('Volver a esta versión (se puede deshacer)').click();
    await expect.poll(() => furniture(page)).toBe(1);
    await page.locator('#editUndo').click(); // loading a version is an ordinary, undoable edit
    await expect.poll(() => furniture(page)).toBe(0);

    await page.reload();
    await page.waitForFunction(() => !!window.__viewer?.plan, undefined, { timeout: 45_000 });
    await page.locator('#modePlan').click();
    await page.locator('#edit').click();
    await page.locator('#editFurnish').click();
    await page.getByRole('tab', { name: 'Mi piso' }).click();
    await expect(page.getByTitle('Volver a esta versión (se puede deshacer)')).toHaveCount(1); // the version outlives the session
  });
});

test('the catalog shows a picture of each piece, groups series and remembers the last ones used', async ({ page }) => {
  await openPlan(page);
  await page.locator('#modePlan').click();
  await page.locator('#edit').click();
  await page.locator('#editFurnish').click();
  await expect(page.locator('.piece-thumb.ready').first()).toBeVisible({ timeout: 15000 }); // drawn by the thumbnail renderer
  await expect(page.locator('.piece-group h3').first()).toHaveText('KALLAX');
  await expect(page.locator('.piece-group h3', { hasText: 'Recientes' })).toHaveCount(0);
  await page.locator('.catalog-add.piece').nth(2).click();
  await page.locator('#catalogPanel .chip', { hasText: 'Mi piso' }).click();
  await page.locator('#catalogPanel .chip', { hasText: 'Catálogo' }).click();
  await expect(page.locator('.piece-group h3').first()).toHaveText('Recientes');
});
