import { beforeAll, expect, test } from "bun:test";
import init from "manifold-3d";
import { boxMagnetPocket, boxScrewHoles, initialProject, magnetPatternNames, type Params } from "../src/model";
import {
  changeMountLayout,
  hardwareDefaults,
  hardwareLayout,
  activeFloor,
  screwSizes,
} from "../src/gridHardware";
import { directDimensions } from "../src/directDimensions";
import { createFeaturePicker, featureHighlight } from "../src/featureHighlight";
import { modelFile } from "../src/modelFile";
import { parseModel } from "../src/importModel";
import { previewBuilder } from "../src/preview";
import {
  addGridFeature,
  gridFeatureList,
  gridJunctions,
  gridOffset,
  noOffset,
  newGridFeature,
  copyGridFeature,
  setGridFeature,
  handleFit,
  gridSides,
  type GridFeature,
} from "../src/gridFeatures";

let preview: ReturnType<typeof previewBuilder>;
beforeAll(async () => {
  const api = await init();
  api.setup();
  preview = previewBuilder(api);
});

function grid(features: GridFeature[] = []): Params {
  return { ...initialProject().presets.grid, gridFeatures: features };
}

test("feature copies keep distinct identities and only enable one version per location", () => {
  for (const kind of ["wall", "floor"] as const) {
    const original = newGridFeature(kind);
    const copy = copyGridFeature([original], original);
    expect(copy.id).not.toBe(original.id);
    expect(copy.suppressed).toBe(true);
    const features = setGridFeature([original], copy);
    const switched = setGridFeature(features, { ...copy, suppressed: false });
    expect(switched.map((f) => !!f.suppressed)).toEqual([true, false]);
    expect(features.map((f) => !!f.suppressed)).toEqual([false, true]);
  }
  const front = newGridFeature("handle");
  const rear = copyGridFeature([front], front);
  expect(rear).toMatchObject({
    kind: "handle",
    side: "back",
    suppressed: false,
  });
  const all = [front, rear];
  for (let i = 0; i < 2; i++) all.push(copyGridFeature(all, front));
  expect(copyGridFeature(all, front).suppressed).toBe(true);
});

test("old grids, suppressed features and empty lists produce the same open sockets", () => {
  const base = preview(initialProject().presets.grid, "grid");
  const p = grid();
  expect(preview(p, "grid").volume).toBeCloseTo(base.volume, 5);
  p.gridFeatures = [
    newGridFeature("floor"),
    newGridFeature("wall"),
    newGridFeature("handle"),
  ].map((f) => ({ ...f, suppressed: true }));
  expect(preview(p, "grid").volume).toBeCloseTo(base.volume, 5);
});

test("minimal filament thins each rail, follows grid size and restores the original offset fill", () => {
  const doc = initialProject(), p = doc.presets.grid;
  const plain = preview(p, "grid");
  const slim = newGridFeature("minimal-filament");
  p.gridFeatures = [slim];
  const mesh = preview(p, "grid");
  expect(mesh.bounds).toEqual(plain.bounds);
  expect(mesh.volume).toBeLessThan(plain.volume * 0.6);
  expect(gridJunctions(p)).toHaveLength(8);
  expect(featureHighlight(doc, mesh, slim.id).positions.length).toBeGreaterThan(0);
  const pick = createFeaturePicker(doc, mesh);
  const corner = 4 - 2.6 / Math.SQRT2;
  expect(pick([21 + corner, corner, 1], 0)).toBe(slim.id);
  expect(pick([21 + corner + 0.3, corner, 1], 0)).toBe("base");
  expect(pick([0, 0.8, 1], 0)).toBe(slim.id);
  expect(pick([0, 0, 4.65], 0)).toBe("base");
  p.cols = 1;
  expect(gridJunctions(p)).toEqual([[0, 1], [1, 1]]);
  p.rows = 1;
  expect(gridJunctions(p)).toEqual([]);
  expect(preview(p, "grid").volume).toBeLessThan(plain.volume / 6);
  p.offsets.left = 12;
  expect(gridOffset(p).fill).toBe("edge");
  const light = preview(p, "grid");
  p.gridFeatures = [{ ...slim, suppressed: true }];
  expect(gridOffset(p).fill).toBe("solid");
  const restored = preview(p, "grid");
  expect(restored.bounds).toEqual(light.bounds);
  expect(restored.volume).toBeGreaterThan(light.volume);
  p.gridFeatures = [];
  expect(preview(p, "grid").volume).toBeCloseTo(restored.volume, 5);
});

test("rail thickness updates the socket pattern and survives save, suppression and reactivation", () => {
  const doc = initialProject(), p = doc.presets.grid;
  const slim = newGridFeature("minimal-filament");
  if (slim.kind !== "minimal-filament") throw Error("Expected minimal filament");
  expect(slim.thickness).toBe(0.8);
  const volume = (thickness?: number) => {
    p.gridFeatures = [{ ...slim, thickness }];
    return preview(p, "grid").volume;
  };
  const legacy = volume();
  expect(volume(0.4)).toBeLessThan(legacy);
  expect(volume(0.8)).toBeCloseTo(legacy, 5);
  expect(volume(1.6)).toBeGreaterThan(volume(1.2));
  const selected = volume(1.2);
  expect(selected).toBeGreaterThan(legacy);
  const file = modelFile("Thin rails", doc);
  const saved = parseModel(JSON.stringify(file)).project.presets.grid;
  expect(saved.gridFeatures).toEqual([{ ...slim, thickness: 1.2 }]);
  saved.gridFeatures![0].suppressed = true;
  expect(preview(saved, "grid").volume).toBeGreaterThan(selected);
  saved.gridFeatures![0].suppressed = false;
  expect(preview(saved, "grid").volume).toBeCloseTo(selected, 5);
  for (const thickness of [0, 1.8]) {
    file.project.presets.grid.gridFeatures = [{ ...slim, thickness }];
    expect(() => parseModel(JSON.stringify(file))).toThrow();
  }
});

test("the floor keeps the diamond openings clear without losing the socket centers", () => {
  function floorVolume(cols: number, slim: boolean) {
    const p = grid(slim ? [newGridFeature("minimal-filament")] : []);
    p.cols = cols;
    const open = preview(p, "grid");
    p.gridFeatures!.push(newGridFeature("floor"));
    return preview(p, "grid").volume - open.volume;
  }
  // A 1×2 strip has two half openings. A 3×2 grid has two full and six half.
  const one = floorVolume(1, false) - floorVolume(1, true);
  expect(one).toBeGreaterThan(0);
  expect(floorVolume(3, false) - floorVolume(3, true)).toBeCloseTo(5 * one, 4);
});

test("a floor follows asymmetric offsets, color, thickness and edge-only fill", () => {
  const p = grid();
  p.offsets = { front: 11, back: 5, left: 6, right: 2 };
  p.fill = "edge";
  const floor = {
    id: "f",
    kind: "floor",
    includeOffsets: false,
    thickness: 2,
    color: "#345678",
    chamfer: 0,
  } as const;
  const open = preview(p, "grid");
  p.gridFeatures = [floor];
  const inner = preview(p, "grid");
  expect(inner.bounds[0][2]).toBe(0);
  expect(inner.bounds[1][2]).toBeCloseTo(6.65, 5);
  expect(inner.coloredParts?.[0].color).toBe(floor.color);
  expect(inner.volume).toBeGreaterThan(open.volume);
  p.gridFeatures = [{ ...floor, includeOffsets: true }];
  const full = preview(p, "grid");
  expect(full.volume - inner.volume).toBeCloseTo(2 * (134 * 100 - 126 * 84), 4);
  p.gridFeatures = [{ ...floor, includeOffsets: true, chamfer: 1 }];
  expect(preview(p, "grid").volume).toBeLessThan(full.volume);
});

test("walls add clearance outside the grid on each selected side", () => {
  const p = grid();
  p.offsets = { front: 11, back: 5, left: 6, right: 2 };
  const base = preview(p, "grid");
  for (let mask = 1; mask < 16; mask++) {
    const sides = gridSides.filter((_, i) => mask & (1 << i));
    p.gridFeatures = [
      { id: "w", kind: "wall", height: 20, thickness: 2, radius: 5, sides },
    ];
    const tray = preview(p, "grid");
    expect(tray.volume).toBeGreaterThan(base.volume);
    expect(tray.bounds).toEqual([
      [
        -69 - (sides.includes("left") ? 2 : 0),
        -53 - (sides.includes("front") ? 2 : 0),
        0,
      ],
      [
        65 + (sides.includes("right") ? 2 : 0),
        47 + (sides.includes("back") ? 2 : 0),
        24.65,
      ],
    ]);
  }
});

test("box-fitting adds a 14 mm section at every cell center and keeps the seams open", () => {
  const bottom = newGridFeature("stackable-bottom");
  if (bottom.kind !== "stackable-bottom") throw Error();
  expect(bottom.style).toBe("box-fitting");
  for (const [cols, rows] of [[1, 1], [1, 3], [3, 2]]) {
    const p = { ...grid([bottom]), cols, rows };
    const fitted = preview(p, "grid");
    const only = preview({ ...p, gridFeatures: [{ ...bottom, style: "corners-only" }] }, "grid");
    const full = preview({ ...p, gridFeatures: [{ ...bottom, style: "full-edges" }] }, "grid");
    expect(fitted.bounds[0][2]).toBe(0);
    expect(fitted.bounds[1][2]).toBeCloseTo(9.4);
    expect(full.volume).toBeGreaterThan(fitted.volume);
    // At Z = 0 the rail spans 3.2 to 5.6 mm from the cell edge.
    const bed = new Set<string>();
    for (let i = 0; i < fitted.vertices.length; i += 3) {
      const [x, y, z] = fitted.vertices.slice(i, i + 3);
      if (Math.abs(z) < 0.001) bed.add([x, y].map(n => n.toFixed(1)).join(","));
    }
    for (const sign of [-1, 1]) {
      for (let i = 0; i < cols; i++) {
        const x = (i - (cols - 1) / 2) * 42;
        const y = sign * (rows * 21 - 3.2);
        for (const end of [x - 7, x + 7]) expect(bed.has(end.toFixed(1) + "," + y.toFixed(1))).toBe(true);
      }
      for (let j = 0; j < rows; j++) {
        const x = sign * (cols * 21 - 3.2);
        const y = (j - (rows - 1) / 2) * 42;
        for (const end of [y - 7, y + 7]) expect(bed.has(x.toFixed(1) + "," + end.toFixed(1))).toBe(true);
      }
    }
    // Trapezoidal area of the two bevels and the straight waist.
    const area = 0.8 * 2.8 + 1.8 * 3.2 + 2.15 * (3.2 + 5.35) / 2;
    expect(fitted.volume - only.volume).toBeCloseTo(2 * (cols + rows) * 14 * area, 4);
  }
});

test("box-fitting lengths join the corners at 18 mm and preserve every interior seam", () => {
  const bottom = newGridFeature("stackable-bottom");
  if (bottom.kind !== "stackable-bottom") throw Error();
  const area = 0.8 * 2.8 + 1.8 * 3.2 + 2.15 * (3.2 + 5.35) / 2;
  for (const [cols, rows] of [[1, 1], [1, 3], [3, 2]]) {
    const p = { ...grid(), cols, rows };
    const full = preview({ ...p, gridFeatures: [{ ...bottom, style: "full-edges" }] }, "grid");
    for (const sectionLength of [2, 10.5, 17.9, 18, 26, 32]) {
      const mesh = preview({ ...p, gridFeatures: [{ ...bottom, sectionLength }] }, "grid");
      const seams = 2 * (cols + rows - 2) * (42 - sectionLength);
      const endGaps = 4 * Math.max(0, 18 - sectionLength);
      expect(full.volume - mesh.volume).toBeCloseTo((seams + endGaps) * area, 4);
    }
  }
});

test("holder reach follows each wall, adapts to resizing and stays independent of bottom sections", () => {
  const doc = initialProject();
  const p = doc.presets.grid;
  const wall = newGridFeature("wall");
  const bottom = newGridFeature("stackable-bottom");
  if (wall.kind !== "wall" || bottom.kind !== "stackable-bottom") throw Error();
  wall.cornerLayerHolder = true;
  p.gridFeatures = [wall, bottom];
  const dimensions = () => directDimensions(doc, wall.id, null);
  expect(dimensions().find(d => d.label === "Corner reach")?.value).toBe(12);
  wall.holderHeight = 16;
  wall.holderReach = { front: 25, back: 12, left: 10, right: 19 };
  bottom.sectionLength = 26;
  const mesh = preview(p, "grid");
  expect(mesh.bounds[1][2]).toBeCloseTo(49.4);
  const pick = createFeaturePicker(doc, mesh);
  expect(pick([-40, -43, 48], 0)).toBe(wall.id);
  expect(pick([-40, 43, 48], 0)).toBe("base");
  expect(pick([64, -25, 48], 0)).toBe(wall.id);
  expect(pick([-64, -25, 48], 0)).toBe("base");
  expect(pick([12, -38, 0], 0)).toBe(bottom.id);
  expect(pick([20, -38, 0], 0)).toBe("base");
  expect(dimensions().find(d => d.label === "Holder height")?.value).toBe(16);
  const front = dimensions().find(d => d.label === "Front reach")!;
  expect(front.change(16)).toMatchObject({
    gridFeatures: [{ ...wall, holderReach: { ...wall.holderReach, front: 16 } }, bottom],
  });
  const [length] = directDimensions(doc, bottom.id, null);
  expect(length.change(11)).toMatchObject({ gridFeatures: [wall, { ...bottom, sectionLength: 11 }] });
  expect(parseModel(JSON.stringify(modelFile("Layers", doc))).project.presets.grid).toEqual(p);
  p.cols = 1;
  expect(dimensions().find(d => d.label === "Front reach")?.value).toBe(20.5);
  expect(wall.holderReach.front).toBe(25);
  bottom.style = "corners-only";
  expect(directDimensions(doc, bottom.id, null)).toEqual([]);
});

test("the stackable wall trims the grid perimeter without lifting its cells", () => {
  const doc = initialProject();
  const p = doc.presets.grid;
  const wall = newGridFeature("wall");
  if (wall.kind !== "wall") throw Error();
  const bottom = newGridFeature("stackable-bottom");
  const stacked = { ...wall, stackable: true, holderFit: "wall" as const, cornerLayerHolder: true };
  p.gridFeatures = setGridFeature([wall, bottom], stacked);
  expect(p.gridFeatures[1].suppressed).toBe(true);
  const mesh = preview(p, "grid");
  expect(mesh.bounds[1][2]).toBeCloseTo(38.45);
  const pick = createFeaturePicker(doc, mesh);
  expect(pick([63, 0, 1], 0)).toBe(wall.id);
  expect(pick([0, 0, 0], 0)).toBe("base");
  expect(parseModel(JSON.stringify(modelFile("Wall stack", doc))).project.presets.grid).toEqual(p);
  expect(setGridFeature(p.gridFeatures, bottom)[0]).toMatchObject({ stackable: false, holderFit: "wall" });
  p.gridFeatures = [{ ...stacked, cornerLayerHolder: false }];
  expect(preview(p, "grid").bounds[1][2]).toBeCloseTo(28.65);
  p.gridFeatures = [{ ...stacked, suppressed: true }];
  expect(preview(p, "grid").bounds[1][2]).toBeCloseTo(4.65);
});

test("flat grid holders open the tapered lip without changing the outside envelope", () => {
  const doc = initialProject();
  const p = doc.presets.grid;
  const wall = newGridFeature("wall");
  if (wall.kind !== "wall") throw Error();
  wall.cornerLayerHolder = true;
  p.gridFeatures = [wall];
  const tapered = preview(p, "grid");
  wall.holderFit = "flat";
  const flat = preview(p, "grid");
  expect(flat.bounds).toEqual(tapered.bounds);
  expect(flat.volume).toBeLessThan(tapered.volume);
  expect(parseModel(JSON.stringify(modelFile("Flat holders", doc))).project.presets.grid).toEqual(p);
});

test("corner holders require adjacent walls and follow asymmetric offsets", () => {
  const wall = newGridFeature("wall");
  if (wall.kind !== "wall") throw Error();
  const p = grid();
  p.offsets = { left: 8, right: 0, front: 2, back: 5 };
  for (const sides of [["front"], ["left", "right"], ["front", "left"], gridSides] as const) {
    const rim = { ...wall, sides: [...sides] };
    const plain = preview({ ...p, gridFeatures: [rim] }, "grid");
    const raised = preview({ ...p, gridFeatures: [{ ...rim, cornerLayerHolder: true }] }, "grid");
    const count = sides.length === 4 ? 4 : sides[0] === "front" && sides.length === 2 ? 1 : 0;
    expect(raised.bounds[1][2]).toBeCloseTo(28.65 + (count ? 9.8 : 0));
    if (!count) expect(raised.volume).toBeCloseTo(plain.volume, 5);
    else {
      const xs = raised.vertices.filter((_, i, a) => i % 3 === 0 && a[i + 2] > 38);
      expect(Math.min(...xs)).toBeCloseTo(-73.4);
      expect(Math.max(...xs)).toBeCloseTo(count === 4 ? 65.4 : -59);
    }
  }
});

test("stacking features round-trip, pick independently, and share the floor datum with printed pads", () => {
  const doc = initialProject();
  const p = doc.presets.grid;
  const wall = newGridFeature("wall");
  const bottom = newGridFeature("stackable-bottom");
  if (wall.kind !== "wall" || bottom.kind !== "stackable-bottom") throw Error();
  wall.cornerLayerHolder = true;
  const floor = newGridFeature("floor");
  const pads = { id: "p", ...hardwareDefaults.feet, style: "printed" } as const;
  p.gridFeatures = [wall, floor, pads, bottom];
  const mesh = preview(p, "grid");
  const pick = createFeaturePicker(doc, mesh);
  expect(pick([0, -38, 0], 0)).toBe(bottom.id);
  expect(pick([58, 38, 41], 0)).toBe(wall.id);
  expect(pick([0, 0, 4.75], 0)).toBe(floor.id);
  expect(directDimensions(doc, "base", mesh)[0].anchor[2]).toBeCloseTo(11);
  expect(mesh.bounds[1][2]).toBeCloseTo(44.8);
  const padZ = mesh.coloredParts![0].vertices.filter((_, i) => i % 3 === 2);
  expect(Math.min(...padZ)).toBeCloseTo(2.75);
  expect(parseModel(JSON.stringify(modelFile("Layers", doc))).project.presets.grid).toEqual(p);
  bottom.suppressed = true;
  expect(preview(p, "grid").bounds[1][2]).toBeCloseTo(42.05);
});

test("grips adapt to smaller grids, and finger openings follow their supporting wall", () => {
  const wall = {
    id: "w",
    kind: "wall" as const,
    sides: gridSides,
    height: 24,
    thickness: 2.4,
    radius: 5,
  };
  const p = grid([wall]);
  const plain = preview(p, "grid");
  for (const side of gridSides) {
    const grip = {
      id: "g",
      kind: "handle",
      side,
      width: 58,
      height: 18,
      style: "grip",
      radius: 7,
      offset: 8,
    } as const;
    p.gridFeatures = [grip, wall];
    expect(preview(p, "grid").volume).toBeGreaterThan(plain.volume);
    const opening = { ...grip, style: "cutout" } as const;
    p.gridFeatures = [opening, wall];
    expect(preview(p, "grid").volume).toBeLessThan(plain.volume);
    expect(handleFit(p, opening).height).toBe(16);
    const small = { ...p, cols: 1, rows: 1 };
    expect(handleFit(small, grip)).toMatchObject({ width: 25.4, offset: 0 });
    expect(handleFit(p, grip).width).toBe(58);
    p.gridFeatures = [opening, { ...wall, suppressed: true }];
    expect(handleFit(p, opening).issue).toContain("12 mm");
    expect(preview(p, "grid").volume).toBeCloseTo(
      preview(grid(), "grid").volume,
      5,
    );
  }
});

test("handle fillets soften the grip and T bar independently of the outline radius", () => {
  const handle = newGridFeature("handle");
  if (handle.kind !== "handle") throw Error();
  for (const style of ["grip", "tee"] as const) {
    const f = { ...handle, style };
    const p = grid([f]);
    expect(handleFit(p, f).fillet).toBe(1);
    const rounded = preview(p, "grid");
    const legacy = { ...f, fillet: undefined };
    const plain = preview(grid([legacy]), "grid");
    rounded.bounds.flat().forEach((value, i) =>
      expect(value).toBeCloseTo(plain.bounds.flat()[i], 5),
    );
    expect(rounded.volume).toBeLessThan(plain.volume);
    expect(handleFit(p, f).radius).toBe(handleFit(p, legacy).radius);
    expect(handleFit(p, legacy).fillet).toBe(0);
    expect(preview(grid([{ ...f, fillet: 0 }]), "grid").volume).toBeCloseTo(plain.volume, 5);
    const thin = { ...f, thickness: 0.8, barRadius: 0 };
    expect(handleFit(p, thin).fillet).toBeCloseTo(0.35);
    expect(preview(grid([thin]), "grid").volume).toBeGreaterThan(0);
  }
  const wall = newGridFeature("wall");
  const opening = { ...handle, style: "cutout" as const };
  expect(handleFit(grid([wall]), opening).fillet).toBe(0);
});

test("the O ring has a clear opening and shares its outer diameter with the solid O", () => {
  const handle = newGridFeature("handle");
  if (handle.kind !== "handle") throw Error();
  const ring = { ...handle, style: "ring" as const, diameter: 30, thickness: 4, fillet: 0 };
  const hollow = preview(grid([ring]), "grid");
  const solid = preview(grid([{ ...ring, style: "disc" }]), "grid");
  expect(solid.bounds[1][2]).toBeCloseTo(52.65);
  expect(hollow.bounds[1][2]).toBeCloseTo(52.65);
  // The preview uses a 64-sided circle with an 11 mm inside radius.
  const removed = 32 * 11 ** 2 * Math.sin(Math.PI / 32) * 3;
  expect(solid.volume - hollow.volume).toBeCloseTo(removed, 3);
  expect(handleFit(grid(), { ...ring, diameter: 8 }).border).toBe(2);
});

test("the triangle and curled V fit small grids and retain independent sizes", () => {
  const handle = newGridFeature("handle");
  if (handle.kind !== "handle") throw Error();
  for (const style of ["vee", "hooks"] as const) {
    const f = { ...handle, style, vWidth: 40, vHeight: 18, hookWidth: 60, hookHeight: 28 };
    const p = grid([f]);
    const model = preview(p, "grid");
    const fit = handleFit(p, f);
    expect(fit.width).toBe(style === "hooks" ? 60 : 40);
    expect(model.bounds[1][2]).toBeCloseTo(style === "hooks" ? 50.65 : 40.65, 1);
    p.cols = 1;
    expect(handleFit(p, f).width).toBe(33.4);
    expect(preview(p, "grid").volume).toBeGreaterThan(0);
    if (style === "hooks") {
      expect(handleFit(p, f).curlRadius).toBeCloseTo(3.85);
      p.cols = 3;
      f.curlRadius = 6;
      expect(preview(p, "grid").volume).not.toBeCloseTo(model.volume, 1);
    }
  }
});

test("Curled V measures the sweep from the tangent and keeps older hook tips in place", () => {
  const handle = newGridFeature("handle");
  if (handle.kind !== "handle") throw Error();
  const f = { ...handle, style: "hooks" as const };
  const p = grid([f]);
  const hook = handleFit(p, f).hook!;
  expect(hook.angle).toBe(180);
  const original = handleFit(p, { ...f, arcAngle: undefined }).hook!;
  expect(original.turn).toBeCloseTo(-Math.PI / 9, 8);
  const volume = (arcAngle: number) => preview(grid([{ ...f, arcAngle }]), "grid").volume;
  expect(volume(0)).toBeLessThan(volume(90));
  expect(volume(90)).toBeLessThan(volume(180));
  const long = handleFit(p, { ...f, hookHeight: 40, arcAngle: 270 }).hook!;
  expect(long.tangent - long.turn).toBeCloseTo(1.5 * Math.PI);
  expect(long.bend).toBe(hook.bend);
  const limited = handleFit(p, { ...f, arcAngle: 360 });
  expect(limited.clipped).toBe(true);
  expect(limited.hook!.angle).toBe(hook.maxAngle);
  expect(volume(360)).toBeCloseTo(volume(hook.maxAngle), 5);
});

test("each handle can bend outward, add a horizontal tab or restore its straight profile", () => {
  const handle = newGridFeature("handle");
  if (handle.kind !== "handle") throw Error();
  for (const style of ["grip", "tee", "vee", "hooks", "ring", "disc", "pull", "cutout"] as const) {
    const f = { ...handle, style, height: 14, curveOut: false, bendRadius: 9, curveAngle: 45 };
    const wall = style === "cutout" ? [newGridFeature("wall")] : [];
    const original = preview(grid([f, ...wall]), "grid");
    const bent = { ...f, curveOut: true };
    const curved = preview(grid([bent, ...wall]), "grid");
    if (style === "cutout") {
      // Only the bend projects beyond the wall. The opening stays in place.
      expect(original.bounds[0][1] - curved.bounds[0][1]).toBeCloseTo(9 * (1 - Math.SQRT1_2));
    } else expect(curved.bounds[0][1]).toBeLessThan(original.bounds[0][1] - 3);
    for (const base of [f, bent]) {
      const tabbed = { ...base, topTab: true, tabLength: 16, tabThickness: 3, matchHandleThickness: false };
      const p = grid([tabbed, ...wall]);
      const tab = handleFit(p, tabbed).tab!;
      expect(tab.centers.length).toBe(style === "hooks" ? 2 : 1);
      const model = preview(p, "grid");
      expect(model.bounds[0][1]).toBeCloseTo(-p.rows * 21 - tab.outer, 1);
      const bare = base === f ? original : curved;
      expect(model.bounds[1][2]).toBeCloseTo(bare.bounds[1][2], 1);
      expect(model.bounds[1][2]).toBeCloseTo(4.65 + tab.high, 1);
      expect(model.volume).toBeGreaterThan(base === f ? original.volume : curved.volume);
    }
    const zero = { ...bent, curveAngle: 0, bendAngle: 0 };
    expect(preview(grid([zero, ...wall]), "grid").volume).toBeCloseTo(original.volume, 4);
  }
}, 20000);

test("flush tabs stay within the height of short curls, low bends and wall slots", () => {
  const handle = newGridFeature("handle");
  if (handle.kind !== "handle") throw Error();
  const manual = { ...handle, matchHandleThickness: false, tabThickness: 12 };
  for (const f of [
    { ...manual, style: "hooks" as const, arcAngle: 25, curveOut: true, curveAngle: 35 },
    { ...manual, style: "pull" as const, bendAngle: 45 },
    { ...manual, style: "tee" as const, height: 4, curveOut: true, bendRadius: 1, curveAngle: 90 },
    { ...manual, style: "cutout" as const },
  ]) {
    const walls = f.style === "cutout" ? [newGridFeature("wall")] : [];
    const bare = preview(grid([f, ...walls]), "grid");
    const tabbed = { ...f, topTab: true };
    const p = grid([tabbed, ...walls]);
    const fit = handleFit(p, tabbed);
    const model = preview(p, "grid");
    expect(model.bounds[1][2]).toBeCloseTo(bare.bounds[1][2], 1);
    expect(model.bounds[0][2]).toBeCloseTo(0);
    if (f.style === "tee") expect(fit.tab?.thickness).toBe(8.65);
    if (f.style === "cutout") expect(fit.tab?.low).toBe(fit.openingBottom + fit.height);
  }
});

test("curved pull follows the selected edge and measures projection through the bend", () => {
  const handle = newGridFeature("handle");
  if (handle.kind !== "handle") throw Error();
  for (const side of gridSides) {
    const pull = { ...handle, style: "pull" as const, side };
    const p = grid([pull]);
    const fit = handleFit(p, pull);
    expect(fit).toMatchObject({ width: 58, fillet: 1, bendRadius: 12, outerTop: 34 });
    const axis = side === "left" || side === "right" ? 0 : 1;
    const sign = side === "left" || side === "front" ? -1 : 1;
    const extent = (axis ? p.rows : p.cols) * 21;
    const model = preview(p, "grid");
    expect(model.bounds[sign > 0 ? 1 : 0][axis]).toBeCloseTo(sign * (extent + 18), 1);
    expect(model.bounds[1][2]).toBeCloseTo(38.65, 1);
    const full = handleFit(p, { ...pull, bendAngle: 180 });
    expect(full.depthOut).toBeCloseTo(32);
    expect(full.outerTop).toBe(fit.outerTop);
    const partial = { ...pull, bendAngle: 45 };
    const short = preview(grid([partial]), "grid");
    expect(short.bounds[1][2]).toBeCloseTo(4.65 + 18 + 14 / Math.SQRT2 + 2, 1);
    expect(short.volume).toBeLessThan(model.volume);
  }
});

test("new handles follow the selected wall and restore manual thickness without it", () => {
  const handle = newGridFeature("handle");
  const wall = newGridFeature("wall");
  if (handle.kind !== "handle" || wall.kind !== "wall") throw Error();
  expect(handle.matchWallThickness).toBe(true);
  wall.sides = ["front"];
  handle.thickness = 5;
  const p = grid([handle, wall]);
  expect(handleFit(p, handle)).toMatchObject({ border: 2.4, outerWidth: 62.8, baseThickness: 4 });
  const thin = preview(p, "grid");
  wall.thickness = 3.6;
  expect(preview(p, "grid").bounds[1][2] - thin.bounds[1][2]).toBeCloseTo(1.2);
  for (const style of ["grip", "pull", "tee", "ring", "vee", "hooks"] as const) {
    const f = { ...handle, style, curveOut: true, topTab: true };
    expect(handleFit(p, f).border).toBe(3.6);
    expect(handleFit(p, f).tab?.thickness).toBe(3.6);
    expect(handleFit(p, { ...f, side: "back" }).border).toBe(5);
    expect(handleFit(p, { ...f, matchWallThickness: false }).border).toBe(5);
    expect(handleFit(p, { ...f, matchWallThickness: undefined }).border).toBe(5);
  }
  wall.suppressed = true;
  expect(handleFit(p, handle).border).toBe(5);
  wall.suppressed = false;
  wall.thickness = 12;
  expect(handleFit(p, { ...handle, style: "ring", diameter: 10 })).toMatchObject({
    border: 3, wallThickness: 12, clipped: true,
  });
});

test("top tabs follow the fitted thickness and stop at rounded corner tangencies", () => {
  const handle = newGridFeature("handle");
  if (handle.kind !== "handle") throw Error();
  const grip = { ...handle, topTab: true, thickness: 5, radius: 2, tabThickness: 2.8 };
  const p = grid([grip]);
  // Outside width is 68 mm. The two outside corners each take 3 mm.
  expect(handleFit(p, grip).tab).toMatchObject({ matched: true, thickness: 5, width: 62 });
  const manual = { ...grip, matchHandleThickness: false };
  expect(handleFit(p, manual).tab?.thickness).toBe(2.8);
  expect(handleFit(p, { ...grip, matchHandleThickness: undefined }).tab?.thickness).toBe(2.8);
  expect(handleFit(p, { ...grip, radius: 7, curveOut: true }).tab?.width).toBe(58);
  const tee = { ...grip, style: "tee" as const, width: 38 };
  expect(handleFit(p, { ...tee, barRadius: 2 }).tab?.width).toBe(34);
  expect(handleFit(p, { ...tee, barRadius: 0 }).tab?.width).toBe(38);
  expect(handleFit(p, { ...grip, style: "vee", vWidth: 42 }).tab?.width).toBe(37);
  expect(handleFit(p, { ...grip, style: "pull", fillet: 1.5 }).tab?.width).toBe(55);
  const ring = handleFit(p, { ...grip, style: "ring", diameter: 10 });
  expect(ring.tab?.thickness).toBe(3);
  const wall = newGridFeature("wall");
  if (wall.kind !== "wall") throw Error();
  p.gridFeatures = [wall, grip];
  for (const style of ["grip", "disc", "cutout"] as const)
    expect(handleFit(p, { ...grip, style }).tab?.thickness).toBe(wall.thickness);
  expect(handleFit(p, manual).tab?.thickness).toBe(2.8);
  wall.thickness = 3.2;
  expect(handleFit(p, grip).tab?.thickness).toBe(3.2);
  expect(handleFit(p, { ...grip, matchWallThickness: false }).tab?.thickness).toBe(5);
});

test("the grip frame and material below the opening size independently", () => {
  const grip = newGridFeature("handle");
  if (grip.kind !== "handle") throw Error();
  grip.fillet = 0;
  const p = grid([grip]);
  const original = preview(p, "grid");
  expect(original.bounds[1][2]).toBeCloseTo(30.65);
  const legacy = { ...grip, thickness: undefined, baseThickness: undefined };
  expect(handleFit(p, legacy)).toEqual(handleFit(p, grip));

  grip.thickness = 6.5;
  grip.matchWallThickness = false;
  expect(handleFit(p, grip)).toMatchObject({
    width: 58, height: 18, openingBottom: 4, outerWidth: 71,
  });
  const thick = preview(p, "grid");
  expect(thick.bounds[1][2]).toBeCloseTo(33.15);
  grip.baseThickness = 2;
  const lower = preview(p, "grid");
  expect(lower.bounds[1][2]).toBeCloseTo(31.15);
  expect(thick.volume - lower.volume).toBeCloseTo(71 * 3 * 2, 4);

  p.cols = 1;
  p.gridFeatures!.push(newGridFeature("wall"));
  expect(handleFit(p, grip)).toMatchObject({
    width: 20.4, offset: 0, openingBottom: 26,
  });
  expect(preview(p, "grid").bounds[1][2]).toBeCloseTo(55.15);
  expect(handleFit(p, { ...grip, style: "cutout" })).toMatchObject({
    width: 25.4, height: 16, openingBottom: 4,
  });
});

test("T handles have one centered stem and a bar fitted to each grid edge", () => {
  const grip = newGridFeature("handle");
  if (grip.kind !== "handle") throw Error();
  const tee = {
    ...grip, style: "tee" as const, width: 40, height: 15, offset: 7,
    stemWidth: 10, thickness: 5, matchWallThickness: false, barRadius: 0, baseThickness: 9, fillet: 0,
  };
  const plain = preview(grid(), "grid");
  for (const side of gridSides) {
    const p = grid([{ ...tee, side }]);
    const model = preview(p, "grid");
    expect(model.volume - plain.volume).toBeCloseTo((10 * 19.65 + 40 * 5) * 3, 4);
    expect(model.bounds[1][2]).toBeCloseTo(24.65);
  }
  const p = { ...grid(), cols: 1 };
  expect(handleFit(p, { ...tee, stemWidth: 35 })).toMatchObject({
    width: 33.4, stemWidth: 29.4, offset: 0, clipped: true,
  });
  const wall = newGridFeature("wall");
  p.gridFeatures = [wall];
  const tray = preview(p, "grid");
  p.gridFeatures.push(tee);
  const raised = preview(p, "grid");
  expect(raised.bounds[1][2]).toBeCloseTo(48.65);
  expect(raised.volume - tray.volume).toBeCloseTo((10 * 15 + 33.4 * 5) * 2.4, 4);
});

test("floor openings follow front-left cell coordinates across grid resizes", () => {
  const p = grid();
  const floor = {
    id: "f",
    kind: "floor",
    thickness: 1.6,
    includeOffsets: false,
    chamfer: 0.6,
    color: "#397a78",
  } as const;
  const volume = (features: GridFeature[]) =>
    preview({ ...p, gridFeatures: features }, "grid").volume;
  const delta = () =>
    volume([floor]) -
    volume([
      {
        ...floor,
        openCells: [
          [1, 0],
          [2, 1],
        ],
      },
    ]);
  const both = delta();
  expect(both).toBeGreaterThan(0);
  p.cols = 2;
  expect(delta()).toBeCloseTo(both / 2, 4);
  p.cols = 1;
  expect(delta()).toBeCloseTo(0, 4);
  p.cols = 3;
  expect(delta()).toBeCloseTo(both, 4);
});

test("adding hardware supplies one editable floor and preserves thicker or partially open floors", () => {
  const p = grid();
  p.gridFeatures = addGridFeature(p, newGridFeature("mounts"));
  expect(activeFloor(p)?.thickness).toBe(3.2);
  const original = activeFloor(p)!;
  p.gridFeatures = [
    { ...original, openCells: [[1, 0]], thickness: 1, color: "#203440" },
  ];
  p.gridFeatures = addGridFeature(p, newGridFeature("magnets"));
  expect(activeFloor(p)).toMatchObject({
    id: original.id,
    openCells: [[1, 0]],
    thickness: 3.2,
    color: "#203440",
  });
  expect(hardwareLayout(p)[0].points.length).toBe(20);
  p.gridFeatures = addGridFeature(p, newGridFeature("feet"));
  expect(p.gridFeatures.filter((f) => f.kind === "floor")).toHaveLength(1);
  p.gridFeatures = setGridFeature(p.gridFeatures, { ...original, suppressed: true });
  expect(hardwareLayout(p).every((item) => item.points.length === 0)).toBe(
    true,
  );
  expect(preview(p, "grid").volume).toBeCloseTo(
    preview(grid(), "grid").volume,
    5,
  );
});

test("switching to corner tabs opens every socket and keeps the tabs selectable", () => {
  const doc = initialProject(), p = doc.presets.grid;
  const single = { id: "mount", ...hardwareDefaults.mounts };
  const tabs = changeMountLayout(single, "tabs");
  expect(tabs).toMatchObject({
    layout: "tabs", placement: "all", seat: "counterbore", head: 6.5, depth: 2.4,
  });
  expect(changeMountLayout(tabs, "single")).toEqual({ ...single, layout: "single" });
  p.gridFeatures = addGridFeature(p, tabs);
  expect(hardwareLayout(p)[0].points).toHaveLength(24);
  const mesh = preview(p, "grid");
  const pick = createFeaturePicker(doc, mesh);
  expect(pick([-51, -34, 3.2], 0)).toBe(tabs.id);
  expect(pick([-61, -34, 0], 0)).toBe(activeFloor(p)!.id);
  expect(featureHighlight(doc, mesh, tabs.id).positions.length).toBeGreaterThan(0);
});

test("corner tabs follow selected cells, skip openings and restore other hardware when suppressed", () => {
  const doc = initialProject(), p = doc.presets.grid;
  const floor = {
    id: "f", kind: "floor", thickness: 3.2, includeOffsets: true, chamfer: 0,
    openCells: [[1, 0]],
  } satisfies GridFeature;
  const tabs = {
    id: "t", ...hardwareDefaults.mounts, layout: "tabs", placement: "custom",
    cells: [[0, 0], [1, 0], [2, 1]], seat: "counterbore", head: 6.5, depth: 2.4,
  } satisfies GridFeature;
  p.gridFeatures = [floor, { id: "m", ...hardwareDefaults.magnets }, tabs];
  const [magnets, plan] = hardwareLayout(p);
  expect(plan.tabCenters).toEqual([[-42, -21], [42, 21]]);
  expect(plan.skipped).toBe(1);
  expect(plan.points).toHaveLength(8);
  expect(magnets.points).toHaveLength(12);
  expect(directDimensions(doc, tabs.id, null).map((d) => d.label)).toEqual([
    "Diameter", "Depth", "Head",
  ]);
  const json = JSON.stringify(modelFile("Tabs", doc));
  expect(parseModel(json)).toEqual(JSON.parse(json));
  const tabbed = preview(p, "grid").volume;
  p.gridFeatures = setGridFeature(p.gridFeatures, { ...tabs, suppressed: true });
  expect(hardwareLayout(p)[0].points).toHaveLength(20);
  expect(preview(p, "grid").volume).toBeGreaterThan(tabbed);
  p.gridFeatures = setGridFeature(p.gridFeatures, tabs);
  p.cols = p.rows = 1;
  expect(hardwareLayout(p)[1].points).toEqual([
    [-13, -13], [13, 13], [-13, 13], [13, -13],
  ]);
});

test("corner tabs fit screw presets and reject heads that close the opening", () => {
  const p = { ...grid(), cols: 1, rows: 1 };
  const tabs = {
    id: "t", ...hardwareDefaults.mounts, layout: "tabs", seat: "counterbore",
  } satisfies GridFeature;
  for (const size of Object.values(screwSizes)) {
    p.gridFeatures = addGridFeature(p, { ...tabs, ...size });
    const [plan] = hardwareLayout(p);
    expect(plan.error).toBeUndefined();
    expect(plan.points).toHaveLength(4);
    expect(preview(p, "grid").volume).toBeGreaterThan(0);
  }
  p.gridFeatures = addGridFeature(p, { ...tabs, head: 15 });
  expect(() => preview(p, "grid")).toThrow("center open");
});

test("all nine grid magnet patterns align with the feet and round-trip through JSON", () => {
  const doc = initialProject(), p = doc.presets.grid;
  p.cols = p.rows = 1;
  const floor = { id: "floor", kind: "floor", thickness: 3.2, includeOffsets: true, chamfer: 0 } as const;
  p.gridFeatures = [floor];
  const plain = preview(p, "grid").volume;
  let single = 0;
  for (const [index, pattern] of magnetPatternNames.entries()) {
    const count = index + 1;
    const f = { id: "m", ...hardwareDefaults.magnets, pattern };
    p.gridFeatures = [floor, f];
    const [plan] = hardwareLayout(p);
    expect(plan.error).toBeUndefined();
    expect(plan.points).toHaveLength(count);
    expect(plan.points).toEqual(boxMagnetPocket({ ...doc.presets.box, magnetCount: count }).points);
    const removed = plain - preview(p, "grid").volume;
    if (count === 1) single = removed;
    expect(removed).toBeCloseTo(single * count, 5);
    const labels = directDimensions(doc, f.id, null).map(d => d.label);
    expect(labels.includes("Pitch")).toBe(count > 1);
    const saved = parseModel(JSON.stringify(modelFile("Grid magnets", doc)));
    expect(saved.project.presets.grid.gridFeatures).toEqual(p.gridFeatures);
    const pitch = 21.75;
    p.gridFeatures = [floor, { ...f, pitch }];
    for (const mode of ["box", "custom"] as const) {
      const foot = boxMagnetPocket({ ...doc.presets[mode], magnetCount: count, magnetPitch: pitch });
      expect(hardwareLayout(p)[0].points).toEqual(foot.points);
      expect(boxScrewHoles({ ...doc.presets[mode], screwCount: count, screwPitch: pitch }).points).toEqual(foot.points);
    }
  }
});

test("grid magnet pitch scales edge pockets, keeps centers fixed and skips open cells", () => {
  const floor = { id: "f", kind: "floor", thickness: 3.2, includeOffsets: true, chamfer: 0, openCells: [[1, 0]] } satisfies GridFeature;
  const f = { id: "m", ...hardwareDefaults.magnets, pattern: "nine", pitch: 22,
    placement: "custom", cells: [[0, 0], [1, 0]] } satisfies GridFeature;
  const p = grid([floor, f]);
  const [plan] = hardwareLayout(p);
  expect(plan.skipped).toBe(1);
  expect(plan.points).toHaveLength(9);
  for (const x of [-53, -42, -31])
    for (const y of [-32, -21, -10]) expect(plan.points).toContainEqual([x, y]);
  f.pitch = 12;
  expect(hardwareLayout(p)[0].error).toContain("between magnet pockets");
  p.gridFeatures = [floor, { ...f, pattern: "opposite", pitch: 26 }];
  expect(hardwareLayout(p)[0].points).toEqual([[-55, -8], [-29, -34]]);
});

test("selected magnet locations follow the socket centers through resizes and asymmetric offsets", () => {
  const p = grid([
    newGridFeature("floor"),
    {
      id: "p",
      ...hardwareDefaults.magnets,
      depth: 0.6,
      placement: "custom",
      pattern: "diagonal",
      cells: [
        [0, 0],
        [2, 1],
      ],
    },
  ]);
  p.offsets = { left: 20, right: 3, front: 1, back: 13 };
  expect(hardwareLayout(p)[0].points).toEqual([
    [-55, -34],
    [-29, -8],
    [29, 8],
    [55, 34],
  ]);
  p.cols = 1;
  p.rows = 1;
  expect(hardwareLayout(p)[0].points).toEqual([
    [-13, -13],
    [13, 13],
  ]);
  p.cols = 3;
  p.rows = 2;
  expect(hardwareLayout(p)[0].points).toHaveLength(4);
});

test("default hardware fits one cell, a single row and a full grid in any order", () => {
  for (const [cols, rows] of [
    [1, 1],
    [1, 3],
    [2, 1],
    [3, 2],
  ]) {
    const p = { ...grid(), cols, rows };
    for (const kind of ["feet", "mounts", "magnets"] as const)
      p.gridFeatures = addGridFeature(p, newGridFeature(kind));
    const plans = hardwareLayout(p);
    expect(plans.map((plan) => plan.points.length)).toEqual([
      4,
      Math.min(2, cols) * Math.min(2, rows),
      cols * rows * 4,
    ]);
    expect(plans.some((plan) => plan.error)).toBe(false);
    const volume = preview(p, "grid").volume;
    p.gridFeatures!.reverse();
    expect(preview(p, "grid").volume).toBeCloseTo(volume, 4);
  }
});

test("printed feet use a separate material, and invalid cuts cannot enter the socket wall or collide", () => {
  const floor = {
    id: "f",
    kind: "floor",
    includeOffsets: true,
    thickness: 3.2,
    chamfer: 0,
  } as const;
  const print = {
    id: "p",
    ...hardwareDefaults.feet,
    style: "printed",
  } as const;
  const p = grid([floor, print]);
  const raised = preview(p, "grid");
  expect(raised.bounds[0][2]).toBe(0);
  expect(raised.bounds[1][2]).toBeCloseTo(9.85, 4);
  expect(raised.coloredParts?.[0].name).toBe("Printed feet");
  p.gridFeatures = [floor, { id: "s", ...hardwareDefaults.mounts, x: 16 }];
  expect(() => preview(p, "grid")).toThrow("socket center");
  p.gridFeatures = [floor, { id: "m", ...hardwareDefaults.magnets, depth: 3 }];
  expect(() => preview(p, "grid")).toThrow("3.8 mm");
  p.gridFeatures = [
    floor,
    { id: "s", ...hardwareDefaults.mounts },
    { ...print, placement: "all" },
  ];
  expect(() => preview(p, "grid")).toThrow("0.5 mm");
  p.gridFeatures = [
    floor,
    { id: "m", ...hardwareDefaults.magnets },
    { ...print, placement: "all", x: 13, y: 13 },
  ];
  expect(hardwareLayout(p).some((plan) => plan.error)).toBe(false);
  p.gridFeatures[2] = {
    ...print,
    style: "recess",
    placement: "all",
    x: 13,
    y: 13,
  };
  expect(() => preview(p, "grid")).toThrow("0.5 mm");
});

test("an added offset matches legacy geometry and can be suppressed or removed", () => {
 const p=grid([newGridFeature("wall"),newGridFeature("floor")]);
 const bare=preview(p,"grid");
 p.offsets={left:8,right:1,front:4,back:9};
 p.fill="edge";
 const legacy=preview(p,"grid");
 const features=gridFeatureList(p);
 expect(features[0].kind).toBe("offset");
 const migrated={...p,...noOffset,gridFeatures:features};
 const added=preview(migrated,"grid");
 expect(added.volume).toBeCloseTo(legacy.volume,5);
 expect(added.bounds).toEqual(legacy.bounds);
 expect(added.volume).toBeGreaterThan(bare.volume);
 migrated.gridFeatures=setGridFeature(features,{...features[0],suppressed:true});
 expect(preview(migrated,"grid").volume).toBeCloseTo(bare.volume,5);
 migrated.gridFeatures=features.slice(1);
 expect(gridFeatureList(migrated).map(f=>f.kind)).toEqual(["wall","floor"]);
 expect(preview(migrated,"grid").bounds).toEqual(bare.bounds);
});
