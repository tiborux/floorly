// Shared types, grouped by topic. Import from here: `import type { Plan, Room } from '../types';`
export type * from './plan'; // the plan data model: RawPlan (JSON on disk), Plan (normalised), walls, rooms, segments
export type * from './furniture'; // legacy hand-modelled furniture, catalog pieces and where they are placed
export type * from './draft'; // a plan being edited
export type * from './editor'; // the editor's furniture placement
export type * from './lighting'; // lamp and window-light configuration
export type * from './render'; // materials and texture maps
export type * from './viewer'; // viewer state, loaded plan, plan list
