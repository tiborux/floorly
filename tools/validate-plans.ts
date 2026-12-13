// Validates every src/plans/*/plan.json against plan.schema.json plus semantic checks.
// Usage: npm run validate [path/to/plan.json ...]
import fs from 'node:fs';
import path from 'node:path';
import Ajv from 'ajv';
import type { Point, RawPlan } from '../src/types';

const root = path.resolve(import.meta.dirname, '../src/plans');
const schema = JSON.parse(fs.readFileSync(path.join(root, 'plan.schema.json'), 'utf8'));
const validate = new Ajv({ allErrors: true, strict: false }).compile(schema);

const files = process.argv.length > 2
  ? process.argv.slice(2)
  : fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(root, d.name, 'plan.json')).filter(fs.existsSync);

function inPolygon(x: number, y: number, poly: Point[]): boolean {
  let v = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) v = !v;
  }
  return v;
}

function semantic(p: RawPlan): string[] {
  const errs: string[] = [];
  const roomIds = new Set(p.rooms.map((r) => r.id));
  if (roomIds.size !== p.rooms.length) errs.push('duplicate room ids');
  for (const [k, v] of Object.entries({ startRoom: p.startRoom, defaultRoom: p.defaultRoom }))
    if (v != null && !roomIds.has(v)) errs.push(`${k}=${v} is not a room id`);
  for (const z of p.roomZones ?? []) if (!roomIds.has(z.room)) errs.push(`roomZones refers to unknown room ${z.room}`);
  for (const a of p.actions ?? []) if (!roomIds.has(a.room)) errs.push(`action "${a.id}" refers to unknown room ${a.room}`);
  for (const r of p.rooms) if (!inPolygon(r.spawn.x, r.spawn.y, p.outline)) errs.push(`room ${r.id} spawn is outside the outline`);
  p.walls.forEach((w, i) => {
    const L = Math.hypot(w.to[0] - w.from[0], w.to[1] - w.from[1]);
    if (L < 1e-6) errs.push(`wall #${i} has zero length`);
    let end = 0;
    for (const o of [...(w.openings ?? [])].sort((a, b) => a.at - b.at)) {
      if (o.at < end - 1e-6) errs.push(`wall #${i}: openings overlap at ${o.at}`);
      end = o.at + o.width;
      if (end > L + 1e-6) errs.push(`wall #${i}: opening at ${o.at} (+${o.width}) exceeds wall length ${L.toFixed(1)}`);
    }
  });
  return errs;
}

let failed = false;
for (const f of files) {
  const plan: RawPlan = JSON.parse(fs.readFileSync(f, 'utf8'));
  const errs: string[] = [];
  if (!validate(plan)) for (const e of validate.errors ?? []) errs.push(`${e.instancePath || '/'} ${e.message}`);
  else errs.push(...semantic(plan));
  console.log(`${errs.length ? '✗' : '✓'} ${path.relative(process.cwd(), f)}`);
  for (const e of errs) console.log('    ' + e);
  failed ||= errs.length > 0;
}
process.exit(failed ? 1 : 0);
