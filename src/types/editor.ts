// Types shared by the editor (src/app/editor/editor.ts) and the first-person furniture grabber (src/app/editor/grab.ts).
import type { CatalogItem, Placed } from './furniture';

/** A catalog piece of the plan together with its catalog definition. */
export interface PlacedPiece {
  it: Placed;
  def: CatalogItem;
}

/** Why a piece cannot be put down where it is. */
export type PlacementIssue = 'outside' | 'wall' | 'overlap';
