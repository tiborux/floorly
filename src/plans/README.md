# Plan format (v1)

Each folder in `src/plans/` is one dwelling and shows up in the viewer's selector (`?plan=<folder>`):

```
src/plans/<id>/plan.json      required – the data (validated by plan.schema.json)
src/plans/<id>/furniture.js   optional – hand-modelled furniture + interactive actions
```

Validate with `npm run validate` (schema + semantic checks: openings inside walls, rooms referenced
by spawns/actions exist, spawns inside the outline…). `plan.schema.json` also gives editor autocompletion
through the `$schema` property.

## Units

* **x, y** (horizontal) are in *plan units*: `unitCm` centimetres each. New plans should use `"unitCm": 1`
  (plain centimetres). The original flat uses 1.9 because it was traced from a 1:50 PDF.
* **z, heights, ceiling height** are always **metres**.
* Origin is the top-left of the drawing, x → right, y → down (as in the PDF). `yaw = 0` looks towards +y.

## Geometry

| field | meaning |
| --- | --- |
| `outline` | closed floor polygon. Floor, minimap and "can I walk here?" come from it |
| `walls[]` | `{from, to, thickness, openings[]}` – one straight wall, any direction |
| `walls[].openings[]` | `{type: "door"\|"window", at, width}` – `at` = distance from `from` along the wall. Windows may add `radiator: [dx, dy]` and `blind: true` |
| `ceilings[]` | optional explicit slabs `[x, y, w, d]`; default is one slab following `outline` |

Walls are split at their openings by the engine; every wall and window collides, doors are free passages.

## Rooms

`rooms[]` = `{id, name, description, polygon?, spawn: {x, y, yaw}}`. The room under the camera drives the
label, the "Acciones" buttons and the minimap text. It is resolved from `roomZones` (ordered rectangles,
first match wins, `null` = unbounded) and otherwise from each room's `polygon`; `defaultRoom` is the fallback.

## Furniture

`furniture[]` items are axis-aligned footprints (`x, y` = top-left corner, `w`, `d` in plan units, `h`, `z` in metres):

`box`, `table`, `bed`, `daybed` (`style`: `walnut`/`oak`, with a hidden pull-out trundle), `diningTable` (round, `x`/`y` = centre, `r` = radius), `bookcase`, `rug`, `sofa`, `desk`, `chair`, `cabinet`, `wardrobe`, `shelf`, `plant`, `pendant`.
Solid pieces register collision automatically. See `puerto-tarna-11-real/plan.json` for a complete example.

### Catalog pieces

`{ "type": "catalog", "item": "kallax-77x147", "x": 300, "y": 220, "rot": 90 }` places a piece from `src/furniture/catalog.json` (real sizes in cm). Here `x, y` is the **centre** of the footprint, `rot` is 0/90/180/270 clockwise, and the front faces +y at rot 0. They are added and moved from the editor (furniture button), which snaps them to wall faces and rejects spots outside the plan, across a wall or on top of another piece. Sizes in the catalog are approximate until checked against each product page.

## Level of detail

`"detail": "low"` in plan.json makes the plan open in "maqueta" mode by default (about a third of the triangles: fewer
curve segments, no individual keys or book rows). The viewer's *Detalle* selector overrides it and remembers the choice.

## Lighting

Optional. Without `lighting`, every window gets a daylight spot and every room with a `polygon` gets a lamp.
See `puerto-tarna-11/plan.json` for the explicit form (`hemi`, `sun`, `bounce`, `windows[]`, `lamps[]`).

## Custom code (`furniture.js`)

```js
export function build({ changed }) {
  // add meshes with the engine primitives, then:
  return {
    actions: { myToggle: { active: () => on, toggle: () => { on = !on; changed(); } } },
    blocked: (x, y) => false,   // extra collision (optional)
    drawMap: (ctx2d) => {},     // extra minimap drawing (optional)
  };
}
```

`plan.actions[]` (`{id, room, labels: {on, off}}`) declares the floating buttons; `furniture.js` supplies the
behaviour with the same ids. Call `changed()` after anything that moves collision boxes.
