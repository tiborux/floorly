// The plan data model. A plan is JSON on disk (`RawPlan`, see src/plans/README.md and plan.schema.json); `normalizePlan()`
// turns it into a `Plan` with defaults applied and the walls resolved into segments.
import type { FurnitureEntry } from './furniture';

/** x, y in plan units. */
export type Point = [number, number];

export interface Opening {
  type: 'door' | 'window';
  /** Distance from the wall start. */
  at: number;
  width: number;
  thickness?: number;
  /** Windows: offset of a radiator strip under the window. */
  radiator?: Point;
  /** Windows: roller-blind housing above. */
  blind?: boolean;
  /** Doors: draw a closed door leaf (it then blocks the passage, e.g. the front door). */
  leaf?: boolean;
}

export interface Wall {
  from: Point;
  to: Point;
  thickness: number;
  loadBearing?: boolean;
  openings?: Opening[];
}

export interface Room {
  id: number;
  name: string;
  description?: string;
  /** m² printed in the listing (otherwise computed from the polygon). */
  area?: number;
  polygon?: Point[];
  spawn: { x: number; y: number; yaw: number };
}

/** Ordered rule, first match wins; null = unbounded, ranges are [min, max). */
export interface RoomZone {
  room: number;
  x: [number | null, number | null];
  y: [number | null, number | null];
}

export interface PlanAction {
  id: string;
  room: number;
  labels: { on: string; off: string };
}

/** One resolved piece of wall, door or window. */
export interface Segment {
  type: 'wall' | 'door' | 'window';
  x: number;
  y: number;
  X: number;
  Y: number;
  /** Thickness. */
  t: number;
  /** Load-bearing wall. */
  bearing?: boolean;
  radiator?: Point;
  blind?: boolean;
  leaf?: boolean;
}

export interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** The plan as it is written in plan.json (or imported): optional fields still optional. */
export interface RawPlan {
  schemaVersion: number;
  id: string;
  title?: string;
  subtitle?: string;
  infoTitle?: string;
  /** m² from the listing; computed from the geometry when absent. */
  areas?: { usable?: number; built?: number };
  info?: string[];
  source?: unknown;
  unitCm?: number;
  height?: number;
  outline: Point[];
  ceilings?: number[][];
  floor?: { uvScale?: Point };
  walls: Wall[];
  rooms: Room[];
  roomZones?: RoomZone[];
  defaultRoom?: number;
  startRoom?: number;
  overview?: Partial<Overview>;
  furniture?: FurnitureEntry[];
  actions?: PlanAction[];
  /** Optional; windows get spot lights and rooms with a polygon get a lamp when omitted. */
  lighting?: any;
  /** Default level of detail for this plan. */
  detail?: 'high' | 'low';
}

export interface Overview {
  center: Point;
  distance: number;
  min: number;
  max: number;
}

/** A plan after `normalizePlan()`: defaults applied, walls resolved into segments. */
export interface Plan extends Omit<RawPlan, 'unitCm' | 'height' | 'info' | 'furniture' | 'actions' | 'defaultRoom' | 'startRoom' | 'overview'> {
  unitCm: number;
  height: number;
  info: string[];
  furniture: FurnitureEntry[];
  actions: PlanAction[];
  defaultRoom: number;
  startRoom: number;
  overview: Overview;
  segments: Segment[];
  bounds: Bounds;
}

/** What a plan's furniture module returns from `build()`. */
export interface PlanModule {
  actions: Record<string, { active: () => boolean; toggle: () => void }>;
  /** Extra collision test. */
  blocked?: (x: number, y: number) => boolean;
  drawMap?: (ctx: CanvasRenderingContext2D) => void;
}

export interface PlanBuilder {
  build: (api: { changed: () => void }) => PlanModule;
}
