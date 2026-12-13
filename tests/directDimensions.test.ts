import { expect, test } from "bun:test";
import { addPartition, boxId, editPartition } from "../src/boxFeatures";
import { directDimensions, dimensionValue } from "../src/directDimensions";
import { addGridFeature, newGridFeature } from "../src/gridFeatures";
import {
  initialProject,
  type ModelMesh,
  type Operation,
  type Params,
} from "../src/model";
import { recordChanges, restoreRevision, startHistory } from "../src/history";

test("base handles use the grid pitch and whole cell and height limits", () => {
  const doc = initialProject();
  const base = directDimensions(doc, "base", null);
  expect(base.map((d) => d.label)).toEqual(["Columns", "Rows"]);
  expect(dimensionValue(base[0], 13.5)).toBe(12);
  expect(dimensionValue(base[1], 0)).toBe(1);
  expect(dimensionValue(base[1], 2.65, true)).toBe(3);
  expect(base[1].axis).toEqual([0, 21, 0]);
  doc.mode = "box";
  const height = directDimensions(doc, "base", null)[2];
  expect(height.axis).toEqual([0, 0, 7]);
  expect(height.change(dimensionValue(height, 99))).toEqual({ units: 24 });
});

test("linked offsets update all sides without mutating the drag baseline or a suppressed copy", () => {
  const doc = initialProject();
  const f = newGridFeature("offset");
  if (f.kind !== "offset") throw Error();
  f.linkedOffsets = true;
  const copy = { ...f, id: "copy", suppressed: true };
  doc.presets.grid.gridFeatures = [f, copy];
  expect(directDimensions(doc, copy.id, null)).toHaveLength(0);
  const [offset] = directDimensions(doc, f.id, null);
  expect(dimensionValue(offset, 6.355, true)).toBe(6.36);
  expect(dimensionValue(offset, 6.36)).toBe(6.4);
  const change = offset.change(6.36) as Partial<Params>;
  expect(change.gridFeatures![0]).toMatchObject({
    offsets: { left: 6.36, right: 6.36, front: 6.36, back: 6.36 },
  });
  expect(change.gridFeatures![1]).toEqual(copy);
  expect(f.offsets.left).toBe(0);
});

test("floor and wall controls preserve dependent limits", () => {
  const doc = initialProject();
  const floor = newGridFeature("floor"),
    wall = newGridFeature("wall");
  if (floor.kind !== "floor" || wall.kind !== "wall") throw Error();
  floor.chamfer = 1.5;
  doc.presets.grid.gridFeatures = [floor, wall];
  const thickness = directDimensions(doc, floor.id, null)[0];
  expect(thickness.change(0.4)).toMatchObject({
    gridFeatures: [{ ...floor, thickness: 0.4, chamfer: 0.3 }, wall],
  });
  const t = directDimensions(doc, wall.id, null).find(
    (d) => d.label === "Thickness",
  )!;
  expect(t.change(0.8)).toMatchObject({
    gridFeatures: [floor, { ...wall, thickness: 0.8, radius: 4.6 }],
  });
});

test("magnet pitch moves the witness point along the selected diagonal", () => {
  const doc = initialProject();
  const f = newGridFeature("magnets");
  if (f.kind !== "magnets") throw Error();
  f.pattern = "opposite";
  const p = doc.presets.grid;
  p.gridFeatures = addGridFeature(p, f);
  const pitch = directDimensions(doc, f.id, null).find(
    (d) => d.label === "Pitch",
  )!;
  expect(pitch.axis).toEqual([-0.5, 0.5, 0]);
  Object.assign(p, pitch.change(22));
  const next = directDimensions(doc, f.id, null).find(
    (d) => d.label === "Pitch",
  )!;
  expect(next.anchor).toEqual([
    pitch.anchor[0] + 2,
    pitch.anchor[1] - 2,
    pitch.anchor[2],
  ]);
});

test("editing a second partition switches only that height to custom and undo restores full height", () => {
  const doc = initialProject();
  doc.mode = "box";
  const p = doc.presets.box;
  Object.assign(p, addPartition(p, "box"));
  Object.assign(p, addPartition(p, "box"));
  const [first, second] = p.boxFeatures!;
  const id = boxId(second);
  const [position, height] = directDimensions(doc, id, null);
  expect(position.value).toBe(second.partition!.position);
  expect(dimensionValue(position, 5)).toBe(10);
  const history = startHistory("Box", p);
  const release = height.change(8.35) as Partial<Params>;
  const value = { ...p, ...editPartition(p, "box", id, release.partition!) };
  const next = recordChanges(history, [{ value, label: "Height" }]);
  expect(value.boxFeatures![0]).toEqual(first);
  expect(value.boxFeatures![1].partition).toMatchObject({
    heightMode: "custom",
    height: 8.35,
  });
  expect(restoreRevision(next, 0).entries[0].value.boxFeatures![1]).toEqual(
    second,
  );
});

test("cut depth follows the resolved profile and the inward face normal", () => {
  const doc = initialProject();
  doc.mode = "custom";
  const cut: Operation = { id: "cut", kind: "cut", sketch: "s", depth: 3 };
  doc.steps = [
    {
      kind: "sketch",
      id: "s",
      face: { index: 0, origin: [0, 0, 10], normal: [0, 0, 1] },
      outline: [],
      entities: [],
    },
    cut,
  ];
  const mesh = {
    features: { profiles: { s: [4, 3, 10, 8, 7, 10] } },
  } as ModelMesh;
  const [depth] = directDimensions(doc, cut.id, mesh, cut);
  expect(depth.anchor).toEqual([6, 5, 7]);
  expect(depth.change(2.2)).toEqual({ ...cut, depth: 2.2 });
  expect(cut.depth).toBe(3);
  doc.steps[0].suppressed = true;
  expect(directDimensions(doc, cut.id, mesh, cut)).toHaveLength(0);
});
