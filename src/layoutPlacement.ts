import { gridBounds, gridRise, gridWall, socketHeight } from "./gridFeatures";
import { activeFloor } from "./gridHardware";
import { hasWallFoot, holderFit, stackableBottom, wallStackProfile } from "./gridStacking";
import { boxSettings, gridPitch, round, type ModelMesh, type Project, type Pt } from "./model";
import { shoulderZ } from "./wallFeatures";

export type Surface = {
  kind: "drawer" | "table" | "none";
  width: number;
  depth: number;
  height: number;
};

export type Layout = { id: string; name: string; items: Instance[]; surface: Surface };
export type LayoutWorkspace = { active: string; layouts: Layout[] };

// Single supports retain the saved layout format. A box can also span
// multiple grids or boxes, listed in cell order from the front left.
type Position = { x: number; y: number; z: number; support?: string | string[] };

export function supportIds(item: Position): string[] {
  return Array.isArray(item.support) ? item.support : item.support ? [item.support] : [];
}
export type Instance = Position & {
  id: string;
  name: string;
  project: Project;
  bounds: ModelMesh["bounds"];
  // Clockwise degrees in the layout. The project and mesh stay in model coordinates.
  rotation?: 0 | 90 | 180 | 270;
  visible: boolean;
  locked: boolean;
  transparent: boolean;
  wireframe: boolean;
};

export function rotateXY(x: number, y: number, rotation: Instance["rotation"] = 0): Pt {
  switch (rotation) {
    case 90: return [y, -x];
    case 180: return [-x, -y];
    case 270: return [-y, x];
    default: return [x, y];
  }
}

export function layoutCells(item: Instance) {
  const { cols, rows } = item.project.presets[item.project.mode];
  return item.rotation === 90 || item.rotation === 270 ? { cols: rows, rows: cols } : { cols, rows };
}

// The origin is the center of the cells, which can differ from the center
// of the physical outline on a grid with offsets or projecting handles.
export function layoutBounds(item: Instance): Instance["bounds"] {
  if (!item.rotation) return item.bounds;
  const [lo, hi] = item.bounds;
  const [x1, y1] = rotateXY(lo[0], lo[1], item.rotation);
  const [x2, y2] = rotateXY(hi[0], hi[1], item.rotation);
  return [[Math.min(x1, x2), Math.min(y1, y2), lo[2]], [Math.max(x1, x2), Math.max(y1, y2), hi[2]]];
}

export function envelope(item: Instance) {
  const [lo, hi] = layoutBounds(item);
  return {
    left: item.x + lo[0], right: item.x + hi[0],
    front: item.y + lo[1], back: item.y + hi[1],
    bottom: item.z + lo[2], top: item.z + hi[2],
  };
}

export function outside(item: Instance, surface: Surface) {
  if (surface.kind !== "drawer") return false;
  const b = envelope(item);
  return -b.left > surface.width / 2 + 0.005 || b.right > surface.width / 2 + 0.005 ||
    -b.front > surface.depth / 2 + 0.005 || b.back > surface.depth / 2 + 0.005 || b.top > surface.height + 0.005;
}

function gridSeatHeight(base: Instance) {
  const p = base.project.presets.grid;
  return round(base.z + gridRise(p) + (activeFloor(p)?.thickness ?? 0));
}

// A base grid needs matching corner holders or a stackable bottom.
function* gridSeats(base: Instance, item: Instance): Generator<Position> {
  const lower = base.project, upper = item.project;
  const p = lower.presets[lower.mode], q = upper.presets[upper.mode];
  const bottom = layoutCells(base), top = layoutCells(item);
  const cols = bottom.cols - top.cols, rows = bottom.rows - top.rows;
  if (lower.mode === "grid") {
    const wall = gridWall(p);
    if (!wall?.cornerLayerHolder || wall.sides.length !== 4) return;
    const { width, depth, cx, cy } = gridBounds(p);
    const fit = holderFit(width, depth, wall);
    const [dx, dy] = rotateXY(cx, cy, base.rotation);
    const wallTop = gridSeatHeight(base) + socketHeight + wall.height;
    const upperWall = gridWall(q);
    if (wall.holderFit === "flat" || wall.holderFit === "wall") {
      const wallFit = wall.holderFit === "wall";
      if (wallFit && (!hasWallFoot(upperWall) || gridRise(q) !== 0)) return;
      if (!wallFit && (gridRise(q) || upperWall)) return;
      // The pocket locates the outside perimeter, even with asymmetric offsets.
      const target = gridBounds(q);
      const pocket = wallFit ? wallStackProfile(width, depth, wall) : { width, depth, radius: 0 };
      const foot = upperWall ? wallStackProfile(target.width, target.depth, upperWall) : { ...target, radius: 0 };
      if (foot.radius !== pocket.radius) return;
      const [w, d] = rotateXY(pocket.width, pocket.depth, base.rotation);
      const [tw, td] = rotateXY(foot.width, foot.depth, item.rotation);
      if (round(Math.abs(w) - Math.abs(tw)) || round(Math.abs(d) - Math.abs(td))) return;
      const [tx, ty] = rotateXY(target.cx, target.cy, item.rotation);
      yield { x: base.x + dx - tx, y: base.y + dy - ty, z: round(wallTop + fit.seat), support: base.id };
      return;
    }
    if (cols || rows || hasWallFoot(upperWall)) return;
    const nested = stackableBottom(q);
    if (nested && (width !== p.cols * gridPitch || depth !== p.rows * gridPitch)) return;
    const z = wallTop + (nested ? fit.seat : fit.height);
    yield { x: base.x + dx, y: base.y + dy, z: round(z), support: base.id };
    return;
  }
  if (cols < 0 || rows < 0) return;
  if (boxSettings(p, lower.mode).topEdge !== "stackable") return;
  if (!stackableBottom(q) || hasWallFoot(gridWall(q))) return;
  for (let row = 0; row <= rows; row++)
    for (let col = 0; col <= cols; col++)
      yield {
        x: base.x + (col - cols / 2) * gridPitch,
        y: base.y + (row - rows / 2) * gridPitch,
        z: round(base.z + 7 * p.units), support: base.id,
      };
}

// A box needs a full rectangle of aligned cells at one seating height.
// Keep grid sockets and box rims separate, even at the same elevation.
export function* seats(bases: Instance[], item: Instance): Generator<Position> {
  if (item.project.stock) return;
  const cells = new Map<string, { x: number; y: number; z: number; id: string; plane: string }>();
  const key = (x: number, y: number, plane: string) => round(x) + "," + round(y) + "," + plane;
  for (const base of bases) {
    if (!base.visible || base.project.stock) continue;
    if (item.project.mode === "grid") {
      yield* gridSeats(base, item);
      continue;
    }
    const { mode, presets } = base.project;
    const p = presets[mode];
    if (mode !== "grid" && boxSettings(p, mode).topEdge !== "stackable") continue;
    const { cols, rows } = layoutCells(base);
    // Feet nest below the projecting lip. Use the height in units, not
    // the outer mesh height, just as when stacking on a single box.
    const z = mode === "grid" ? gridSeatHeight(base) : round(base.z + 7 * p.units);
    const plane = (mode === "grid" ? "grid" : "rim") + z;
    for (let row = 0; row < rows; row++)
      for (let col = 0; col < cols; col++) {
        const x = base.x + (col - (cols - 1) / 2) * gridPitch;
        const y = base.y + (row - (rows - 1) / 2) * gridPitch;
        cells.set(key(x, y, plane), { x, y, z, id: base.id, plane });
      }
  }
  const { cols, rows } = layoutCells(item);
  candidate: for (const { x, y, z, id, plane } of cells.values()) {
    const owners = new Set([id]);
    for (let row = 0; row < rows; row++)
      for (let col = 0; col < cols; col++) {
        const cell = cells.get(key(x + col * gridPitch, y + row * gridPitch, plane));
        if (!cell) continue candidate;
        owners.add(cell.id);
      }
    yield {
      x: x + (cols - 1) * gridPitch / 2, y: y + (rows - 1) * gridPitch / 2,
      z, support: owners.size === 1 ? id : [...owners],
    };
  }
}

export function overlaps(a: Instance, b: Instance) {
  const u = envelope(a), v = envelope(b);
  return u.left < v.right - 0.01 && u.right > v.left + 0.01 &&
    u.front < v.back - 0.01 && u.back > v.front + 0.01 &&
    u.bottom < v.top - 0.01 && u.top > v.bottom + 0.01;
}

export function stack(items: Instance[], root: Instance) {
  const group = new Set([root.id]);
  for (const id of group)
    for (const child of items) if (supportIds(child).includes(id)) group.add(child.id);
  return group;
}

// Earlier layouts included a separate foot below each stackable wall.
// Only correct a confirmed height change, preserving XY and support links.
export function flushWallLayout(layout: Layout, meshes: ReadonlyMap<Project, Pick<ModelMesh, "bounds">>) {
  const rebuilt = new Map<string, Instance["bounds"]>();
  for (const { id, project, bounds } of layout.items) {
    if (project.mode !== "grid" || project.stock || !hasWallFoot(gridWall(project.presets.grid))) continue;
    const next = meshes.get(project)?.bounds;
    const drop = Math.max(0, shoulderZ - gridRise(project.presets.grid));
    if (next && drop && Math.abs(bounds[1][2] - next[1][2] - drop) < 0.01) rebuilt.set(id, next);
  }
  if (!rebuilt.size) return layout;
  const drops = new Map<string, number>();
  const updated = new Map<string, Instance>();
  for (const item of [...layout.items].sort((a, b) => a.z - b.z)) {
    // A box spanning two grids moves down only once.
    const shift = Math.max(0, ...supportIds(item).map(id => drops.get(id) ?? 0));
    const bounds = rebuilt.get(item.id) ?? item.bounds;
    if (!shift && bounds === item.bounds) continue;
    drops.set(item.id, round(shift + item.bounds[1][2] - bounds[1][2]));
    updated.set(item.id, { ...item, bounds, z: round(item.z - shift) });
  }
  return { ...layout, items: layout.items.map(item => updated.get(item.id) ?? item) };
}

export function moveBlocker(items: Instance[], root: Instance, group = stack(items, root)) {
  for (const m of items) {
    if (!group.has(m.id)) continue;
    if (m.locked) return "Unlock “" + m.name + "” in Layout to move it";
    if (m.id !== root.id && supportIds(m).some(id => !group.has(id)))
      return "Move “" + m.name + "” off the seam first";
  }
}

function translate(item: Instance, root: Instance, to: Position): Instance {
  if (item === root) return { ...root, ...to };
  return { ...item, x: item.x + to.x - root.x, y: item.y + to.y - root.y, z: round(item.z + to.z - root.z) };
}

// A seated foot intentionally overlaps its ancestors' envelopes. All other
// modules (including siblings in the same grid) must remain clear.
function clear(moving: Instance[], fixed: Instance[], root: Instance, to: Position) {
  const parents = new Set(supportIds(to));
  for (const id of parents) {
    const base = fixed.find(m => m.id === id);
    if (base) for (const parent of supportIds(base)) parents.add(parent);
  }
  return moving.every(m => {
    const next = translate(m, root, to);
    return fixed.every(other => parents.has(other.id) || !overlaps(next, other));
  });
}

function ground(item: Instance, x: number, y: number): Position {
  return { x: round(x), y: round(y), z: 0 - item.bounds[0][2], support: undefined };
}

// Use the physical envelope, not the socket centers. Offsets, handles and
// walls may extend farther on one side. Snap the two axes independently.
function drawerPosition(item: Instance, surface: Surface, [x, y]: Pt): Pt {
  if (surface.kind !== "drawer" || item.project.mode !== "grid" || item.project.stock) return [x, y];
  const [lo, hi] = layoutBounds(item);
  function snap(value: number, span: number, axis: 0 | 1) {
    const low = -span / 2 - lo[axis], high = span / 2 - hi[axis];
    const edge = Math.abs(value - low) <= Math.abs(value - high) ? low : high;
    if (Math.abs(value - edge) <= gridPitch / 4) return edge;
    return low <= high ? Math.min(high, Math.max(low, value)) : value;
  }
  return [snap(x, surface.width, 0), snap(y, surface.depth, 1)];
}

function anchoredGround(old: Instance, item: Instance, surface?: Surface) {
  let { x, y } = item;
  if (surface?.kind === "drawer" && item.project.mode === "grid") {
    const before = envelope(old);
    const bounds = layoutBounds(item);
    if (Math.abs(before.left + surface.width / 2) < 0.01) x = -surface.width / 2 - bounds[0][0];
    else if (Math.abs(before.right - surface.width / 2) < 0.01) x = surface.width / 2 - bounds[1][0];
    if (Math.abs(before.front + surface.depth / 2) < 0.01) y = -surface.depth / 2 - bounds[0][1];
    else if (Math.abs(before.back - surface.depth / 2) < 0.01) y = surface.depth / 2 - bounds[1][1];
  }
  return ground(item, x, y);
}

// The view projects the drag at each candidate height. This keeps tall
// stacks pickable at oblique camera angles, without moving the grab point.
export function dragPlacement(items: Instance[], root: Instance, surface: Surface, atHeight: (z: number) => Pt) {
  const ids = stack(items, root);
  const moving = items.filter(m => ids.has(m.id)), fixed = items.filter(m => !ids.has(m.id));
  if (moveBlocker(items, root, ids)) return;
  const choices: (Position & { distance: number })[] = [];
  for (const seat of seats(fixed, root)) {
    const [x, y] = atHeight(seat.z);
    const dx = Math.abs(x - seat.x), dy = Math.abs(y - seat.y);
    if (Math.max(dx, dy) <= gridPitch * 0.55)
      choices.push({ ...seat, distance: dx * dx + dy * dy });
  }
  choices.sort((a, b) => b.z - a.z || a.distance - b.distance);
  const best = choices.find(to => clear(moving, fixed, root, to));
  const floor = ground(root, ...drawerPosition(root, surface, atHeight(-root.bounds[0][2])));
  const to = best ? { x: best.x, y: best.y, z: best.z, support: best.support } : floor;
  const valid = !!best || clear(moving, fixed, root, floor);
  return { valid, items: items.map(m => ids.has(m.id) ? translate(m, root, to) : m) };
}

const clockwise = { 0: 90, 90: 180, 180: 270, 270: 0 } as const;

export function rotatePlacement(items: Instance[], root: Instance, surface: Surface) {
  const ids = stack(items, root);
  if (moveBlocker(items, root, ids)) return;
  const fixed = items.filter(m => !ids.has(m.id));
  // Turn the whole supported stack as a rigid unit about the socket center.
  const turned = new Map<string, Instance>();
  for (const m of items) {
    if (!ids.has(m.id)) continue;
    const [dx, dy] = rotateXY(m.x - root.x, m.y - root.y, 90);
    turned.set(m.id, { ...m, rotation: clockwise[m.rotation ?? 0], x: root.x + dx, y: root.y + dy });
  }
  const pivot = turned.get(root.id)!;
  const moving = [...turned.values()];
  const fits = (to: Position) => clear(moving, fixed, pivot, to) &&
    moving.every(m => !outside(translate(m, pivot, to), surface));

  // Keep the current supports if possible. Odd/even cell counts can
  // shift the nearest valid center by half a pitch after a turn.
  let to = nearbySeats(fixed, pivot, supportIds(root)).find(fits);
  const floor = anchoredGround(root, pivot, surface);
  if (!to && fits(floor)) to = floor;
  if (!to) {
    const distance = (pos: Position) => Math.hypot(pos.x - root.x, pos.y - root.y, pos.z - root.z);
    to = [...seats(fixed, pivot)].sort((a, b) => distance(a) - distance(b)).find(fits);
  }
  // As with adding a module, leave it available to drag if the drawer is full.
  if (!to) {
    const free = placeOnSurface(fixed, pivot, surface, moving);
    to = ground(pivot, free.x, free.y);
    if (!clear(moving, fixed, pivot, to)) return;
  }
  return items.map(m => {
    const rotated = turned.get(m.id);
    return rotated ? translate(rotated, pivot, to) : m;
  });
}

export function placeNew(items: Instance[], item: Instance, surface: Surface): Instance {
  // Fill the lowest open cells first. Only build a tower once they are full.
  const positions = [...seats(items, item)].sort((a, b) => a.z - b.z);
  for (const to of positions)
    if (clear([item], items, item, to) && !outside({ ...item, ...to }, surface)) return { ...item, ...to };

  return placeOnSurface(items, item, surface);
}

function placeOnSurface(items: Instance[], item: Instance, surface?: Surface, moving = [item]) {
  const [lo, hi] = layoutBounds(item);
  const boxes = items.map(envelope);
  const xs = [0, ...boxes.flatMap(b => [b.right - lo[0], b.left - hi[0]])];
  const ys = [0, ...boxes.flatMap(b => [b.back - lo[1], b.front - hi[1]])];
  if (surface?.kind === "drawer") {
    xs.unshift(-surface.width / 2 - lo[0]);
    ys.unshift(-surface.depth / 2 - lo[1]);
  }
  let fallback: Instance | undefined;
  for (const y of new Set(ys)) for (const x of new Set(xs)) {
    const next = { ...item, ...ground(item, x, y) };
    if (!clear(moving, items, item, next)) continue;
    if (!surface || !outside(next, surface)) return next;
    fallback ??= next;
  }
  // An oversized module stays available so the drawer can be resized to fit.
  return fallback ?? item;
}

// Keep existing hidden supports when editing, but never snap onto a new
// hidden module or jump to an unrelated stack.
function nearbySeats(items: Instance[], item: Instance, parents: string[]) {
  if (!parents.length) return [];
  const bases = items.filter(m => parents.includes(m.id) || m.visible)
    .map(m => m.visible ? m : { ...m, visible: true });
  const distance = (pos: Position) => Math.hypot(pos.x - item.x, pos.y - item.y);
  return [...seats(bases, item)]
    .filter(pos => supportIds(pos).some(id => parents.includes(id)))
    .sort((a, b) => distance(a) - distance(b));
}

export function removeInstance(items: Instance[], item: Instance, surface?: Surface) {
  return reseat(items, item, surface).items;
}

export function editPlacement(layout: Layout, root: Instance, project: Project, bounds: Instance["bounds"]) {
  return reseat(layout.items, root, layout.surface, { ...root, project, bounds });
}

// Process each descendant once, from the bottom up. A wide upper box
// may be reachable through several lower boxes at different stack depths.
function reseat(items: Instance[], root: Instance, surface?: Surface, replacement?: Instance) {
  const group = stack(items, root);
  const placed = items.filter(m => !group.has(m.id));
  const moved: string[] = [];
  const updated = new Map<string, Instance>();
  const layers = [...group].map(id => items.find(m => m.id === id)!).sort((a, b) => a.z - b.z);
  for (const old of layers) {
    const item = old === root ? replacement : old;
    if (!item) continue;
    const parents = supportIds(item).flatMap(id =>
      !replacement && id === root.id ? supportIds(root) : [id]);
    let next: Instance | undefined;
    if (parents.length) {
      const options = nearbySeats(placed, item, parents);
      const seat = options.find(to => clear([item], placed, item, to));
      if (seat) next = { ...item, ...seat };
    } else {
      const to = anchoredGround(old, item, surface);
      if (clear([item], placed, item, to)) next = { ...item, ...to };
    }
    if (!next) {
      // The old footprint no longer fits. Do not silently attach the
      // module to an unrelated stack. Find clear space on the surface.
      next = placeOnSurface(placed, item, surface);
      moved.push(item.name);
    }
    updated.set(item.id, next);
    placed.push(next);
  }
  const remaining = replacement ? items : items.filter(m => m !== root);
  return { items: remaining.map(m => updated.get(m.id) ?? m), moved };
}
