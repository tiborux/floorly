import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, type Page } from '@playwright/test';
import type { Viewer } from '../../src/app/viewer/viewer';

declare global {
  interface Window {
    __viewer?: Viewer;
  }
}

/** Opens a plan and waits until the viewer has built it. Collects page errors so a test can assert there were none. */
export async function openPlan(page: Page, plan = 'puerto-tarna-11-real') {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(`/?plan=${plan}`);
  await page.waitForFunction(() => !!window.__viewer?.plan, undefined, { timeout: 45_000 });
  await expect(page.locator('#fallback')).toBeHidden();
  return errors;
}

/** Reads from the live viewer. */
export const viewer = <T>(page: Page, read: (v: Viewer) => T) => page.evaluate((src) => new Function('v', `return (${src})(v)`)(window.__viewer), read.toString());

/**
 * Opens the flat with no furniture in it, like the shipped plan used to be: the tests that count pieces or look for a free spot
 * need that. It plants a saved copy without furniture (only when there is none, so a reload keeps the test's own edits).
 */
export async function openEmptyFlat(page: Page, plan = 'puerto-tarna-11-real') {
  const raw = JSON.parse(readFileSync(resolve(process.cwd(), `src/plans/${plan}/plan.json`), 'utf8'));
  raw.furniture = [];
  await page.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); }, [`floorly:cambios:${plan}`, JSON.stringify(raw)]);
  return openPlan(page, plan);
}
