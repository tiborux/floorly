// Shared type definitions (JSDoc). Import with: /** @typedef {import('./types.js').Plan} Plan */

/** @typedef {[number, number]} Point  x, y in plan units */

/**
 * @typedef {object} Opening
 * @property {'door'|'window'} type
 * @property {number} at         distance from the wall start
 * @property {number} width
 * @property {number} [thickness]
 * @property {Point} [radiator]  windows: offset of a radiator strip under the window
 * @property {boolean} [blind]   windows: roller-blind housing above
 * @property {boolean} [leaf]    doors: draw a closed door leaf (it then blocks the passage, e.g. the front door)
 */

/**
 * @typedef {object} Wall
 * @property {Point} from
 * @property {Point} to
 * @property {number} thickness
 * @property {boolean} [loadBearing]
 * @property {Opening[]} [openings]
 */

/**
 * @typedef {object} Room
 * @property {number} id
 * @property {string} name
 * @property {string} [description]
 * @property {number} [area]  m² printed in the listing (otherwise computed from the polygon)
 * @property {Point[]} [polygon]
 * @property {{x: number, y: number, yaw: number}} spawn
 */

/**
 * @typedef {object} RoomZone  ordered rule, first match wins; null = unbounded, ranges are [min, max)
 * @property {number} room
 * @property {[number|null, number|null]} x
 * @property {[number|null, number|null]} y
 */

/**
 * @typedef {object} FurnitureItem
 * @property {'box'|'cabinet'|'wardrobe'|'shelf'|'desk'|'chair'|'sofa'|'plant'|'pendant'|'rug'|'table'|'bed'|'diningTable'|'daybed'|'bookcase'} type
 * @property {number} x
 * @property {number} y
 * @property {number} [w]
 * @property {number} [d]
 * @property {number} [h]
 * @property {number} [z]
 * @property {number} [r]
 * @property {string} [color]
 * @property {boolean} [side]
 * @property {boolean} [solid]
 * @property {'walnut'|'oak'} [style]
 */

/**
 * @typedef {object} PlanAction
 * @property {string} id
 * @property {number} room
 * @property {{on: string, off: string}} labels
 */

/**
 * A plan after `normalizePlan()`: defaults applied, walls resolved into segments.
 * @typedef {object} Plan
 * @property {number} schemaVersion
 * @property {string} id
 * @property {string} [title]
 * @property {string} [subtitle]
 * @property {string} [infoTitle]
 * @property {string[]} info
 * @property {{usable?: number, built?: number}} [areas]  m² from the listing; computed from the geometry when absent
 * @property {'high'|'low'} [detail]  default level of detail for this plan
 * @property {number} unitCm
 * @property {number} height
 * @property {Point[]} outline
 * @property {number[][]} [ceilings]
 * @property {{uvScale?: Point}} [floor]
 * @property {Wall[]} walls
 * @property {Segment[]} segments
 * @property {Room[]} rooms
 * @property {RoomZone[]} [roomZones]
 * @property {number} defaultRoom
 * @property {number} startRoom
 * @property {{center: Point, distance: number, min: number, max: number}} overview
 * @property {{minX: number, maxX: number, minY: number, maxY: number}} bounds
 * @property {FurnitureItem[]} furniture
 * @property {PlanAction[]} actions
 * @property {any} [lighting]
 */

/**
 * One resolved piece of wall, door or window.
 * @typedef {object} Segment
 * @property {'wall'|'door'|'window'} type
 * @property {number} x
 * @property {number} y
 * @property {number} X
 * @property {number} Y
 * @property {number} t
 * @property {boolean} [bearing] load-bearing wall
 * @property {Point} [radiator]
 * @property {boolean} [blind]
 * @property {boolean} [leaf]
 */

/**
 * What a plan's furniture.js returns from `build()`.
 * @typedef {object} PlanModule
 * @property {Record<string, {active: () => boolean, toggle: () => void}>} actions
 * @property {(x: number, y: number) => boolean} [blocked]  extra collision test
 * @property {(ctx: CanvasRenderingContext2D) => void} [drawMap]
 */

export {};
