// Declarative furniture: turns plan.furniture entries into meshes using the parametric catalog.
//
//   { "type": "sofa", "x": 154, "y": 606, "w": 168, "d": 47 }
//
// Items are axis-aligned boxes in plan units (x, y = top-left corner). Heights and z are in metres.
import type * as T from 'three';
import { ctx, furniture, obs, S, setScale } from './ctx';
import { box, soft, pillow } from './primitives';
import { mat, oak, fabric, clothtex, metal } from './materials';
import { buildPlaced } from './catalogPieces';
import { cabinet, shelf, desk, chair, sofa, plant, pendant, bookcase, diningTable, daybed } from './parametric';
import type { FurnitureEntry, LegacyFurniture } from '../types/furniture';
import type { Plan } from '../types';

/**
 * A hand-built entry as the builders read it: positions and sizes already scaled to the legacy units. Each type only
 * reads the fields it needs (a chair has no `w`), so they are typed as present here.
 */
type Item = LegacyFurniture & { w: number; d: number; h: number; roughness?: number; radius?: number };

const color = (it: Item, fallback: T.MeshStandardMaterial) => (it.color ? mat(it.color, it.roughness ?? 0.8) : fallback);

export const builders: Record<string, (it: Item) => unknown> = {
  box: (it) => soft(it.x, it.y, it.w, it.d, it.z ?? 0, it.h, color(it, oak), it.radius ?? 0.02, it.solid ?? true),
  cabinet: (it) => cabinet(it.x, it.y, it.w, it.d, it.h ?? 2.2, it.side ?? false),
  wardrobe: (it) => cabinet(it.x, it.y, it.w, it.d, it.h ?? 2.2, it.side ?? false),
  shelf: (it) => shelf(it.x, it.y, it.w, it.d),
  desk: (it) => desk(it.x, it.y, it.w, it.d),
  chair: (it) => {
    chair(it.x, it.y);
    obs.push([it.x, it.y, 26, 26]);
  },
  sofa: (it) => sofa(it.x, it.y, it.w, it.d),
  plant: (it) => plant(it.x, it.y, it.z ?? 0, it.r ?? 5),
  pendant: (it) => pendant(it.x, it.y, it.z ?? 2.05, it.r ?? 9),
  rug: (it) => soft(it.x, it.y, it.w, it.d, 0.002, 0.013, color(it, mat('#c5b7a3', 1, 0, clothtex)), 0.005),
  bookcase: (it) => bookcase(it.x, it.y, it.w ?? 20, it.d ?? 39, it.color ? { frame: mat(it.color, 0.65) } : {}),
  // x, y = table centre; only the closed variant is shown (extending needs a plan module)
  diningTable: (it) => {
    diningTable(it.x, it.y, { radius: it.r ?? 26.3 });
    obs.push([it.x - (it.r ?? 26.3), it.y - (it.r ?? 26.3), 2 * (it.r ?? 26.3), 2 * (it.r ?? 26.3)]);
  },
  daybed: (it) => {
    const walnut = it.style === 'walnut',
      frame = mat(it.color ?? (walnut ? '#9a6846' : '#f3e8d7'), 0.65);
    daybed(it.x, it.y, it.w ?? 45, it.d ?? 90, walnut ? 'walnut' : 'oak', {
      frame,
      cloth: mat('#d9c9b5', 0.94, 0, clothtex),
      seam: mat('#c2b19c', 0.95),
      accent: metal,
    });
  },
  table: (it) => {
    const h = it.h ?? 0.74,
      m = color(it, oak);
    soft(it.x, it.y, it.w, it.d, h - 0.04, 0.04, m, 0.012, true);
    for (const xx of [it.x + 2, it.x + it.w - 5])
      for (const yy of [it.y + 2, it.y + it.d - 5]) box(xx, yy, 3, 3, 0, h - 0.04, m);
  },
  bed: (it) => {
    // frame + mattress + two pillows along the head (y = it.y side)
    soft(it.x, it.y, it.w, it.d, 0.12, 0.2, color(it, oak), 0.02, true);
    pillow(it.x + 1, it.y + 1, it.w - 2, it.d - 2, 0.32, 0.17, fabric);
    for (const f of [0.08, 0.55])
      pillow(it.x + it.w * f + 1, it.y + 3, it.w * 0.37, 14, 0.49, 0.1, mat('#e1d3bb', 0.93, 0, clothtex));
    box(it.x, it.y - 1.5, it.w, 1.5, 0.12, 0.7, color(it, oak));
  },
};

/**
 * Catalog pieces keep small details (stands, keys, legs) in the original 1.9 cm units. For plans in other units
 * the item is built in legacy units and its collision boxes are converted back.
 */
export function buildFurniture(items: FurnitureEntry[], plan: Plan) {
  const k = plan.unitCm / 1.9,
    S0 = S;
  setScale(0.019);
  try {
    for (const it of items) {
      if (it.type === 'catalog') continue;
      const build = builders[it.type];
      if (!build) throw new Error(`Unknown furniture type "${it.type}"`);
      const scaled = { ...it } as Item;
      for (const f of ['x', 'y', 'w', 'd', 'r'] as const) if (it[f] != null) scaled[f] = it[f] * k;
      ctx.group = furniture;
      const first = obs.length;
      build(scaled);
      for (let i = first; i < obs.length; i++) for (let j = 0; j < 4; j++) obs[i][j] /= k;
    }
  } finally {
    setScale(S0);
    ctx.group = furniture;
  }
  // catalog pieces work in the plan's real scale
  for (const it of items) if (it.type === 'catalog' && !it.hidden) buildPlaced(it, plan.unitCm); // `hidden`: being carried around
}
