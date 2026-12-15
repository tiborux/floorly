// Furniture: the hand-modelled pieces of a plan (`LegacyFurniture`) and the catalog (IKEA) pieces placed from the editor.

export type LegacyFurnitureType =
  | 'box' | 'cabinet' | 'wardrobe' | 'shelf' | 'desk' | 'chair' | 'sofa' | 'plant' | 'pendant' | 'rug'
  | 'table' | 'bed' | 'diningTable' | 'daybed' | 'bookcase';

export interface LegacyFurniture {
  type: LegacyFurnitureType;
  x: number;
  y: number;
  w?: number;
  d?: number;
  h?: number;
  z?: number;
  r?: number;
  color?: string;
  side?: boolean;
  solid?: boolean;
  style?: 'walnut' | 'oak';
  /** Transient: left out of the scene while the piece is carried in first person. Never saved. */
  hidden?: boolean;
}

/** One piece of the catalog (src/furniture/catalog.json). Sizes are centimetres. */
export interface CatalogItem {
  id: string;
  brand: string;
  name: string;
  cat: string;
  w: number;
  d: number;
  h: number;
  kind: string;
  color: string;
  /** Where to read about the piece (a search on the shop's site); generic pieces have none. */
  url?: string;
  params?: Record<string, unknown>;
}

/** A catalog piece placed in a plan: x, y = centre of its footprint in plan units, rot = clockwise degrees (0, 90, 180, 270). */
export interface Placed {
  type: 'catalog';
  item: string;
  x: number;
  y: number;
  rot?: number;
  /** Upside down: what is at the bottom goes to the top (a KURA bed turned over becomes the high position). Same footprint and height. */
  flip?: boolean;
  color?: string;
  /** Transient: left out of the scene while the piece is carried in first person. Never saved. */
  hidden?: boolean;
}

export type FurnitureEntry = LegacyFurniture | Placed;

/** Axis-aligned floor rectangle [x, y, width, depth] in plan units. */
export type Rect = [number, number, number, number];
