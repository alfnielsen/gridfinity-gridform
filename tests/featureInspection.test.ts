import { expect, test } from "bun:test";
import { initialProject, stepsFor, withSteps, type Project } from "../src/model";
import { boxFeatureChange } from "../src/boxFeatures";
import { newGridFeature, gridOffset } from "../src/gridFeatures";
import { timelineItems } from "../src/FeatureTimeline";
import { inspectFeatures, previewThrough } from "../src/featureInspection";
import { activePartitions } from "../src/wallFeatures";

function inspect(doc: Project, error = "") {
  return inspectFeatures(doc, timelineItems(doc), error);
}

test("rollback preserves legacy offsets only after their entry and never edits the saved grid", () => {
  const doc = initialProject();
  const p = doc.presets.grid;
  p.offsets.left = 8;
  p.gridFeatures = [newGridFeature("floor"), newGridFeature("handle")];
  const saved = structuredClone(doc);
  const base = previewThrough(doc, "base");
  expect(gridOffset(base.presets.grid).offsets.left).toBe(0);
  expect(timelineItems(base)).toHaveLength(1);
  const rim = previewThrough(doc, "offset");
  expect(gridOffset(rim.presets.grid).offsets.left).toBe(8);
  expect(timelineItems(rim).map((i) => i.id)).toEqual(["base", "offset"]);
  expect(previewThrough(doc, p.gridFeatures[1].id)).toBe(doc);
  expect(previewThrough(doc, "obsolete")).toBe(doc);
  expect(previewThrough(doc, null)).toBe(doc);
  expect(doc).toEqual(saved);
});

test("box rollback retains independent partitions and removes only later settings", () => {
  const doc = initialProject();
  doc.mode = "box";
  const p = doc.presets.box;
  for (const kind of ["walls", "partition", "label", "partition", "edge"])
    Object.assign(p, boxFeatureChange(p, "box", kind, "add"));
  p.wallThickness = 2;
  p.topEdge = "flat";
  const saved = structuredClone(doc);
  const earlier = previewThrough(doc, "partition");
  expect(activePartitions(earlier.presets.box)).toHaveLength(1);
  expect(earlier.presets.box.wallThickness).toBe(2);
  expect(earlier.presets.box.topEdge).toBe("stackable");
  expect(earlier.presets.box.label).toBe(false);
  expect(timelineItems(earlier).map((i) => i.id)).toEqual([
    "base",
    "walls",
    "partition",
  ]);
  expect(inspect(earlier).get("partition")?.uses).toEqual(["walls"]);
  expect(inspect(doc).get("partition")?.uses).toEqual(["walls", "edge"]);
  expect(inspect(doc).get("walls")?.usedBy).toContain("label");
  expect(doc).toEqual(saved);
});

test("the recess tracks the finger scoop dependency across suppression", () => {
  const doc = initialProject();
  doc.mode = "box";
  const p = doc.presets.box;
  for (const kind of ["scoop", "recess"])
    Object.assign(p, boxFeatureChange(p, "box", kind, "add"));
  expect(inspect(doc).get("recess")?.uses).not.toContain("scoop");
  p.bottomRecess!.matchScoop = true;
  expect(inspect(doc).get("scoop")?.usedBy).toContain("recess");
  Object.assign(p, boxFeatureChange(p, "box", "scoop", "toggle"));
  expect(inspect(doc).get("recess")?.warnings[0]).toContain("full length");
  Object.assign(p, boxFeatureChange(p, "box", "scoop", "toggle"));
  expect(inspect(doc).get("recess")?.warnings).toEqual([]);
});

test("Cut-out warns when the scoop has no room and tracks the front window and recess", () => {
  const doc = initialProject();
  doc.mode = "custom";
  const p = doc.presets.custom;
  for (const kind of ["scoop", "edge", "front", "recess"])
    Object.assign(p, boxFeatureChange(p, "custom", kind, "add"));
  p.bottomRecess!.matchScoop = true;
  p.walls = { front: { kind: "transparent", width: 18, aboveScoop: true } };
  for (const offset of [0, 0.1]) {
    p.surfaceOffset = offset;
    expect(inspect(doc).get("scoop")?.warnings[0]).toContain("Surface offset");
  }
  p.surfaceOffset = 12;
  const info = inspect(doc);
  expect(info.get("scoop")?.uses).toContain("edge");
  expect(info.get("scoop")?.usedBy).toEqual(["front", "recess"]);
  for (const id of ["scoop", "front", "recess"])
    expect(info.get(id)?.warnings).toEqual([]);
  p.walls.front = { kind: "open" };
  expect(inspect(doc).get("scoop")?.warnings[0]).toContain("front is open");
  expect(inspect(doc).get("recess")?.warnings[0]).toContain("full length");
});

test("grid inspection links hardware, reports suppression, and assigns thickness errors", () => {
  const doc = initialProject();
  const p = doc.presets.grid;
  const floor = newGridFeature("floor"),
    holes = newGridFeature("magnets");
  const wall = newGridFeature("wall"),
    handle = newGridFeature("handle");
  if (handle.kind !== "handle" || floor.kind !== "floor") throw Error();
  handle.style = "cutout";
  floor.thickness = 1;
  p.gridFeatures = [floor, holes, wall, handle];
  let info = inspect(doc);
  expect(info.get(holes.id)?.error).toContain("floor thickness");
  expect(info.get(floor.id)?.usedBy).toEqual([holes.id]);
  expect(info.get(handle.id)?.uses).toEqual([wall.id]);
  floor.suppressed = wall.suppressed = true;
  info = inspect(doc);
  expect(info.get(holes.id)?.warnings[0]).toContain("floor");
  expect(info.get(handle.id)?.warnings[0]).toContain("wall");
  holes.suppressed = true;
  expect(inspect(doc).get(holes.id)?.warnings).toEqual([]);
});

test("custom rollback keeps only preceding operations and resolves errors by step number", () => {
  const doc = initialProject();
  doc.mode = "custom";
  const p = doc.presets.custom;
  Object.assign(p, boxFeatureChange(p, "custom", "edge", "add"));
  doc.steps = [
    {
      kind: "sketch",
      id: "s",
      entities: [],
      outline: [],
      face: {
        index: 0,
        origin: [0, 0, 21],
        normal: [0, 0, 1],
        boxSurface: true,
      },
    },
    { kind: "cut", id: "c", sketch: "s", depth: 3 },
  ];
  expect(previewThrough(doc, "s").steps).toHaveLength(1);
  expect(previewThrough(doc, "edge").steps).toEqual([]);
  expect(timelineItems(previewThrough(doc, "base"))).toHaveLength(1);
  const error = "Step 2 · Pocket cut — Invalid depth";
  const info = inspect(doc, error);
  expect(info.get("s")?.uses).toEqual(["edge"]);
  expect(info.get("s")?.usedBy).toEqual(["c"]);
  expect(info.get("c")?.error).toBe(error);
  expect(info.get("base")?.error).toBeUndefined();
  doc.steps[0].suppressed = true;
  expect(inspect(doc).get("c")?.warnings[0]).toContain("source sketch");
});

test("grid and box inspect and roll back only their own sketch operations", () => {
  let doc = initialProject();
  for (const mode of ["grid", "box"] as const) {
    doc = withSteps({ ...doc, mode }, [
      {
        kind: "sketch", id: mode, suppressed: true, entities: [], outline: [],
        face: { index: 0, origin: [0, 0, 0], normal: [0, 0, 1] },
      },
      { kind: "extrude", id: "op", sketch: mode, depth: 1 },
    ]);
  }
  expect(doc.steps).toEqual([]);
  for (const mode of ["grid", "box"] as const) {
    const active = { ...doc, mode };
    const info = inspect(active);
    expect(info.get(mode)?.usedBy).toEqual(["op"]);
    expect(info.get("op")?.uses).toEqual([mode]);
    expect(info.get("op")?.warnings[0]).toContain("source sketch");
    expect(stepsFor(previewThrough(active, mode))).toHaveLength(1);
    expect(stepsFor(active)).toHaveLength(2);
  }
});
