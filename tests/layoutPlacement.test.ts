import { expect, test } from "bun:test";
import { recordChanges, restoreRevision, startHistory } from "../src/history";
import { previewPlacement, recordMove } from "../src/layoutEditHistory";
import { initialProject, type Mode } from "../src/model";
import { dragPlacement, editPlacement, envelope, flushWallLayout, layoutBounds, layoutCells, outside, overlaps, placeNew, removeInstance, rotatePlacement, type Instance, type Surface } from "../src/layoutPlacement";

const table: Surface = { kind: "table", width: 300, depth: 220, height: 75 };
const drawer: Surface = { ...table, kind: "drawer" };

function module(id: string, mode: Mode, cols = 1, rows = 1): Instance {
  const project = { ...initialProject(), mode };
  Object.assign(project.presets[mode], { cols, rows });
  const w = 21 * cols - (mode === "grid" ? 0 : 0.25), d = 21 * rows - (mode === "grid" ? 0 : 0.25);
  return { id, name: id, project, x: 0, y: 0, z: 0,
    bounds: [[-w, -d, 0], [w, d, mode === "grid" ? 4.65 : mode === "box" ? 24.8 : 21]],
    locked: false, visible: true, wireframe: false, transparent: false };
}

test("all four drawer edges snap to the physical outside of an asymmetric grid", () => {
  const grid = module("grid", "grid", 3, 2);
  grid.bounds = [[-70, -44, 0], [65, 50, 20]];
  const move = (x: number, y: number) => dragPlacement([grid], grid, drawer, () => [x, y])!.items[0];
  expect(move(-76, -61)).toMatchObject({ x: -80, y: -66 });
  expect(move(79, 58)).toMatchObject({ x: 85, y: 60 });
  expect(move(-75, 12)).toMatchObject({ x: -80, y: 12 });
  expect(move(0, 0)).toMatchObject({ x: 0, y: 0 });
  expect(move(180, 95)).toMatchObject({ x: 85, y: 60 });
  expect(outside(move(180, 95), drawer)).toBe(false);
  expect(dragPlacement([grid], grid, table, () => [79, 58])!.items[0]).toMatchObject({ x: 79, y: 58 });
});

test("grid seats use 42 mm pitch and the floor height, even with a wall", () => {
  const grid = module("grid", "grid", 3, 2);
  grid.project.presets.grid.gridFeatures = [{ kind: "floor", id: "floor", thickness: 3, chamfer: 0, includeOffsets: false }];
  grid.bounds[1][2] = 45;
  grid.x = 8;
  const box = module("box", "box", 2, 1);
  const a = placeNew([grid], box, table);
  expect(a).toMatchObject({ x: -13, y: -21, z: 3, support: "grid" });
  const b = placeNew([grid, a], module("other", "custom"), table);
  expect(b).toMatchObject({ x: 50, y: -21, z: 3, support: "grid" });
  const move = dragPlacement([grid, a, b], b, table, () => [49, 18])!;
  expect(move.valid).toBe(true);
  expect(move.items[2]).toMatchObject({ x: 50, y: 21, z: 3, support: "grid" });
});

test("dragging to a stackable box seats feet below its lip, and dragging away detaches", () => {
  const box = module("bin", "box"), other = module("other", "custom");
  const next = dragPlacement([box, other], other, table, () => [4, 6])!;
  expect(next.valid).toBe(true);
  expect(next.items[1]).toMatchObject({ x: 0, y: 0, z: 21, support: "bin" });
  const detached = dragPlacement(next.items, next.items[1], table, () => [90, 90])!;
  expect(detached.items[1]).toMatchObject({ x: 90, y: 90, z: 0, support: undefined });
  box.project.presets.box.topEdge = "flat";
  expect(dragPlacement([box, other], other, table, () => [0, 0])!.valid).toBe(false);
  expect(placeNew([box], other, table).support).toBeUndefined();
});

test("a taller stack moves with the drawer grid, and a lock blocks indirect movement", () => {
  const grid = module("grid", "grid");
  const box = placeNew([grid], module("bin", "box"), table);
  const top = placeNew([grid, box], module("top", "box"), table);
  const all = [grid, box, top];
  const next = dragPlacement(all, grid, drawer, () => [125, -85])!;
  expect(next.items.map(m => [m.x, m.y, m.z])).toEqual([[129, -89, 0], [129, -89, 0], [129, -89, 21]]);
  expect(removeInstance(all, box)[1]).toMatchObject({ support: "grid", z: 0 });
  top.locked = true;
  expect(dragPlacement(all, grid, drawer, () => [60, 10])).toBeUndefined();
  expect(dragPlacement(all, top, drawer, () => [60, 10])).toBeUndefined();
});

test("oversized items stay available and drawer height includes the rim", () => {
  expect(outside(module("large", "grid", 8, 2), drawer)).toBe(true);
  expect(outside(module("bin", "box"), { ...drawer, height: 23 })).toBe(true);
  expect(outside(module("bin", "box"), { ...drawer, height: 25 })).toBe(false);
});

test("an ordinary grid cannot sit in a box socket, a matching stackable bottom can", () => {
  const box = module("box", "box", 2, 2);
  const grid = module("grid", "grid", 2, 2);
  expect(placeNew([box], grid, table).support).toBeUndefined();
  grid.project.presets.grid.gridFeatures = [{ kind: "stackable-bottom", id: "rails", style: "full-edges" }];
  expect(placeNew([box], grid, table)).toMatchObject({ support: "box", z: 21 });
});

test("corner holders distinguish a flat upper grid from tapered rails", () => {
  const lower = module("lower", "grid", 2, 2), upper = module("upper", "grid", 2, 2);
  lower.project.presets.grid.gridFeatures = [{
    id: "wall", kind: "wall", height: 24, thickness: 2, radius: 5, cornerLayerHolder: true,
    sides: ["front", "right", "back", "left"],
  }];
  expect(placeNew([lower], upper, table)).toMatchObject({ support: "lower", z: 38.45 });
  upper.project.presets.grid.gridFeatures = [{ kind: "stackable-bottom", id: "rails", style: "box-fitting" }];
  expect(placeNew([lower], upper, table)).toMatchObject({ support: "lower", z: 34.65 });
});

test("stackable walls nest on matching outer corners and can form three layers", () => {
  const lower = module("lower", "grid", 2, 1), middle = module("middle", "grid", 1, 2);
  middle.rotation = 90;
  const wall = {
    id: "wall", kind: "wall" as const, height: 24, thickness: 2.4, radius: 5,
    cornerLayerHolder: true, holderFit: "wall" as const,
    sides: ["front", "right", "back", "left"] as const,
  };
  const lowerWall = { ...wall, sides: [...wall.sides] };
  lower.project.presets.grid.gridFeatures = [lowerWall];
  const q = middle.project.presets.grid;
  const upperWall = { ...lowerWall, stackable: true };
  const place = () => placeNew([lower], middle, table);
  expect(place().support).toBeUndefined();
  q.gridFeatures = [{ ...upperWall, thickness: 2 }];
  expect(place().support).toBeUndefined();
  q.gridFeatures = [{ ...upperWall, radius: 4 }];
  expect(place().support).toBeUndefined();
  q.gridFeatures = [upperWall];
  const seated = place();
  expect(seated).toMatchObject({ x: 0, y: 0, z: 34.65, support: "lower" });
  seated.bounds[1][2] = 38.45;
  expect(placeNew([seated], module("bin", "box"), table)).toMatchObject({ support: "middle", z: 34.65 });
  const top = module("top", "grid", 2, 1);
  top.project.presets.grid.gridFeatures = [{ ...upperWall, cornerLayerHolder: false }];
  expect(placeNew([lower, seated], top, table)).toMatchObject({ z: 69.3, support: "middle" });
  lower.project.presets.grid.gridFeatures = [{ ...lowerWall, holderFit: "stackable" }];
  expect(place().support).toBeUndefined();
});

test("saved stacks lose the old wall foot once per grid without moving the footprint", () => {
  const lower = module("lower", "grid"), upper = module("upper", "grid");
  for (const grid of [lower, upper]) {
    grid.project.presets.grid.gridFeatures = [{
      id: "wall", kind: "wall", height: 24, thickness: 2, radius: 5, stackable: true,
      cornerLayerHolder: true, holderFit: "wall", sides: ["front", "right", "back", "left"],
    }];
    grid.bounds[1][2] = 43.2;
  }
  upper.support = lower.id;
  upper.z = 39.4;
  const box = { ...module("bin", "box"), z: 44.15, support: upper.id };
  const saved = { id: "a", name: "A", surface: table, items: [box, lower, upper] };
  const bounds: Instance["bounds"] = [[-23, -23, 0], [23, 23, 38.45]];
  const meshes = new Map([[upper.project, { bounds }], [lower.project, { bounds }]]);
  const layout = flushWallLayout(saved, meshes);
  expect(layout.items.map(item => item.z)).toEqual([34.65, 0, 34.65]);
  expect(layout.items[2]).toMatchObject({ bounds, support: "lower", x: 0, y: 0 });
  expect(flushWallLayout(layout, meshes)).toBe(layout);
  expect(saved.items.map(item => item.z)).toEqual([44.15, 0, 39.4]);
});

test("flat grid holders align rotated outer edges and reject incompatible bottoms", () => {
  const lower = module("lower", "grid", 2, 1), upper = module("upper", "grid", 1, 2);
  lower.rotation = 90;
  const p = lower.project.presets.grid, q = upper.project.presets.grid;
  p.gridFeatures = [{
    id: "wall", kind: "wall", height: 24, thickness: 2, radius: 5, cornerLayerHolder: true,
    holderFit: "flat", sides: ["front", "right", "back", "left"],
  }];
  const place = () => placeNew([lower], upper, table);
  expect(place()).toMatchObject({ support: "lower", x: 0, y: 0, z: 34.65 });
  p.offsets = { left: 6, right: 0, front: 0, back: 4 };
  expect(place().support).toBeUndefined();
  q.offsets = { left: 4, right: 0, front: 6, back: 0 };
  expect(place()).toMatchObject({ support: "lower", x: 4, y: 6, z: 34.65 });
  q.gridFeatures = [{ kind: "stackable-bottom", id: "rails", style: "corners-only" }];
  expect(place().support).toBeUndefined();
  q.gridFeatures = p.gridFeatures;
  expect(place().support).toBeUndefined();
});

test("occupied cells block a drop onto a flat insert and require a full footprint", () => {
  const grid = module("grid", "grid", 2, 1);
  const insert = placeNew([grid], module("insert", "custom"), table);
  const large = module("large", "box", 2, 1);
  const result = dragPlacement([grid, insert, large], large, table, () => [0, 0])!;
  expect(result.valid).toBe(false);
  expect(placeNew([grid, insert], large, table).support).toBeUndefined();
  const bin = module("bin", "box");
  expect(placeNew([grid, insert], bin, table)).toMatchObject({ support: "grid", x: 21, y: 0 });
});

test("editing a lower box lifts its stack without changing another instance of the same model", () => {
  const base = module("base", "grid");
  const bin = placeNew([base], module("bin", "box"), table);
  const top = placeNew([base, bin], { ...bin, id: "copy", transparent: true }, table);
  const layout = { id: "l", name: "Layout", surface: table, items: [base, bin, top] };
  const taller = structuredClone(bin);
  taller.project.presets.box.units = 5;
  taller.bounds[1][2] = 38.8;
  const changed = editPlacement(layout, bin, taller.project, taller.bounds);
  expect(changed.moved).toEqual([]);
  expect(changed.items[0]).toBe(base);
  expect(changed.items[1].project.presets.box.units).toBe(5);
  expect(changed.items[2]).toMatchObject({ support: "bin", z: 35, transparent: true });
  expect(changed.items[2].project.presets.box.units).toBe(3);
  expect(bin.project.presets.box.units).toBe(3);
  expect(top.z).toBe(21);
});

test("rebuilding a drawer grid keeps the same edges and occupied cells", () => {
  const base = placeNew([], module("base", "grid", 2, 1), drawer);
  const bin = placeNew([base], module("bin", "box"), drawer);
  const layout = { id: "l", name: "Layout", surface: drawer, items: [base, bin] };
  const wider = module("wider", "grid", 4, 3);
  const result = editPlacement(layout, base, wider.project, wider.bounds);
  expect(envelope(result.items[0])).toMatchObject({ left: -150, front: -110 });
  expect(result.items[1]).toEqual(bin);
  expect(result.moved).toEqual([]);
});

test("in-place moves undo and redo with the stack, then resize from the new drawer corner", () => {
  const base = placeNew([], module("base", "grid", 3, 2), drawer);
  const bin = placeNew([base], module("bin", "box"), drawer);
  const layout = { id: "l", name: "Layout", surface: drawer, items: [base, bin] };
  const drag = dragPlacement(layout.items, base, drawer, () => [85, 65])!;
  const moved = recordMove(startHistory("Open", base.project), drag.items);
  const undone = restoreRevision(moved, 0);
  const redone = restoreRevision(undone, 1);
  expect(moved.entries[1].value).toBe(base.project);
  expect(base.project).not.toHaveProperty("placements");
  expect(previewPlacement(undone, layout, base, base.project, base.bounds).items).toBe(layout.items);
  expect(previewPlacement(redone, layout, base, base.project, base.bounds).items).toBe(drag.items);
  expect(envelope(drag.items[0])).toMatchObject({ right: 150, back: 110 });
  expect(drag.items[1]).toMatchObject({ support: "base", x: 45, y: 47 });

  const wide = module("wide", "grid", 5, 2);
  const resized = recordChanges(redone, [{ label: "Resize", value: wide.project }]);
  const result = previewPlacement(resized, layout, base, wide.project, wide.bounds);
  expect(envelope(result.items[0])).toMatchObject({ right: 150, back: 110 });
  expect(result.items[1].support).toBe("base");
  expect(envelope(base)).toMatchObject({ left: -150, front: -110 });
});

test("moving after undo replaces the abandoned placement while keeping earlier edits", () => {
  const base = module("grid", "grid", 3);
  const bin = placeNew([base], module("bin", "box"), table);
  const layout = { id: "l", name: "Layout", surface: table, items: [base, bin] };
  const tall = structuredClone(bin);
  tall.project.presets.box.units = 5;
  tall.bounds[1][2] = 38.8;
  const edited = recordChanges(startHistory("Open", bin.project), [{ label: "Height", value: tall.project }]);
  const preview = (h: typeof edited) => previewPlacement(h, layout, bin, tall.project, tall.bounds).items;
  const initial = preview(edited);
  const moveTo = (x: number) => dragPlacement(initial, initial[1], table, () => [x, 0])!.items;
  const moved = recordMove(edited, moveTo(42));
  const undone = restoreRevision(moved, edited.index);
  const revised = recordMove(undone, moveTo(0));
  expect(preview(moved)[1].x).toBe(42);
  expect(preview(undone)[1].x).toBe(-42);
  expect(preview(revised)[1]).toMatchObject({ x: 0, support: "grid" });
  expect(revised.entries).toHaveLength(3);
  expect(revised.entries[revised.index].value).toBe(tall.project);
});

test("a larger box cannot overwrite another seat and a flat rim releases its stack", () => {
  const base = module("base", "grid", 2, 1);
  const bin = placeNew([base], module("bin", "box"), table);
  const neighbor = placeNew([base, bin], module("neighbor", "box"), table);
  const top = placeNew([base, bin, neighbor], module("top", "box"), table);
  const layout = { id: "l", name: "Layout", surface: table, items: [base, bin, neighbor, top] };
  const wider = module("wide", "box", 2, 1);
  const moved = editPlacement(layout, bin, wider.project, wider.bounds);
  expect(moved.moved).toEqual(["bin"]);
  expect(moved.items[1].support).toBeUndefined();
  expect(moved.items[2]).toBe(neighbor);
  expect(moved.items[3].support).toBe("bin");
  const flat = structuredClone(bin);
  flat.project.presets.box.topEdge = "flat";
  flat.bounds[1][2] = 21;
  const released = editPlacement(layout, bin, flat.project, flat.bounds);
  expect(released.moved).toEqual(["top"]);
  expect(released.items[3]).toMatchObject({ z: 0, support: undefined });
});

test("a 3 × 2 box can drag over both seams and a four-way junction of locked 4 × 3 grids", () => {
  const bases = [[-84, -63], [84, -63], [-84, 63], [84, 63]].map(([x, y], i) =>
    ({ ...module("g" + i, "grid", 4, 3), x, y, locked: true }));
  const bin = module("bin", "box", 3, 2);
  const move = (x: number, y: number) => dragPlacement([...bases, bin], bin, table, () => [x, y])!;
  expect(move(-20, -40).items[4]).toMatchObject({ x: -21, y: -42, support: ["g0", "g1"] });
  expect(move(104, 0).items[4]).toMatchObject({ x: 105, y: 0, support: ["g1", "g3"] });
  const result = move(25, -4);
  expect(result.valid).toBe(true);
  expect(result.items[4]).toMatchObject({ x: 21, y: 0, z: 0, support: ["g0", "g1", "g2", "g3"] });
  const original = JSON.parse(JSON.stringify(result.items)) as Instance[];
  const single = dragPlacement(original, original[4], table, () => [-108, -43])!;
  expect(single.items[4]).toMatchObject({ x: -105, y: -42, support: "g0" });
});

test("incomplete or misaligned grids never provide partial support", () => {
  const a = { ...module("a", "grid"), x: -21 };
  const b = { ...module("b", "grid"), x: 21 };
  const bin = module("bin", "custom", 2);
  const fit = (other: Instance) => dragPlacement([a, other, bin], bin, table, () => [0, 0])!.valid;
  expect(fit(b)).toBe(true);
  expect(fit({ ...b, visible: false })).toBe(false);
  expect(fit({ ...b, y: 2 })).toBe(false);
  expect(fit({ ...b, x: 22 })).toBe(false);
  expect(fit({ ...b, z: 1 })).toBe(false);
  const floor = { kind: "floor", id: "floor", thickness: 3, chamfer: 0, includeOffsets: false } as const;
  b.project.presets.grid.gridFeatures = [floor];
  expect(fit(b)).toBe(false);
  a.project.presets.grid.gridFeatures = [floor];
  expect(placeNew([a, b], bin, table)).toMatchObject({ x: 0, y: 0, z: 3, support: ["a", "b"] });
  const occupied = placeNew([a, b], module("other", "custom"), table);
  expect(dragPlacement([a, b, occupied, bin], bin, table, () => [0, 0])!.valid).toBe(false);
});

test("spanning boxes support stacks, retain their seats during editing and detach safely", () => {
  const a = { ...module("a", "grid"), x: -21 };
  const b = { ...module("b", "grid"), x: 21 };
  const bin = placeNew([a, b], module("bin", "box", 2), table);
  const top = placeNew([a, b, bin], module("top", "box", 2), table);
  const items = [a, b, bin, top];
  expect(top).toMatchObject({ z: 21, support: "bin" });
  expect(dragPlacement(items, b, table, () => [80, 80])).toBeUndefined();
  const taller = structuredClone(bin);
  taller.project.presets.box.units = 5;
  taller.bounds[1][2] = 38.8;
  const edited = editPlacement({ id: "l", name: "Layout", items, surface: table }, bin, taller.project, taller.bounds);
  expect(edited.items[2].support).toEqual(["a", "b"]);
  expect(edited.items[3]).toMatchObject({ z: 35, support: "bin" });
  const moved = dragPlacement(items, bin, table, () => [50, 75])!;
  expect(moved.items[2].support).toBeUndefined();
  expect(moved.items[3]).toMatchObject({ x: 50, y: 75, z: 21 });
  expect(dragPlacement(moved.items, b, table, () => [80, 0])?.valid).toBe(true);
  const removed = removeInstance(items, b, table);
  expect(removed[1].support).toBeUndefined();
  expect(removed[1].x).not.toBe(0);
  expect(removed[2]).toMatchObject({ x: removed[1].x, y: removed[1].y, support: "bin" });
});

test("a 4 × 2 box seats across two 2 × 2 rims including on separate drawer grids", () => {
  const lower = [-42, 42].map((x, i) => ({ ...module("grid" + i, "grid", 2, 2), x, locked: true }));
  const a = placeNew(lower, module("a", "box", 2, 2), drawer);
  const b = placeNew([...lower, a], module("b", "box", 2, 2), drawer);
  const bases = [...lower, a, b];
  const wide = module("wide", "box", 4, 2);
  const result = dragPlacement([...bases, wide], wide, drawer, z => z === 21 ? [3, -5] : [0, 0])!;
  expect(result.valid).toBe(true);
  expect(result.items[4]).toMatchObject({ x: 0, y: 0, z: 21, support: ["a", "b"] });
  expect(placeNew(bases, wide, drawer)).toEqual(result.items[4]);
  const top = placeNew(result.items, module("top", "box", 2, 2), drawer);
  expect(top).toMatchObject({ z: 42, support: "wide" });
  expect(dragPlacement(result.items, b, drawer, () => [0, 100])).toBeUndefined();
  const off = dragPlacement(result.items, result.items[4], table, () => [0, 110])!;
  expect(off.items[4]).toMatchObject({ z: 0, support: undefined });
  expect(off.valid).toBe(true);
});

test("box bridges require complete, visible, aligned and level stackable rims", () => {
  const a = { ...module("left", "box", 2, 2), x: -42 };
  const b = { ...module("right", "box", 2, 2), x: 42 };
  const wide = module("wide", "box", 4, 2);
  const fit = (other: Instance, extra: Instance[] = []) =>
    dragPlacement([a, other, ...extra, wide], wide, drawer, () => [0, 0])!.valid;
  expect(fit(b)).toBe(true);
  expect(fit({ ...b, x: 43 })).toBe(false);
  expect(fit({ ...b, visible: false })).toBe(false);
  expect(fit({ ...b, z: 7 })).toBe(false);
  expect(fit(b, [placeNew([a, b], module("taken", "custom"), table)])).toBe(false);
  const flat = structuredClone(b);
  flat.project.presets.box.topEdge = "flat";
  expect(fit(flat)).toBe(false);
  const higher = structuredClone(b);
  higher.project.presets.box.units = 4;
  expect(fit(higher)).toBe(false);
  expect(fit({ ...module("grid", "grid", 2, 2), x: 42, z: 21 })).toBe(false);
});

test("a box can grow over four rims, then stay level when their shared grid is removed", () => {
  const grid = module("base", "grid", 2, 2);
  grid.project.presets.grid.gridFeatures = [{ kind: "floor", id: "f", thickness: 3, chamfer: 0, includeOffsets: false }];
  const items = [grid];
  for (let i = 0; i < 4; i++) items.push(placeNew(items, module("bin" + i, "box"), table));
  const small = placeNew(items, module("top", "box"), table);
  const wide = module("wide", "box", 2, 2);
  const edited = editPlacement({ id: "l", name: "test", items: [...items, small], surface: table },
    small, wide.project, wide.bounds);
  expect(edited.moved).toEqual([]);
  const support = ["bin0", "bin1", "bin2", "bin3"];
  expect(edited.items[5]).toMatchObject({ x: 0, y: 0, z: 24, support });
  const remaining = removeInstance(edited.items, grid, table);
  expect(remaining[4]).toMatchObject({ x: 0, y: 0, z: 21, support });
  const removed = removeInstance(remaining, remaining[0], table);
  expect(removed[3]).toMatchObject({ z: 0, support: undefined });
});

test("turning a 4 × 2 box spans split grids and two level box rims as 2 × 4", () => {
  const bases = [-42, 42].map((y, i) => ({ ...module("grid" + i, "grid", 2, 2), y, locked: true }));
  const bin = { ...module("wide", "box", 4, 2), x: 200 };
  const turned = rotatePlacement([...bases, bin], bin, drawer)![2];
  expect(layoutCells(turned)).toEqual({ cols: 2, rows: 4 });
  expect(turned).toMatchObject({ rotation: 90, support: ["grid0", "grid1"], x: 0, y: 0, z: 0 });
  expect(layoutBounds(turned)).toEqual([[-41.75, -83.75, 0], [41.75, 83.75, 24.8]]);
  expect(turned.project).toBe(bin.project);
  expect(layoutCells(bin)).toEqual({ cols: 4, rows: 2 });
  const a = placeNew(bases, module("a", "box", 2, 2), drawer);
  const b = placeNew([...bases, a], module("b", "box", 2, 2), drawer);
  const saved = JSON.parse(JSON.stringify(turned)) as Instance;
  const drop = dragPlacement([...bases, a, b, saved], saved, drawer, () => [2, -3])!;
  expect(drop.valid).toBe(true);
  expect(drop.items[4]).toMatchObject({ rotation: 90, x: 0, y: 0, z: 21, support: ["a", "b"] });
  expect(rotatePlacement(drop.items, a, drawer)).toBeUndefined();
  b.project.presets.box.topEdge = "flat";
  expect(dragPlacement([...bases, a, b, saved], saved, drawer, () => [2, -3])!.valid).toBe(false);
});

test("rotating a stack turns offsets, seats and descendants without changing the model", () => {
  const grid = module("grid", "grid", 4, 2);
  const lower = placeNew([grid], module("lower", "box", 4, 2), table);
  const upper = placeNew([grid, lower], module("upper", "box", 2, 1), table);
  const original = [grid, lower, upper];
  expect(upper).toMatchObject({ x: -42, y: -21, z: 21 });
  let next = rotatePlacement(original, grid, table)!;
  expect(next[2]).toMatchObject({ rotation: 90, x: -21, y: 42, z: 21, support: "lower" });
  expect(placeNew(next, module("other", "custom", 2, 2), table))
    .toMatchObject({ x: 0, y: -42, z: 21, support: "lower" });
  for (let i = 0; i < 3; i++) next = rotatePlacement(next, next[0], table)!;
  expect(next).toEqual(original.map(m => ({ ...m, rotation: 0 })));
  upper.locked = true;
  expect(rotatePlacement(original, grid, table)).toBeUndefined();
  expect(rotatePlacement(original, upper, table)).toBeUndefined();
});

test("rotated asymmetric grids stay flush with the drawer during moves and edits", () => {
  const base = module("grid", "grid", 3, 2);
  base.bounds = [[-70, -44, 0], [65, 50, 20]];
  const grid = placeNew([], base, drawer);
  const turned = rotatePlacement([grid], grid, drawer)![0];
  expect(layoutBounds(turned)).toEqual([[-44, -65, 0], [50, 70, 20]]);
  expect(envelope(turned)).toMatchObject({ left: -150, front: -110 });
  const moved = dragPlacement([turned], turned, drawer, () => [96, 38])!.items[0];
  expect(envelope(moved)).toMatchObject({ right: 150, back: 110 });
  const wider = module("wide", "grid", 4, 2);
  const edited = editPlacement({ id: "l", name: "test", items: [moved], surface: drawer }, moved, wider.project, wider.bounds);
  expect(edited.items[0].rotation).toBe(90);
  expect(envelope(edited.items[0])).toMatchObject({ right: 150, back: 110 });
});

test("rotation finds a clear seat after a half-cell shift and respects occupied cells", () => {
  const base = module("base", "grid", 3, 3);
  const bin = placeNew([base], module("bin", "box", 2, 1), table);
  const obstacle = { ...module("other", "custom"), x: -42, y: 0, support: "base" };
  const turned = rotatePlacement([base, bin, obstacle], bin, table)!;
  expect(turned[1]).toMatchObject({ rotation: 90, x: 0, y: -21, support: "base" });
  expect(overlaps(turned[1], obstacle)).toBe(false);
  expect(turned[2]).toBe(obstacle);
});
