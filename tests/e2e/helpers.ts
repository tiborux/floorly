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
