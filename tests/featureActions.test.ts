import { expect, test } from "bun:test";
import { initialProject, type Project, type Step } from "../src/model";
import {
  boxFeatureChange,
  boxFeatureList,
  boxEditorParams,
  editPartition,
  boxId,
} from "../src/boxFeatures";
import {
  activePartitions,
  partitionOverlap,
  nextPartitionPosition,
} from "../src/wallFeatures";
import { newGridFeature } from "../src/gridFeatures";
import { timelineItems } from "../src/FeatureTimeline";
import {
  canMove,
  featureChange,
  type FeatureAction,
} from "../src/featureActions";
import { recordChanges, restoreRevision, startHistory } from "../src/history";

function apply(doc: Project, id: string, action: FeatureAction): Project {
  const title = timelineItems(doc).find((t) => t.id === id)!.title;
  const change = featureChange(doc, id, title, action)!;
  const { mode, presets } = doc;
  return {
    ...doc,
    steps: change.steps ?? doc.steps,
    presets: { ...presets, [mode]: { ...presets[mode], ...change.delta } },
  };
}
const names = (doc: Project) => timelineItems(doc).map((t) => t.title);

test("base entries can be renamed, stay first, and are separate between modules", () => {
  const doc = initialProject();
  const next = apply(doc, "base", { type: "rename", name: "  Drawer plate  " });
  expect(names(next)).toEqual(["Drawer plate"]);
  expect(names({ ...next, mode: "box" })).toEqual(["Standard box"]);
  expect(names(apply(next, "base", { type: "rename", name: " " }))).toEqual(
    names(doc),
  );
  for (const type of ["delete", "toggle", "duplicate"] as const)
    expect(featureChange(doc, "base", "Base grid", { type })).toBeUndefined();
});

test("grid actions retain instance identities, settings and undo history", () => {
  const doc = initialProject();
  const wall = newGridFeature("wall"),
    handle = newGridFeature("handle");
  doc.presets.grid.gridFeatures = [wall, handle];
  const named = apply(doc, handle.id, { type: "rename", name: "Front grip" });
  const copy = apply(named, handle.id, { type: "duplicate" });
  const rear = copy.presets.grid.gridFeatures!.at(-1)!;
  expect(rear).toMatchObject({
    name: "Front grip copy",
    side: "back",
    suppressed: false,
  });
  const moved = apply(copy, rear.id, { type: "move", target: wall.id });
  expect(names(moved)).toEqual([
    "Base grid",
    "Front grip copy",
    "Outer wall",
    "Front grip",
  ]);
  const history = recordChanges(startHistory("copy", copy), [
    { label: "move", value: moved },
  ]);
  expect(
    names(history.entries[restoreRevision(history, 0).index].value),
  ).toEqual(["Base grid", "Outer wall", "Front grip", "Front grip copy"]);
  expect(names(doc)).toEqual(["Base grid", "Outer wall", "Handle"]);
  const hidden = apply(moved, rear.id, { type: "toggle" });
  expect(timelineItems(hidden)[1].suppressed).toBe(true);
  expect(names(apply(hidden, rear.id, { type: "delete" }))).toEqual(
    names(named),
  );
});

test("partitions remain independent across add, duplicate, edit, reorder, reload and removal", () => {
  for (const mode of ["box", "custom"] as const) {
    const doc = initialProject();
    doc.mode = mode;
    const p = doc.presets[mode];
    Object.assign(p, boxFeatureChange(p, mode, "partition", "add"));
    Object.assign(p, boxFeatureChange(p, mode, "partition", "add"));
    const copy = apply(doc, "partition", { type: "duplicate" });
    const q = copy.presets[mode];
    const id = q.boxFeatures!.at(-1)!.id!;
    expect(activePartitions(q).map((f) => f.position)).toEqual([50, 25, 75]);
    const divider = activePartitions(q)[2];
    Object.assign(
      q,
      editPartition(q, mode, id, {
        ...divider,
        direction: "left-right",
        heightMode: "custom",
        height: 4,
        position: 50,
      }),
    );
    expect(partitionOverlap(q, activePartitions(q)[2])).toBe(false);
    const renamed = apply(copy, id, { type: "rename", name: "Small section" });
    const moved = apply(renamed, id, { type: "move", target: "partition" });
    const restored = JSON.parse(JSON.stringify(moved));
    expect(names(restored).slice(1)).toEqual([
      "Small section",
      "Partition",
      "Partition 2",
    ]);
    const hidden = apply(restored, id, { type: "toggle" });
    expect(
      activePartitions(hidden.presets[mode]).map((f) => f.position),
    ).toEqual([50, 25]);
    const enabled = apply(hidden, id, { type: "toggle" });
    expect(activePartitions(enabled.presets[mode])[0]).toMatchObject({
      height: 4,
      position: 50,
      direction: "left-right",
    });
    const deleted = apply(enabled, "partition", { type: "delete" });
    expect(activePartitions(deleted.presets[mode])).toHaveLength(2);
    expect(activePartitions(p)).toHaveLength(2);
    expect(names(deleted).slice(1)).toEqual(["Small section", "Partition 2"]);
  }
});

test("parallel divider collisions offer a free location and respect the resized box", () => {
  const p = initialProject().presets.box;
  for (let i = 0; i < 2; i++)
    Object.assign(p, boxFeatureChange(p, "box", "partition", "add"));
  const f = p.boxFeatures![1];
  Object.assign(
    p,
    editPartition(p, "box", boxId(f), { ...f.partition!, position: 52 }),
  );
  const second = activePartitions(p)[1];
  expect(partitionOverlap(p, second)).toBe(false);
  p.cols = 1;
  expect(partitionOverlap(p, second)).toBe(true);
  expect(nextPartitionPosition(p, "front-back", second)).toBe(25);
});

test("legacy grouped sides and suppressed versions split into stable, independently editable entries", () => {
  const doc = initialProject();
  doc.mode = "box";
  const p = doc.presets.box;
  p.walls = {
    front: { kind: "window", width: 20 },
    left: { kind: "transparent", width: 18 },
  };
  p.partition = { direction: "front-back", position: 33, enabled: true };
  p.boxFeatures = [
    { kind: "walls" },
    { kind: "partition" },
    {
      kind: "walls",
      id: "alt",
      saved: {
        wallThickness: 2,
        walls: { front: { kind: "transparent", width: 12 } },
      },
    },
  ];
  const list = boxFeatureList(p, "box");
  expect(list.map(boxId)).toEqual([
    "walls",
    "partition",
    "alt",
    "alt-front",
    "front",
    "left",
  ]);
  const switched = apply(doc, "alt-front", { type: "toggle" });
  expect(switched.presets.box.walls).toEqual({
    front: { kind: "transparent", width: 12 },
    left: { kind: "transparent", width: 18 },
  });
  expect(activePartitions(switched.presets.box)[0].position).toBe(33);
  const hidden = apply(switched, "left", { type: "toggle" });
  expect(hidden.presets.box.walls).toEqual({
    front: { kind: "transparent", width: 12 },
  });
  const deleted = apply(hidden, "walls", { type: "delete" });
  expect(deleted.presets.box.walls).toEqual(hidden.presets.box.walls);
  const original = apply(deleted, "front", { type: "toggle" });
  expect(original.presets.box.walls?.front).toEqual({
    kind: "window",
    width: 20,
  });
  expect(p.boxFeatures).toHaveLength(3);
});

test("a wall duplicates onto the opposite side then a free side, preserving the other walls", () => {
  const doc = initialProject();
  doc.mode = "custom";
  const p = doc.presets.custom;
  Object.assign(p, boxFeatureChange(p, "custom", "front", "add"));
  p.walls = {
    front: { kind: "pattern", pattern: "diamond", finish: "through" },
  };
  const first = apply(doc, "front", { type: "duplicate" });
  expect(first.presets.custom.walls?.back).toEqual(p.walls.front);
  expect(first.presets.custom.walls?.back).not.toBe(p.walls.front);
  const full = apply(apply(first, "front", { type: "duplicate" }), "front", {
    type: "duplicate",
  });
  expect(Object.keys(full.presets.custom.walls!)).toHaveLength(4);
  const copy = apply(full, "front", { type: "duplicate" });
  const last = copy.presets.custom.boxFeatures!.at(-1)!;
  expect(last.saved?.walls).toEqual(p.walls);
  const removed = apply(copy, boxId(last), { type: "delete" });
  expect(removed.presets.custom.walls).toEqual(full.presets.custom.walls);
  expect(names(removed)).toEqual(names(full));
});

test("copies of a suppressed Box feature restore their own defaults without leaking active settings", () => {
  const doc = initialProject();
  doc.mode = "box";
  const p = doc.presets.box;
  Object.assign(p, boxFeatureChange(p, "box", "edge", "add"));
  const a = apply(doc, "edge", { type: "duplicate" });
  a.presets.box.surfaceOffset = 5;
  a.presets.box.colorTopEdge = true;
  const first = a.presets.box.boxFeatures![1].id!;
  const b = apply(a, first, { type: "duplicate" });
  expect(names(b)).toEqual([
    "Standard box",
    "Top edge",
    "Top edge copy",
    "Top edge copy 2",
  ]);
  const c = apply(
    JSON.parse(JSON.stringify(b)),
    b.presets.box.boxFeatures![2].id!,
    { type: "toggle" },
  );
  expect(c.presets.box.surfaceOffset).toBeUndefined();
  expect(c.presets.box.colorTopEdge).toBeUndefined();
  expect(apply(c, "edge", { type: "toggle" }).presets.box.surfaceOffset).toBe(
    5,
  );
});

function custom(): Project {
  const doc = initialProject();
  doc.mode = "custom";
  const sketch: Step = {
    kind: "sketch",
    id: "s",
    entities: [],
    outline: [],
    face: { index: 0, normal: [0, 0, 1], origin: [0, 0, 21] },
  };
  doc.presets.custom.boxFeatures = [{ kind: "walls" }];
  doc.steps = [
    sketch,
    { kind: "cut", id: "c", sketch: "s", depth: 2 },
    { ...sketch, id: "s2" },
  ];
  return doc;
}

test("source sketches remain before their operations, with presets pinned ahead of both", () => {
  const doc = custom(),
    items = timelineItems(doc);
  expect(canMove(items, 2, 3)).toBe(false);
  expect(canMove(items, 3, 2)).toBe(false);
  expect(canMove(items, 1, 2)).toBe(false);
  expect(canMove(items, 1, 0)).toBe(false);
  expect(canMove(items, 4, 2)).toBe(true);
  expect(
    featureChange(doc, "s", "Sketch 1", { type: "delete" }),
  ).toBeUndefined();
  expect(
    featureChange(doc, "c", "Pocket cut", { type: "move", target: "s" }),
  ).toBeUndefined();
  const moved = apply(doc, "s2", { type: "move", target: "s" });
  expect(moved.steps.map((s) => s.id)).toEqual(["s2", "s", "c"]);
  expect(moved.steps[2]).toMatchObject({ sketch: "s" });
});

test("sketch and operation copies use new identities while dependent cuts follow sketch suppression", () => {
  const doc = custom();
  const named = apply(doc, "s", { type: "rename", name: "Socket outline" });
  const duplicate = apply(named, "c", { type: "duplicate" });
  expect(duplicate.steps[2]).toMatchObject({
    sketch: "s",
    suppressed: true,
    depth: 2,
  });
  const hidden = apply(duplicate, "s", { type: "toggle" });
  expect(
    timelineItems(hidden)
      .slice(2, 5)
      .map((i) => i.detail),
  ).toEqual(["Suppressed", "Sketch suppressed", "Suppressed"]);
  const enabled = apply(hidden, "s", { type: "toggle" });
  expect(timelineItems(enabled)[3].detail).toBe("2 mm");
  const sketchCopy = apply(enabled, "s", { type: "duplicate" });
  expect(sketchCopy.steps[1].id).not.toBe("s");
  expect(sketchCopy.steps[1].name).toBe("Socket outline copy");
  expect(sketchCopy.steps[2]).toMatchObject({ id: "c", sketch: "s" });
});
