import { beforeAll, expect, test } from "bun:test";
import init from "manifold-3d";
import { initialProject, modelSize, type Params, type Project } from "../src/model";
import { dragPlacement, envelope, placeNew, type Instance, type Surface } from "../src/layoutPlacement";
import { gridOffset, gridWall, newGridFeature } from "../src/gridFeatures";
import { hardwareDefaults } from "../src/gridHardware";
import { modelFile } from "../src/modelFile";
import { validateModel } from "../src/importModel";
import { previewBuilder } from "../src/preview";
import { buildSplit, regions, splitPlan } from "../src/splitGrid";

let preview: ReturnType<typeof previewBuilder>;
beforeAll(async () => {
  const api = await init();
  api.setup();
  preview = previewBuilder(api);
});
const drawer: Surface = { kind: "drawer", width: 342, depth: 250, height: 100 };
const build = async (project: Project) => preview(project.presets.grid, "grid");
function grid(settings: Partial<Params> = {}): Instance {
  const project = initialProject();
  Object.assign(project.presets.grid, settings);
  const bounds = preview(project.presets.grid, "grid").bounds;
  return placeNew([], { id: "g", name: "Base grid", project, bounds, locked: false, visible: true,
    transparent: true, wireframe: true, x: 0, y: 0, z: 0 }, drawer);
}

test("an offset drawer grid splits on both axes with contiguous footprints and independent models", async () => {
  const base = grid({ cols: 8, rows: 4, offsets: { left: 2, right: 4, front: 5, back: 1 } });
  const pieces = regions(base.project.presets.grid, { columns: [5, 2], rows: [1] });
  const plan = splitPlan([base], base, pieces);
  const { items, meshes } = await buildSplit([base], base, plan, build);
  expect(items.map(m => modelSize(m.bounds).slice(0, 2))).toEqual([
    [86, 47], [126, 47], [130, 47], [86, 127], [126, 127], [130, 127],
  ]);
  expect(meshes.size).toBe(6);
  expect(new Set(items.map(m => m.id)).size).toBe(6);
  expect(new Set(items.map(m => m.name)).size).toBe(6);
  expect(envelope(items[0]).left).toBe(envelope(base).left);
  expect(envelope(items[5]).right).toBe(envelope(base).right);
  expect(envelope(items[5]).back).toBe(envelope(base).back);
  expect(envelope(items[0]).right).toBe(envelope(items[1]).left);
  expect(envelope(items[0]).back).toBe(envelope(items[3]).front);
  for (const item of items) {
    expect(item).toMatchObject({ wireframe: true, transparent: true, visible: true });
    validateModel(modelFile(item.name, item.project));
  }
  expect(gridOffset(base.project.presets.grid).offsets).toEqual({ left: 2, right: 4, front: 5, back: 1 });
});

test("a cut keeps boxes seated in their piece, including the rest of the stack", async () => {
  const base = grid({ cols: 4, rows: 2 });
  const project = { ...initialProject(), mode: "box" as const };
  const bounds = preview(project.presets.box, "box").bounds;
  const left = placeNew([base], { ...base, id: "left", name: "Left bin", project, bounds }, drawer);
  const right = placeNew([base, left], { ...left, id: "right", name: "Right bin" }, drawer);
  const top = placeNew([base, left, right], { ...left, id: "top" }, drawer);
  const original = [base, left, right, top];
  const cut = (at: number) => splitPlan(original, base, regions(base.project.presets.grid, { columns: [at], rows: [] }));
  const across = (await buildSplit(original, base, cut(3), build)).items;
  expect(across[3]).toEqual({ ...right, support: [across[0].id, across[1].id] });
  const { items } = await buildSplit(original, base, cut(2), build);
  expect(items[2]).toEqual({ ...left, support: items[0].id });
  expect(items[3]).toEqual({ ...right, support: items[1].id });
  expect(items[4]).toBe(top);
  const moved = dragPlacement(items, items[0], drawer, () => [items[0].x, 25])!;
  expect(moved.valid).toBe(true);
  expect(moved.items[2].y).toBe(25);
  expect(moved.items[4].y).toBe(25);
  expect(moved.items[3]).toBe(items[3]);
  expect(left.support).toBe(base.id);
});

test("walls, floor openings and custom magnets are localized to the correct pieces", async () => {
  const base = grid({ cols: 4, gridFeatures: [
    { id: "floor", kind: "floor", thickness: 4, chamfer: 0, includeOffsets: false, openCells: [[3, 0]] },
    { id: "holes", ...hardwareDefaults.magnets, placement: "custom", cells: [[0, 1], [2, 0]] },
    newGridFeature("wall"),
  ] });
  const plan = splitPlan([base], base, regions(base.project.presets.grid, { columns: [2], rows: [] }));
  const { items } = await buildSplit([base], base, plan, build);
  const [a, b] = items.map(m => m.project.presets.grid);
  expect(gridWall(a)?.sides).not.toContain("right");
  expect(gridWall(b)?.sides).not.toContain("left");
  expect(a.gridFeatures![0]).toMatchObject({ openCells: [] });
  expect(b.gridFeatures![0]).toMatchObject({ openCells: [[1, 0]] });
  expect(a.gridFeatures![1]).toMatchObject({ cells: [[0, 1]] });
  expect(b.gridFeatures![1]).toMatchObject({ cells: [[0, 0]] });
  expect(envelope(items[0]).right).toBeCloseTo(envelope(items[1]).left);
});

test("a handle stays on exactly one piece at the same world location or blocks a crossing cut", async () => {
  const handle = newGridFeature("handle");
  if (handle.kind !== "handle") throw Error();
  const base = grid({ cols: 6, gridFeatures: [{ ...handle, offset: 42 }] });
  const cut = (at: number) => splitPlan([base], base, regions(base.project.presets.grid, { columns: [at], rows: [] }));
  expect(() => cut(4)).toThrow("handle");
  const { items } = await buildSplit([base], base, cut(2), build);
  expect(items[0].project.presets.grid.gridFeatures).toEqual([]);
  expect(items[1].project.presets.grid.gridFeatures).toMatchObject([{ kind: "handle", offset: 0 }]);
  expect(items[1].x).toBe(base.x + 42);
});

test("invalid boundaries, locked grids and a failed build leave the original intact", async () => {
  const base = grid(), p = base.project.presets.grid;
  const items = [base];
  const snapshot = structuredClone(items);
  expect(() => regions(p, { columns: [0], rows: [] })).toThrow();
  expect(() => regions(p, { columns: [], rows: [2] })).toThrow();
  expect(() => regions(p, { columns: [1, 1], rows: [] })).toThrow();
  const parts = regions(p, { columns: [2], rows: [] });
  expect(() => splitPlan(items, { ...base, locked: true }, parts)).toThrow("Unlock");
  const plan = splitPlan(items, base, parts);
  await expect(buildSplit(items, base, plan, async project => {
    if (project.presets.grid.cols === 1) throw Error("Build failed");
    return build(project);
  })).rejects.toThrow("Build failed");
  expect(items).toEqual(snapshot);
});

test("splitting a rotated grid preserves the real socket positions and a box across the seam", async () => {
  const base: Instance = { ...grid({ cols: 4, rows: 2 }), rotation: 90, x: 0, y: 0 };
  const project = { ...initialProject(), mode: "box" as const };
  project.presets.box.cols = 4;
  const bounds = preview(project.presets.box, "box").bounds;
  const box = placeNew([base], { ...base, id: "bin", name: "Bin", project, bounds }, drawer);
  expect(box.support).toBe(base.id);
  const plan = splitPlan([base, box], base, regions(base.project.presets.grid, { columns: [2], rows: [] }));
  const { items: [back, front, seated] } = await buildSplit([base, box], base, plan, build);
  expect(back).toMatchObject({ rotation: 90, x: 0, y: 42 });
  expect(front).toMatchObject({ rotation: 90, x: 0, y: -42 });
  expect(seated).toEqual({ ...box, support: [front.id, back.id] });
});
