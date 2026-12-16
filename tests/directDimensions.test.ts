import { expect, test } from "bun:test";
import { addPartition, boxId, editPartition } from "../src/boxFeatures";
import { directDimensions, dimensionValue } from "../src/directDimensions";
import { addGridFeature, newGridFeature } from "../src/gridFeatures";
import {
  defaultBottomRecess,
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

test("minimal filament thickness defaults on legacy grids and moves the inside edge", () => {
  const doc = initialProject(), p = doc.presets.grid;
  p.gridFeatures = [{ id: "slim", kind: "minimal-filament" }];
  const [wall] = directDimensions(doc, "slim", null);
  expect(wall).toMatchObject({ label: "Wall thickness", min: 0.4, value: 0.8, max: 1.6 });
  Object.assign(p, wall.change(1.2));
  const [edited] = directDimensions(doc, "slim", null);
  expect(edited.value).toBe(1.2);
  expect(edited.anchor[1] - wall.anchor[1]).toBeCloseTo(0.4);
});

test("transparent overlap handle fits the foot and mounting holes without resizing the recess", () => {
  const doc = initialProject();
  doc.mode = "custom";
  const p = doc.presets.custom;
  p.bottomRecess = { ...defaultBottomRecess, enabled: true, material: "transparent" };
  const handle = () => directDimensions(doc, "recess", null).find(d => d.label === "Body overlap");
  expect(handle()!.value).toBe(1.25);
  expect(handle()!.max).toBe(9.8);
  Object.assign(p, handle()!.change(6));
  p.magnets = true;
  expect(handle()!.max).toBe(4.64);
  expect(handle()!.value).toBe(4.64);
  const [diameter, depth] = directDimensions(doc, "magnets", null);
  expect(diameter).toMatchObject({ label: "Diameter", value: 6.5 });
  expect(depth).toMatchObject({ label: "Depth", value: 2.4 });
  Object.assign(p, diameter.change(7.5), depth.change(3.2));
  expect(handle()!.max).toBe(4.14);
  expect(p.magnetDepth).toBe(3.2);
  p.magnets = false;
  expect(handle()!.value).toBe(6);
  p.bottomRecess.material = "box";
  expect(handle()).toBeUndefined();
});

test("open end radius handle follows a surviving wall and fits the available height", () => {
  const doc = initialProject();
  doc.mode = "box";
  const p = doc.presets.box;
  p.walls = { front: { kind: "open", cornerRadius: 6 }, right: { kind: "open" } };
  const [radius] = directDimensions(doc, "front", null);
  expect(radius.label).toBe("Corner radius");
  expect(radius.anchor).toEqual([-41.75, -32, 24.8]);
  expect(radius.change(4)).toEqual({ walls: { ...p.walls, front: { kind: "open", cornerRadius: 4 } } });
  p.surfaceOffset = 1;
  expect(directDimensions(doc, "front", null)[0].value).toBe(4.8);
  expect(directDimensions(doc, "right", null)).toHaveLength(0);
});

test("cut-out handles measure the rim opening and depth down to the floor", () => {
  const doc = initialProject();
  doc.mode = "box";
  const cut = { kind: "cutout", width: 40, angle: 15, topRadius: 2, bottomRadius: 4 } as const;
  doc.presets.box.walls = { front: cut, back: cut };
  const [width, depth] = directDimensions(doc, "front", null);
  expect(width.label).toBe("Cut-out width");
  expect(width.anchor).toEqual([20, -41.75, 24.8]);
  expect(depth.anchor[2]).toBeCloseTo(6.8);
  expect(depth.max).toBe(18);
  expect(depth.axis).toEqual([0, 0, -1]);
  expect(depth.change(7)).toEqual({ walls: { front: { ...cut, depth: 7 }, back: cut } });
  doc.presets.box.scoop = true;
  doc.presets.box.walls.right = cut;
  const [sideWidth, sideDepth] = directDimensions(doc, "right", null);
  const center = (14.2 * 0.72 + 1.25 + 1 - 5) / 2;
  expect(sideDepth.anchor[1]).toBeCloseTo(center);
  expect(sideWidth.anchor[1]).toBeCloseTo(center + 20);
});

test("the cut-out offset handles follow the selected wall and bottom reference", () => {
  const doc = initialProject();
  doc.mode = "box";
  const cut = { kind: "cutout", width: 30, offset: -9, bottomOffset: 4, topRadius: 3, bottomRadius: 4 } as const;
  doc.presets.box.walls = { back: cut };
  const [width, bottom, offset] = directDimensions(doc, "back", null);
  expect(width.anchor).toEqual([-6, 41.75, 24.8]);
  expect(bottom.label).toBe("Bottom offset");
  expect(bottom.anchor[0]).toBe(9);
  expect(bottom.anchor[2]).toBeCloseTo(10.8);
  expect(bottom.axis).toEqual([0, 0, 1]);
  expect(offset.axis[0]).toBe(-1);
  expect(offset.anchor).toEqual([24, 41.75, 24.8]);
  expect(offset.change(8)).toEqual({ walls: { back: { ...cut, offset: 8 } } });
  expect(bottom.change(6)).toEqual({ walls: { back: { ...cut, bottomOffset: 6 } } });
});

test("the pane height handle moves the free edge and preserves the other walls", () => {
  const doc = initialProject();
  doc.mode = "box";
  const p = doc.presets.box;
  const back = { kind: "transparent" as const, width: 19.1 };
  p.walls = { back, left: { ...back, width: 10 } };
  const handle = () => directDimensions(doc, "back", null).find(d => d.label === "Pane height");
  expect(handle()).toBeUndefined();
  p.walls.back = { ...back, paneHeight: 8, fixedEdge: "bottom" };
  const offset = () => directDimensions(doc, "back", null).find(d => d.label === "Vertical offset")!;
  expect(offset().axis).toEqual([0, 0, 1]);
  expect(offset().anchor[2]).toBeCloseTo(6.8);
  expect(offset().max).toBeCloseTo(10);
  expect(handle()!.axis).toEqual([0, 0, 1]);
  expect(handle()!.anchor[2]).toBeCloseTo(14.8);
  p.walls.back.fixedEdge = "top";
  expect(offset().axis).toEqual([0, 0, -1]);
  expect(offset().anchor[2]).toBeCloseTo(24.8);
  expect(offset().change(3)).toEqual({
    walls: { ...p.walls, back: { ...p.walls.back, verticalOffset: 3 } },
  });
  expect(handle()!.axis).toEqual([0, 0, -1]);
  expect(handle()!.anchor[2]).toBeCloseTo(16.8);
  expect(handle()!.change(7)).toEqual({
    walls: { ...p.walls, back: { ...back, paneHeight: 7, fixedEdge: "top" } },
  });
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

test("grip thickness changes the frame and base thickness lifts the opening", () => {
  const doc = initialProject();
  const p = doc.presets.grid;
  const grip = newGridFeature("handle");
  if (grip.kind !== "handle") throw Error();
  p.gridFeatures = [grip];
  const find = (label: string) =>
    directDimensions(doc, grip.id, null).find((d) => d.label === label)!;
  Object.assign(p, find("Thickness").change(6));
  expect(find("Thickness").anchor[0]).toBe(-35);
  expect(find("Base thickness").anchor[2]).toBeCloseTo(8.65);
  Object.assign(p, find("Base thickness").change(0));
  expect(find("Base thickness").anchor[2]).toBeCloseTo(4.65);
  expect(find("Height").anchor[2]).toBeCloseTo(22.65);
  expect(find("Thickness").value).toBe(6);
  p.cols = 1;
  expect(find("Thickness").axis).toEqual([0, 0, 1]);
  expect(find("Thickness").anchor[2]).toBeCloseTo(28.65);
  p.gridFeatures = [{ ...grip, style: "cutout" }, newGridFeature("wall")];
  expect(find("Thickness")).toBeUndefined();
  expect(find("Base thickness")).toBeUndefined();
});

test("linked handles keep their base control but cannot overwrite thickness through the viewport", () => {
  const doc = initialProject();
  const handle = newGridFeature("handle");
  const wall = newGridFeature("wall");
  if (handle.kind !== "handle" || wall.kind !== "wall") throw Error();
  doc.presets.grid.gridFeatures = [handle, wall];
  const find = (label: string) => directDimensions(doc, handle.id, null).find(d => d.label === label);
  expect(find("Thickness")).toBeUndefined();
  expect(find("Base thickness")!.value).toBe(4);
  handle.style = "pull";
  expect(find("Thickness")).toBeUndefined();
  expect(find("Radius")).toBeUndefined();
  handle.matchWallThickness = false;
  expect(find("Thickness")!.value).toBe(4);
  handle.matchWallThickness = true;
  wall.suppressed = true;
  expect(find("Thickness")!.value).toBe(4);
});

test("the Fillet control follows the rounded top edge of each handle style", () => {
  const doc = initialProject();
  const p = doc.presets.grid;
  const handle = newGridFeature("handle");
  if (handle.kind !== "handle") throw Error();
  const control = () => directDimensions(doc, handle.id, null).find(d => d.label === "Fillet");
  for (const style of ["grip", "tee"] as const) {
    p.gridFeatures = [{ ...handle, style }];
    const d = control()!;
    expect(d.value).toBe(1);
    expect(d.axis).toEqual([0, 0, -1]);
    expect(dimensionValue(d, 99)).toBe(1.45);
    Object.assign(p, d.change(0.25));
    expect(control()!.anchor[2]).toBeCloseTo(d.anchor[2] + 0.75);
  }
  p.gridFeatures = [{ ...handle, style: "cutout" }, newGridFeature("wall")];
  expect(control()).toBeUndefined();
});

test("T profile dimensions keep the stem centered under the bar", () => {
  const doc = initialProject();
  const p = doc.presets.grid;
  const grip = newGridFeature("handle");
  if (grip.kind !== "handle") throw Error();
  const tee = { ...grip, style: "tee" as const, offset: 5 };
  p.gridFeatures = [tee];
  const find = (label: string) =>
    directDimensions(doc, tee.id, null).find((d) => d.label === label)!;
  Object.assign(p, find("Bar width").change(40));
  Object.assign(p, find("Stem width").change(10));
  Object.assign(p, find("Bar thickness").change(6));
  expect(find("Bar width").anchor[0]).toBe(25);
  expect(find("Stem width").anchor[0]).toBe(0);
  expect(find("Bar thickness").anchor[0]).toBe(5);
  expect(find("Bar thickness").anchor[2]).toBeCloseTo(28.65);
  expect(find("Stem height").anchor[2]).toBeCloseTo(22.65);
  expect(find("Radius").change(2)).toMatchObject({
    gridFeatures: [{ radius: grip.radius, barRadius: 2 }],
  });
  expect(find("Base thickness")).toBeUndefined();
});

test("round and V profiles expose only their own head dimensions", () => {
  const doc = initialProject();
  const p = doc.presets.grid;
  const handle = newGridFeature("handle");
  if (handle.kind !== "handle") throw Error();
  const find = (label: string) => directDimensions(doc, handle.id, null).find(d => d.label === label);
  for (const style of ["ring", "disc", "vee", "hooks"] as const) {
    p.gridFeatures = [{ ...handle, style }];
    expect(find("Fillet")?.value).toBe(1);
    expect(find("Stem width")?.value).toBe(8);
    expect(!!find("Ring thickness")).toBe(style === "ring");
    expect(!!find("Curl radius")).toBe(style === "hooks");
    expect(!!find("Arc angle")).toBe(style === "hooks");
    if (style === "ring" || style === "disc") {
      Object.assign(p, find("Diameter")!.change(24));
      expect(find("Diameter")?.value).toBe(24);
      expect(find("V width")).toBeUndefined();
    } else {
      Object.assign(p, find("V height")!.change(30));
      expect(find("V height")?.value).toBe(30);
      expect(find("Diameter")).toBeUndefined();
    }
  }
});

test("the Curled V angle follows the tip around the hook without changing radius", () => {
  const doc = initialProject();
  const handle = newGridFeature("handle");
  if (handle.kind !== "handle") throw Error();
  const p = doc.presets.grid;
  p.gridFeatures = [{ ...handle, style: "hooks", curlRadius: 8 }];
  const angle = () => directDimensions(doc, handle.id, null).find(d => d.label === "Arc angle")!;
  const before = angle();
  expect(before.unit).toBe("°");
  expect(before.value).toBe(180);
  const tip = before.anchorAt!(90);
  Object.assign(p, before.change(90));
  expect(angle().anchor).toEqual(tip);
  expect(Math.hypot(tip[0] - before.anchor[0], tip[2] - before.anchor[2]))
    .toBeCloseTo(10 * Math.SQRT2);
  expect(p.gridFeatures[0]).toMatchObject({ arcAngle: 90, curlRadius: 8 });
});

test("handle controls tilt with the bend while the top tab stays horizontal", () => {
  const doc = initialProject();
  const handle = newGridFeature("handle");
  if (handle.kind !== "handle") throw Error();
  const p = doc.presets.grid;
  p.gridFeatures = [{ ...handle, style: "hooks", curveOut: true, curveAngle: 45,
    arcAngle: 160, topTab: true, tabLength: 14 }];
  const find = (label: string) => directDimensions(doc, handle.id, null).find(d => d.label === label)!;
  const angle = find("Bend angle");
  expect(angle.unit).toBe("°");
  const at90 = angle.anchorAt!(90);
  Object.assign(p, angle.change(90));
  expect(find("Bend angle").anchor).toEqual(at90);
  expect(find("Stem height").axis[1]).toBeCloseTo(-1);
  expect(find("Stem height").axis[2]).toBeCloseTo(0);
  expect(find("Arc angle").value).toBe(160);
  const end = find("Tab length").anchor;
  Object.assign(p, find("Tab length").change(19));
  expect(find("Tab length").anchor[1]).toBeCloseTo(end[1] - 5);
  expect(find("Tab thickness")).toBeUndefined();
  p.gridFeatures[0] = { ...p.gridFeatures[0], matchHandleThickness: false };
  const underside = find("Tab thickness");
  expect(underside.axis).toEqual([0, 0, -1]);
  Object.assign(p, find("Tab thickness").change(2.5));
  expect(find("Tab thickness").value).toBe(2.5);
  expect(find("Tab thickness").anchor[2]).toBeCloseTo(underside.anchor[2] + 0.5);
  expect(p.gridFeatures[0]).toMatchObject({ arcAngle: 160, curveAngle: 90, tabLength: 19 });
});

test("curved pull dimensions follow the tip in the side plane", () => {
  const doc = initialProject();
  const handle = newGridFeature("handle");
  if (handle.kind !== "handle") throw Error();
  const p = doc.presets.grid;
  p.gridFeatures = [{ ...handle, style: "pull", side: "right", offset: 3 }];
  const find = (label: string) => directDimensions(doc, handle.id, null).find(d => d.label === label)!;
  const angle = find("Bend angle");
  expect(angle.unit).toBe("°");
  expect(angle.value).toBe(90);
  expect(angle.anchor).toEqual([p.cols * 21 + 16, 3, 36.65]);
  Object.assign(p, angle.change(180));
  expect(find("Bend angle").anchor).toEqual(angle.anchorAt!(180));
  Object.assign(p, find("Bend radius").change(9));
  expect(find("Bend angle").anchor).toEqual([p.cols * 21 + 24, 3, 22.65]);
  expect(find("Straight height").value).toBe(18);
  expect(find("Thickness").value).toBe(4);
  expect(find("Fillet").value).toBe(1);
  expect(find("Base thickness")).toBeUndefined();
});

test("screw handles change the diameter, depth and pitch independently of the magnets", () => {
  const doc = initialProject();
  doc.mode = "box";
  const p = doc.presets.box;
  Object.assign(p, { cols: 1, rows: 1, magnets: true, magnetPitch: 22, screws: true });
  const dimensions = () => directDimensions(doc, "screws", null);
  const [diameter, depth, pitch] = dimensions();
  expect(dimensions().map(d => [d.label, d.value])).toEqual([["Diameter", 3], ["Depth", 6], ["Pitch", 26]]);
  Object.assign(p, diameter.change(4), depth.change(5), pitch.change(22));
  expect(dimensions().map(d => d.anchor)).toEqual([[-9, -11, 0], [-11, -11, 5], [-11, -11, 0]]);
  p.screwCount = 1;
  expect(dimensions().map(d => d.anchor)).toEqual([[2, 0, 0], [0, 0, 5]]);
  p.screwCount = 9;
  expect(dimensions().map(d => d.value)).toEqual([4, 5, 22]);
  expect(directDimensions(doc, "magnets", null).map(d => d.value)).toEqual([6.5, 2.4, 22]);
});

test("foot magnet pitch moves the outer centers and is dormant for a single pocket", () => {
  const doc = initialProject();
  doc.mode = "custom";
  const p = doc.presets.custom;
  Object.assign(p, { cols: 1, rows: 1, magnets: true });
  const pitch = () => directDimensions(doc, "magnets", null).find(d => d.label === "Pitch");
  expect(pitch()).toMatchObject({ value: 26, anchor: [-13, -13, 0], axis: [-0.5, -0.5, 0] });
  Object.assign(p, pitch()!.change(21.5));
  expect(pitch()!.anchor).toEqual([-10.75, -10.75, 0]);
  p.magnetCount = 1;
  expect(pitch()).toBeUndefined();
  p.magnetCount = 9;
  expect(pitch()!.value).toBe(21.5);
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

test("removable face controls follow the slope before lettering is added", () => {
  const doc = initialProject();
  doc.mode = "box";
  const p = doc.presets.box;
  Object.assign(p, { label: true, labelStyle: "removable" });
  const controls = () => directDimensions(doc, "label", null);
  const [angle, height] = controls();
  expect(angle).toMatchObject({ label: "Face angle", value: 45, unit: "°" });
  expect(height).toMatchObject({ label: "Face height", value: 8, unit: "mm" });
  const predicted = angle.anchorAt!(60);
  Object.assign(p, angle.change(60));
  expect(controls()[0].anchor).toEqual(predicted);
  expect(controls()[1].axis[1]).toBeCloseTo(-0.5);
  expect(controls()[1].axis[2]).toBeCloseTo(-Math.sqrt(3) / 2);
  Object.assign(p, height.change(10));
  expect(controls()[1].value).toBe(10);
  p.labelStyle = "fixed";
  expect(controls()).toHaveLength(0);
});
