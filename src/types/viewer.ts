// Types of the viewer (src/app/viewer/viewer.ts) and of the pieces that read its state.
import type { PlanBuilder, RawPlan } from './plan';
import type { Viewer } from '../app/viewer/viewer';

/** Player / UI state, shared by the viewer, the HUD, the input handlers and the minimap. */
export interface ViewerState {
  x: number;
  y: number;
  yaw: number;
  pitch: number;
  aerial: boolean;
  night: boolean;
  lampsOn: boolean;
  currentRoom: number;
  /** Aerial view: angle around the plan. */
  orbit: number;
  /** Aerial view: distance from the plan. */
  dist: number;
}

/** What `loadPlan()` returns: `raw` includes the user's saved edits, `original` does not. */
export interface LoadedPlan {
  id: string;
  raw: RawPlan;
  original: RawPlan;
  module: PlanBuilder | null;
}

/** An entry of the plan selector. */
export interface PlanListEntry {
  id: string;
  title: string;
}

/** `window.__viewer` is a debugging handle to the running viewer. */
declare global {
  interface Window {
    __viewer?: Viewer;
  }
}
