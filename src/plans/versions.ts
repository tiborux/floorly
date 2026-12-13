// Saved versions of a plan's furnishing: named snapshots of `furniture` that can be brought back later, so several ways of
// arranging the same flat can be tried and compared. Kept per plan in the storage layer; walls are not part of a version.
import type { FurnitureEntry } from '../types';
import { PREFIX, store } from './storage';

export interface PlanVersion {
  id: string;
  name: string;
  /** ISO timestamp. */
  savedAt: string;
  furniture: FurnitureEntry[];
}

const key = (planId: string) => `${PREFIX}versiones:${planId}`;

/** Newest first. */
export function listVersions(planId: string): PlanVersion[] {
  const all = store.getJSON<PlanVersion[]>(key(planId), []);
  return Array.isArray(all) ? [...all].sort((a, b) => b.savedAt.localeCompare(a.savedAt)) : [];
}

/** Saves a copy of `furniture`; a blank name becomes "Versión N". Returns the stored version. */
export function saveVersion(planId: string, name: string, furniture: FurnitureEntry[]): PlanVersion {
  const all = listVersions(planId);
  const version: PlanVersion = {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim() || `Versión ${all.length + 1}`,
    savedAt: new Date().toISOString(),
    furniture: structuredClone(furniture),
  };
  store.set(key(planId), JSON.stringify([version, ...all]));
  return version;
}

export function deleteVersion(planId: string, id: string) {
  const rest = listVersions(planId).filter((v) => v.id !== id);
  if (rest.length) store.set(key(planId), JSON.stringify(rest));
  else store.remove(key(planId));
}
