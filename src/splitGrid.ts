import { gridBounds, gridFeatureList, gridRise, handleFit, noOffset } from "./gridFeatures";
import { hardwareCells } from "./gridHardware";
import { overlaps, rotateXY, seats, supportIds, type Instance } from "./layoutPlacement";
import { gridPitch, round, stepsFor, uid, type GridFeature, type ModelMesh, type Params, type Project, type Pt } from "./model";

export type Cuts = { columns: number[]; rows: number[] };
export type Region = { col: number; row: number; cols: number; rows: number };

function spans(count: number, cuts: number[]) {
  const edges = [0, ...cuts.slice().sort((a, b) => a - b), count];
  return edges.slice(1).map((end, i) => {
    if (!Number.isInteger(end) || end <= edges[i]) throw Error("Choose distinct cuts between cells.");
    return { start: edges[i], length: end - edges[i] };
  });
}

export function regions(p: Params, cuts: Cuts): Region[] {
  const columns = spans(p.cols, cuts.columns);
  return spans(p.rows, cuts.rows).flatMap(y => columns.map(x =>
    ({ col: x.start, row: y.start, cols: x.length, rows: y.length })));
}

function pieceProject(source: Project, r: Region, dx: number, dy: number) {
  const p = source.presets.grid;
  const edge = {
    left: !r.col, front: !r.row, right: r.col + r.cols === p.cols, back: r.row + r.rows === p.rows,
  };
  function local(cells: Pt[]) {
    return cells.filter(([x, y]) => x >= r.col && x < r.col + r.cols && y >= r.row && y < r.row + r.rows)
      .map(([x, y]): Pt => [x - r.col, y - r.row]);
  }

  // Keep the outside margin and walls on the perimeter only. Each new
  // seam joins two standard 42 mm cell edges.
  const grid: Params = { ...p, ...noOffset, cols: r.cols, rows: r.rows, gridFeatures: [] };
  const features = gridFeatureList(p);
  const mapped: GridFeature[] = [];
  for (const f of features) {
    switch (f.kind) {
      case "offset": {
        const offsets = { ...f.offsets };
        for (const side of Object.keys(edge) as (keyof typeof edge)[]) if (!edge[side]) offsets[side] = 0;
        if (Object.values(offsets).some(Boolean) || f.suppressed)
          mapped.push({ ...f, offsets, linkedOffsets: false });
        break;
      }
      case "wall": {
        const sides = f.sides.filter(s => edge[s]);
        if (sides.length) mapped.push({ ...f, sides });
        break;
      }
      case "floor":
        mapped.push({ ...f, openCells: f.openCells && local(f.openCells) });
        break;
      case "feet":
      case "magnets":
      case "mounts":
        // Corner feet use a different local offset on each corner. Keep
        // each separate print supported at its own corners.
        if (f.placement === "corners" && f.kind !== "feet")
          mapped.push({ ...f, placement: "custom", cells: local(hardwareCells(p, "corners")) });
        else mapped.push({ ...f, cells: f.cells && local(f.cells) });
        break;
      case "handle":
        break;
      default:
        mapped.push(f);
    }
  }
  grid.gridFeatures = mapped;

  // Handle offsets are measured along a side, from the center of the
  // outer outline (which can differ from the center of the sockets).
  for (const f of features) {
    if (f.kind !== "handle" || !edge[f.side]) continue;
    const before = gridBounds(p), after = gridBounds(grid);
    const horizontal = f.side === "front" || f.side === "back";
    const sign = f.side === "front" || f.side === "right" ? 1 : -1;
    const shift = horizontal ? dx + after.cx - before.cx : dy + after.cy - before.cy;
    const original = handleFit(p, f);
    const offset = round(original.offset - sign * shift);
    if (Math.abs(offset) > (horizontal ? after.width : after.depth) / 2) continue;
    const handle = { ...f, offset };
    const fit = handleFit(grid, handle);
    if (!f.suppressed && (fit.offset !== offset || fit.width !== original.width || fit.issue))
      throw Error("A cut crosses a handle. Choose another boundary or move the handle first.");
    mapped.push(handle);
  }
  mapped.sort((a, b) => features.findIndex(f => f.id === a.id) - features.findIndex(f => f.id === b.id));
  if (gridRise(grid) !== gridRise(p))
    throw Error("Each piece needs feet of the same height. Adjust the foot placement first.");
  // Layout stores the evaluated model. Do not let an old formula force
  // an edited piece back to the full grid dimensions.
  const project = { ...source, presets: { ...source.presets, grid } };
  if (source.parameters?.grid?.length) {
    project.parameters = { ...source.parameters };
    delete project.parameters.grid;
  }
  return project;
}

export function splitPlan(items: Instance[], base: Instance, regions: Region[]) {
  const p = base.project.presets.grid;
  if (base.project.mode !== "grid" || base.project.stock) throw Error("Choose a base grid.");
  if (base.locked) throw Error("Unlock the base grid before splitting it.");
  if (stepsFor(base.project).length)
    throw Error("This grid has sketches or solid operations. Split a grid before adding those features.");
  if (items.some(m => m.id === base.support && m.project.mode === "grid"))
    throw Error("Move the grid off its corner holders before splitting it.");
  if (regions.length < 2) throw Error("Choose at least one cut.");
  const parts = regions.map(r => {
    const dx = (r.col + (r.cols - p.cols) / 2) * gridPitch;
    const dy = (r.row + (r.rows - p.rows) / 2) * gridPitch;
    const [x, y] = rotateXY(dx, dy, base.rotation);
    return { ...base, x: base.x + x, y: base.y + y, project: pieceProject(base.project, r, dx, dy) };
  });
  if (items.some(m => m.project.mode === "grid" && m.support === base.id))
    throw Error("Move the upper grid off its corner holders before splitting this one.");
  return { parts };
}

// Build all meshes before replacing the original in a single history entry.
export async function buildSplit(items: Instance[], base: Instance, plan: ReturnType<typeof splitPlan>,
  load: (project: Project) => Promise<ModelMesh>) {
  const meshes = new Map<Project, ModelMesh>();
  const names = new Set(items.map(m => m.name));
  const parts: Instance[] = [];
  let number = 1;
  for (const part of plan.parts) {
    let name: string;
    do { name = base.name + " · " + number++; } while (names.has(name));
    const mesh = await load(part.project);
    const next = { ...part, id: uid(), name, bounds: mesh.bounds };
    if (parts.some(other => overlaps(other, next))) throw Error("These pieces overlap. Adjust the cuts or outer features.");
    parts.push(next);
    meshes.set(part.project, mesh);
  }
  const next = items.flatMap(item => {
    if (item === base) return parts;
    const parents = supportIds(item);
    if (!parents.includes(base.id)) return [item];
    // A cut may run under a box, including one already spanning another
    // seam. Recompute the full set of supports without moving the box.
    const bases = [...parts, ...items.filter(m => m !== base && parents.includes(m.id))]
      .map(m => ({ ...m, visible: true }));
    const seat = [...seats(bases, item)].find(pos =>
      Math.abs(pos.x - item.x) < 0.01 && Math.abs(pos.y - item.y) < 0.01 && Math.abs(pos.z - item.z) < 0.01);
    if (!seat) throw Error("The new grids cannot support “" + item.name + "” at its current position.");
    return [{ ...item, support: seat.support }];
  });
  return { items: next, meshes, selected: parts[0].id };
}
