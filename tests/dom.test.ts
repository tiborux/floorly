import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const html = readFileSync(resolve(root, 'index.html'), 'utf8');
const registry = readFileSync(resolve(root, 'src/app/ui/dom.ts'), 'utf8');

const pageIds = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]).sort();
const typedIds = [...registry.matchAll(/^ {2}(\w+): [\w]+;$/gm)].map((m) => m[1]).sort();

describe('typed DOM registry', () => {
  it('lists exactly the ids of index.html', () => {
    expect(typedIds).toEqual(pageIds);
  });

  it('has no duplicate ids in the page', () => {
    expect(new Set(pageIds).size).toBe(pageIds.length);
  });
});
