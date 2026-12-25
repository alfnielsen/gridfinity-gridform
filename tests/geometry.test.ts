import { beforeAll, describe, expect, test } from "bun:test";
import init from "replicad-opencascadejs/src/replicad_with_exceptions.js";
import {
  drawRectangle,
  getFont,
  importSTEP,
  iterTopo,
  loadFont,
  makeBox,
  makeLine,
  measureArea,
  measureLength,
  measureVolume,
  setOC,
} from "replicad";
import { exportParts } from "../src/partsExport";
import { type InsertPart, buildInsert, buildInserts, withInsert, buildModel, modelMesh, meshOptions, printBodies, type BodyOperation } from "../src/geometry";
import { strFromU8, unzipSync } from "fflate";
import { threeMF } from "../src/threeMF";
import { projectEdge } from "../src/sketchGenerators";
import { edgePicker, applyEdgeEdit } from "../src/sketchEdgeEdit";
import { smartDimension } from "../src/smartDimension";
import { createFeaturePicker, featureHighlight } from "../src/featureHighlight";
import { binarySTL, exportModel } from "../src/export";
import { labelLayout } from "../src/removableLabel";
import { boxInterior, glassWindowFit, patternLayout, wallArea } from "../src/wallFeatures";
import {
  bodyColor,
  transparentColor,
  initialProject,
  withSteps,
  defaultBottomRecess,
  defaultPartition,
  defaultLettering,
  labelFonts,
  type Entity,
  type FeatureGeometry,
  type Project,
  type Pt,
  type Sketch,
} from "../src/model";

beforeAll(async () => {
  const path = import.meta
    .resolve("replicad-opencascadejs/src/replicad_with_exceptions.wasm");
  setOC(
    await init({ wasmBinary: await Bun.file(new URL(path)).arrayBuffer() }),
  );
  for (const name of labelFonts) {
    const family = name.startsWith("Barlow") ? "barlow" : "ibm-plex-mono";
    const weight = name.endsWith("Bold") ? 700 : 400;
    const url = import.meta.resolve(
      `@fontsource/${family}/files/${family}-latin-${weight}-normal.woff`,
    );
    await loadFont(await Bun.file(new URL(url)).arrayBuffer(), name);
  }
});
function fixture(mode: Project["mode"]) {
  const doc = initialProject();
  doc.mode = mode;
  Object.assign(doc.presets[mode], { cols: 1, rows: 1 });
  return doc;
}
function solidCount(shape: ReturnType<typeof buildModel>) {
  return [...iterTopo(shape.wrapped, "solid")].length;
}
function checkSTL(data: ArrayBuffer, weldPrecision = 1e4) {
  const v = new DataView(data),
    n = v.getUint32(80, true);
  expect(data.byteLength).toBe(84 + n * 50);
  const uses = new Map<string, number>(),
    lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) {
    const pts = Array.from({ length: 3 }, (_, j) =>
      Array.from({ length: 3 }, (_, k) => {
        const x = v.getFloat32(84 + 50 * i + 12 + 12 * j + k * 4, true);
        lo[k] = Math.min(lo[k], x);
        hi[k] = Math.max(hi[k], x);
        return Math.round(x * weldPrecision);
      }).join(","),
    );
    if (new Set(pts).size !== 3) throw Error("Degenerate STL facet");
    for (let j = 0; j < 3; j++) {
      const k = [pts[j], pts[(j + 1) % 3]].sort().join("/");
      uses.set(k, (uses.get(k) || 0) + 1);
    }
  }
  expect([...uses.values()].every((n) => n === 2)).toBe(true);
  return hi.map((x, i) => x - lo[i]);
}
const measured = (doc: Project) => modelMesh(buildModel(doc));
function sketchOnTop(doc: Project, entities: Entity[], z: number): Sketch {
  const mesh = measured(doc),
    face = Object.values(mesh.faces).find(
      (f) => f.normal[2] > 0.9999 && Math.abs(f.origin[2] - z) < 0.001,
    )!;
  expect(face).toBeDefined();
  return {
    id: crypto.randomUUID(),
    kind: "sketch",
    face,
    entities,
    outline: [],
  };
}
const circle = (r: number): Entity => ({
  id: crypto.randomUUID(),
  kind: "circle",
  x: 0,
  y: 0,
  radius: r,
});
for (const mode of ["grid", "box"] as const) {
  test(mode + " sketches use local dimensions for pocket cuts and extrusions", () => {
    const doc = fixture(mode);
    if (mode === "grid")
      doc.presets.grid.gridFeatures = [
        { id: "floor", kind: "floor", thickness: 2, includeOffsets: true, chamfer: 0 },
      ];
    const volume = measureVolume(buildModel(doc));
    const s = sketchOnTop(doc, [circle(1)], mode === "grid" ? 2 : 6.8);
    s.relations = [{
      id: "r", kind: "radius", a: { entity: s.entities[0].id, curve: 0 },
      expression: "binWidth / 10", value: 1,
    }];
    const radius = mode === "grid" ? 4.2 : 4.15;
    for (const kind of ["cut", "extrude"] as const) {
      const project = withSteps(doc, [s, { kind, id: "feature", depth: 1, sketch: s.id }]);
      const resolved: Record<string, Sketch> = {};
      const solid = buildModel(project, resolved);
      expect(resolved[s.id].entities[0]).toMatchObject({ radius: expect.closeTo(radius, 5) });
      expect(resolved[s.id].boundary?.length).toBeGreaterThan(0);
      const change = (kind === "cut" ? -1 : 1) * Math.PI * radius ** 2;
      expect(measureVolume(solid) - volume).toBeCloseTo(change, 4);
      expect(measureVolume(buildModel(project))).toBeCloseTo(volume + change, 4);
    }
  }, 30000);
}

test("timeline inspection tracks pocket faces, sketch outlines and nested supports", () => {
  const doc = fixture("custom");
  const source = sketchOnTop(doc, [circle(5)], 21);
  doc.steps = [source, { kind: "cut", id: "pocket", depth: 2, sketch: source.id }];
  const nested = sketchOnTop(doc, [circle(2)], 19);
  doc.steps.push(nested, { kind: "cut", id: "inside", depth: 1, sketch: nested.id });
  const features: FeatureGeometry = { owners: {}, profiles: {}, supports: {} };
  const mesh = { ...modelMesh(buildModel(doc, {}, undefined, false, features)), features };
  expect(features.supports[nested.id]).toBe("pocket");
  const pick = createFeaturePicker(doc, mesh);
  for (const group of mesh.faceGroups) {
    const owner = features.owners[group.faceId];
    expect(pick(mesh.faces[group.faceId].origin, group.start / 3)).toBe(owner);
  }
  expect(featureHighlight(doc, mesh, source.id).lines.length).toBeGreaterThan(12);
  for (const [id, r] of [["pocket", 5], ["inside", 2]] as const) {
    const { positions } = featureHighlight(doc, mesh, id);
    expect(positions.length).toBeGreaterThan(18);
    for(let i=0; i<positions.length; i+=3)
      expect(Math.hypot(positions[i],positions[i+1])).toBeLessThanOrEqual(r+0.001);
  }
}, 30000);

test("separate cuts of the same depth keep separate highlighted floors", () => {
  const doc = fixture("custom");
  const source = sketchOnTop(doc, [circle(3)], 21);
  const second = { ...source, id: "other", entities: source.entities.map(e => ({ ...e, x: 10 })) };
  doc.steps = [source, second,
    { kind: "cut", id: "first", depth: 2, sketch: source.id },
    { kind: "cut", id: "second", depth: 2, sketch: second.id },
  ];
  const features: FeatureGeometry = { owners: {}, profiles: {}, supports: {} };
  const mesh = modelMesh(buildModel(doc, {}, undefined, false, features));
  const floors = Object.entries(mesh.faces).filter(([,face]) =>
    face.normal[2] > 0.999 && Math.abs(face.origin[2] - 19) < 0.001);
  expect(floors.map(([hash]) => features.owners[Number(hash)]).sort()).toEqual(["first","second"]);
}, 30000);

for (const mode of ["grid", "box", "custom"] as const) {
  test(`STEP preserves the ${mode} solid and its volume in millimeters`, async () => {
    const doc = fixture(mode);
    if (mode === "custom") {
      const sketch = sketchOnTop(doc, [circle(3)], 21);
      doc.steps = [sketch, { kind: "cut", id: "pocket", depth: 2, sketch: sketch.id }];
    }
    const expected = buildModel(doc);
    const file = exportModel(doc, "step");
    const header = new TextDecoder().decode(file.slice(0, 1024));
    expect(header).toContain("AUTOMOTIVE_DESIGN");
    expect(header).toContain("PRODUCT('Gridform ");
    const restored = await importSTEP(new Blob([file]));
    expect([...iterTopo(restored.wrapped, "solid")]).toHaveLength(1);
    expect(measureVolume(restored)).toBeCloseTo(measureVolume(expected), 4);
  }, 30000);
}

test("suppressing a source sketch pauses its cuts in the exported solid without activating duplicate cuts", () => {
  const doc = fixture("custom");
  const original = measureVolume(buildModel(doc));
  const sketch = sketchOnTop(doc, [circle(3)], 21);
  const cut = { kind: "cut", id: "pocket", depth: 2, sketch: sketch.id } as const;
  doc.steps = [sketch, cut, { ...cut, id: "alternate", depth: 4, suppressed: true }];
  expect(original - measureVolume(buildModel(doc))).toBeCloseTo(18 * Math.PI, 4);
  doc.steps[0] = { ...sketch, suppressed: true };
  expect(measureVolume(buildModel(doc))).toBeCloseTo(original, 4);
  doc.steps[0] = sketch;
  doc.steps[1] = { ...cut, suppressed: true };
  doc.steps[2] = { ...doc.steps[2], suppressed: false };
  expect(original - measureVolume(buildModel(doc))).toBeCloseTo(36 * Math.PI, 4);
});

test("independent edges cut and extrude only their closed area", () => {
  const doc = fixture("custom");
  const volume = measureVolume(buildModel(doc));
  const cap: Entity = {
    id: "cap", kind: "path", standalone: true, x: -4, y: 3,
    segments: [{ kind: "arc", radius: 4, angle: 180, sweep: -180 }],
  };
  const line = (id: string, x: number, y: number, angle: number, length: number): Entity => ({
    id, kind: "path", standalone: true, x, y,
    segments: [{ kind: "line", constraint: "angle", angle, length }],
  });
  const s = sketchOnTop(doc, [cap, line("left", -4, 3, -90, 6), line("right", 4, 3, -90, 6)], 21);
  doc.steps.push(s, { id: "cut", kind: "cut", sketch: s.id, depth: 2 });
  expect(() => buildModel(doc)).toThrow("closed profile");
  s.entities.push(line("base", -4, -3, 0, 8), { ...cap, id: "open", y: -12 });
  const features: FeatureGeometry = { owners: {}, profiles: {}, supports: {} };
  const cut = buildModel(doc, {}, undefined, false, features);
  expect(features.profileEdges?.[s.id].sort()).toEqual(["base", "cap", "left", "right"]);
  expect(volume - measureVolume(cut)).toBeCloseTo(2 * (48 + 8 * Math.PI), 4);
  checkSTL(binarySTL(modelMesh(cut)));

  // An arc only forms a semicircular boss when its chord is actually drawn.
  s.entities = [line("chord", -4, 3, 0, 8), cap];
  doc.steps[1] = { id: "boss", kind: "extrude", sketch: s.id, depth: 3 };
  expect(measureVolume(buildModel(doc)) - volume).toBeCloseTo(24 * Math.PI, 4);
  s.entities = [cap, { ...cap, id: "lower", segments: [{ ...cap.segments[0], sweep: 180 }] }];
  expect(measureVolume(buildModel(doc)) - volume).toBeCloseTo(48 * Math.PI, 4);
}, 30000);

test("trimmed circle and line form an exportable semicircular pocket", () => {
  const doc = fixture("custom");
  const volume = measureVolume(buildModel(doc));
  const s = sketchOnTop(doc, [circle(6), {
    id: "line", kind: "path", standalone: true, x: -10, y: 0,
    segments: [{ kind: "line", constraint: "angle", angle: 0, length: 20 }],
  }], 21);
  for (const point of [[0, -6], [-8, 0], [8, 0]] as Pt[]) {
    const pick = edgePicker("trim", s.entities, s.relations ?? [])(point, 0.1);
    if (!pick || "reason" in pick) throw Error(pick?.reason ?? "Missing pick");
    const next = applyEdgeEdit(s.entities, s.relations ?? [], pick);
    s.entities = next.entities;
    s.relations = next.relations;
  }
  doc.steps.push(s, { id: "pocket", kind: "cut", sketch: s.id, depth: 3 });
  const cut = buildModel(doc);
  expect(volume - measureVolume(cut)).toBeCloseTo(54 * Math.PI, 4);
  checkSTL(binarySTL(modelMesh(cut)));
}, 30000);

test("extending both ends of a chord to an arc produces a semicircular extrusion", () => {
  const doc = fixture("custom");
  const volume = measureVolume(buildModel(doc));
  const s = sketchOnTop(doc, [
    { id: "cap", kind: "path", standalone: true, x: 6, y: 0,
      segments: [{ kind: "arc", radius: 6, angle: 0, sweep: 180 }] },
    { id: "chord", kind: "path", standalone: true, x: -3, y: 0,
      segments: [{ kind: "line", constraint: "horizontal", angle: 0, length: 6 }] },
  ], 21);
  for (const x of [-3, 3]) {
    const pick = edgePicker("extend", s.entities, s.relations ?? [])([x, 0], 0.1);
    if (!pick || "reason" in pick) throw Error(pick?.reason ?? "Missing pick");
    const next = applyEdgeEdit(s.entities, s.relations ?? [], pick);
    s.entities = next.entities;
    s.relations = next.relations;
  }
  doc.steps.push(s, { id: "boss", kind: "extrude", sketch: s.id, depth: 2 });
  const boss = buildModel(doc);
  expect(measureVolume(boss) - volume).toBeCloseTo(36 * Math.PI, 4);
  checkSTL(binarySTL(modelMesh(boss)));
}, 30000);

test("a mirrored half-outline cuts a single pocket and reflects a separate circle", () => {
  const doc = fixture("custom");
  const baseVolume = measureVolume(buildModel(doc));
  const half: Entity = {
    id: "half",
    kind: "path",
    x: 0,
    y: -4,
    segments: [
      { kind: "line", constraint: "angle", angle: 45, length: Math.sqrt(32) },
      { kind: "line", constraint: "angle", angle: 135, length: Math.sqrt(32) },
    ],
  };
  const s = sketchOnTop(doc, [half, { ...circle(1), x: 8, y: 8 }], 21);
  s.mirrorAxis = "vertical";
  doc.steps.push(s, { id: "cut", kind: "cut", sketch: s.id, depth: 2 });
  const shape = buildModel(doc);
  expect(baseVolume - measureVolume(shape)).toBeCloseTo(
    2 * (32 + 2 * Math.PI),
    4,
  );
  const floors = shape.faces.filter(
    (f) => f.geomType === "PLANE" && Math.abs(f.center.z - 19) < 1e-5,
  );
  expect(floors).toHaveLength(3);
  expect(floors.some((f) => Math.abs(f.center.x + 8) < 1e-5)).toBe(true);
  checkSTL(binarySTL(modelMesh(shape)));

  s.mirrorAxis = "horizontal";
  s.entities = [{ ...circle(2), x: 3, y: -7 }];
  doc.steps[1] = { id: "bosses", kind: "extrude", sketch: s.id, depth: 2 };
  const raised = buildModel(doc);
  expect(measureVolume(raised) - baseVolume).toBeCloseTo(16 * Math.PI, 4);
  expect(
    raised.faces.some(
      (f) =>
        Math.abs(f.center.y - 7) < 1e-5 && Math.abs(f.center.z - 23) < 1e-5,
    ),
  ).toBe(true);
}, 30000);
test("a mirrored notched path has one pocket floor and no wall at the join", () => {
  const doc = fixture("custom");
  // Both seam nodes satisfy the solver's centerline tolerance but would leave
  // a narrow web if the two half-profiles were closed and extruded separately.
  const nodes: Pt[] = [
    [-6, 8],
    [-15, -4],
    [-8, -10],
    [-5, -4],
    [-0.000008, -4],
    [-0.000006, 13],
    [-6, 8],
  ];
  const path: Entity = {
    kind: "path",
    id: "half",
    x: nodes[0][0],
    y: nodes[0][1],
    segments: nodes.slice(1).map(([x, y], i) => {
      const dx = x - nodes[i][0],
        dy = y - nodes[i][1];
      return {
        kind: "line",
        constraint: "angle",
        length: Math.hypot(dx, dy),
        angle: (Math.atan2(dy, dx) * 180) / Math.PI,
      };
    }),
  };
  const s = sketchOnTop(doc, [path], 21);
  s.mirrorAxis = "vertical";
  doc.steps.push(s, { id: "cut", kind: "cut", sketch: s.id, depth: 3 });
  const shape = buildModel(doc);
  const floors = shape.faces.filter((f) => Math.abs(f.center.z - 18) < 1e-6);
  expect(floors).toHaveLength(1);
  expect(floors[0].wires).toHaveLength(1);
  expect(floors[0].center.x).toBeCloseTo(0, 6);
  expect(
    shape.faces.some(
      (f) =>
        Math.abs(f.center.x) < 1e-4 &&
        Math.abs(f.center.z - 19.5) < 1e-6 &&
        Math.abs(f.normalAt().x) > 0.99,
    ),
  ).toBe(false);
  checkSTL(binarySTL(modelMesh(shape)));
}, 30000);

test("a mirrored pocket keeps both semicircles sharing the sloped sides", () => {
  const doc = fixture("custom");
  const angle = (Math.atan2(4, 3) * 180) / Math.PI;
  const half: Entity = {
    kind: "path",
    id: "half",
    x: 0,
    y: 8,
    segments: [
      { kind: "line", constraint: "horizontal", length: 6, angle: 180 },
      { kind: "line", constraint: "angle", length: 10, angle: angle - 180 },
      { kind: "line", constraint: "horizontal", length: 12, angle: 0 },
    ],
  };
  const sketch = sketchOnTop(doc, [half], 21);
  sketch.mirrorAxis = "vertical";
  doc.steps.push(sketch, { id: "cut", kind: "cut", sketch: sketch.id, depth: 2 });
  // The arc's closing chord overlaps the middle 6 mm of the 10 mm side.
  for (const closure of ["implicit", "line first", "line last"]) {
    const reverse = closure === "line first";
    const arc = {
      kind: "arc",
      radius: 3,
      angle: reverse ? angle - 180 : angle,
      sweep: reverse ? -180 : 180,
    } as const;
    const chord = {
      kind: "line",
      constraint: "angle",
      length: 6,
      angle: arc.angle,
    } as const;
    const cap: Entity = {
      kind: "path",
      id: "arc",
      x: -7.2,
      y: 6.4,
      segments: [arc],
    };
    if (closure === "line first") cap.segments.unshift(chord);
    if (closure === "line last") cap.segments.push(chord);
    sketch.entities = [half, cap];
    const shape = buildModel(doc);
    const floors = shape.faces.filter((f) => Math.abs(f.center.z - 19) < 1e-6);
    expect(floors).toHaveLength(1);
    expect(floors[0].center.x).toBeCloseTo(0, 6);
    expect(measureArea(floors[0])).toBeCloseTo(144 + 9 * Math.PI, 5);
    checkSTL(binarySTL(modelMesh(shape)));
  }
}, 30000);

test("a mirrored semicircular arc extrudes as a full circle", () => {
  const doc = fixture("custom");
  const volume = measureVolume(buildModel(doc));
  const arc: Entity = {
    kind: "path",
    id: "arc",
    x: 4,
    y: 0.000007,
    segments: [{ kind: "arc", angle: 0, sweep: 180, radius: 4 }],
  };
  const s = sketchOnTop(doc, [arc], 21);
  s.mirrorAxis = "horizontal";
  doc.steps.push(s, { id: "boss", kind: "extrude", sketch: s.id, depth: 2 });
  const shape = buildModel(doc);
  expect(measureVolume(shape) - volume).toBeCloseTo(32 * Math.PI, 3);
  expect(
    shape.faces.filter((f) => Math.abs(f.center.z - 23) < 1e-6),
  ).toHaveLength(1);
  checkSTL(binarySTL(modelMesh(shape)));
}, 30000);

describe("Gridfinity solids", () => {
  test("asymmetric filled and perimeter offsets preserve dimensions and yield closed STLs", () => {
    const doc = fixture("grid"),
      p = doc.presets.grid;
    p.cols = 2;
    p.offsets = { left: 5, right: 14, front: 9, back: 3 };
    const solid = measured(doc);
    p.fill = "edge";
    const frame = measured(doc);
    p.gridFeatures = [{kind: "offset", id: "outer", offsets: p.offsets, fill: "edge"}];
    p.offsets = { left: 0, right: 0, front: 0, back: 0 };
    p.fill = "solid";
    const added = measured(doc);
    expect(added.volume).toBeCloseTo(frame.volume, 4);
    expect(frame.volume).toBeLessThan(solid.volume);
    for (const mesh of [solid, frame, added]) {
      const [x, y, z] = checkSTL(binarySTL(mesh));
      expect(x).toBeCloseTo(103, 3);
      expect(y).toBeCloseTo(54, 3);
      expect(z).toBeCloseTo(4.65, 3);
      expect(mesh.bounds[1][0] - mesh.bounds[0][0]).toBeCloseTo(x, 2);
    }
  });
  test("all box options at one and three height units leave one printable solid", () => {
    const doc = fixture("box"),
      p = doc.presets.box;
    p.cols = 2;
    const base = measureVolume(buildModel(doc));
    for (const k of ["magnets", "screws", "label", "scoop"] as const) {
      p[k] = true;
      const vol = measureVolume(buildModel(doc));
      if (k === "magnets" || k === "screws") expect(vol).toBeLessThan(base);
      else expect(vol).toBeGreaterThan(base);
      p[k] = false;
    }
    Object.assign(p, { magnets: true, screws: true, label: true, scoop: true });
    for (const units of [1, 3]) {
      p.units = units;
      const shape = buildModel(doc);
      expect(solidCount(shape)).toBe(1);
      const size = checkSTL(binarySTL(modelMesh(shape)));
      expect(size[0]).toBeCloseTo(83.5, 3);
      expect(size[2]).toBeCloseTo(7 * units + 3.8, 3);
    }
  }, 30000);
  test("Box and Cut-out cut the specified magnet volume beyond the foot shoulder", () => {
    for (const mode of ["box", "custom"] as const) {
      const doc = fixture(mode), p = doc.presets[mode];
      const original = measureVolume(buildModel(doc));
      const count = mode === "box" ? 9 : 1;
      Object.assign(p, { magnets: true, magnetCount: count, magnetDiameter: 8.6, magnetDepth: 6 });
      const shape = buildModel(doc);
      expect(original - measureVolume(shape)).toBeCloseTo(count * Math.PI * 4.3 ** 2 * 6, 4);
      expect(solidCount(shape)).toBe(1);
      checkSTL(binarySTL(modelMesh(shape)));
    }
  }, 30000);
  test("adjustable screw holes share magnet centers and measure depth from the foot", () => {
    for (const mode of ["box", "custom"] as const) {
      const doc = fixture(mode), p = doc.presets[mode];
      Object.assign(p, { magnets: true, magnetPitch: 22 });
      const before = measureVolume(buildModel(doc));
      const screwCount = mode === "box" ? 9 : 1;
      Object.assign(p, { screws: true, screwCount, screwDiameter: 3.6, screwDepth: 5.2, screwPitch: 22 });
      const shape = buildModel(doc);
      const sharedCorners = screwCount === 9 ? 4 : 0;
      expect(before - measureVolume(shape)).toBeCloseTo(Math.PI * 1.8 ** 2 * (screwCount * 5.2 - sharedCorners * 2.4), 4);
      expect(solidCount(shape)).toBe(1);
      checkSTL(binarySTL(modelMesh(shape)));
    }
  }, 30000);
  test("Cut-out keeps a sketched pocket when both mounting features share the foot", () => {
    const doc = fixture("custom");
    const sketch = sketchOnTop(doc, [circle(5)], 21);
    doc.steps = [sketch, { kind: "cut", id: "pocket", depth: 8, sketch: sketch.id }];
    const original = measureVolume(buildModel(doc));
    Object.assign(doc.presets.custom, { magnets: true, screws: true });
    const shape = buildModel(doc);
    const removed = 4 * Math.PI * (3.25 ** 2 * 2.4 + 1.5 ** 2 * (6 - 2.4));
    expect(original - measureVolume(shape)).toBeCloseTo(removed, 4);
    expect(solidCount(shape)).toBe(1);
    checkSTL(binarySTL(modelMesh(shape)));
  }, 30000);
  test("the underside cut leaves a ledge under each transparent ceiling without enlarging the hole", () => {
    const doc = fixture("box"), p = doc.presets.box;
    Object.assign(p, { cols: 2, magnets: true, screws: true });
    const original = measureVolume(buildModel(doc));
    p.bottomRecess = { ...defaultBottomRecess, enabled: true, material: "transparent" };
    const ops: BodyOperation[] = [];
    const shape = buildModel(doc, undefined, ops);
    const area = 16 * 16 - (4 - Math.PI) * 2 ** 2;
    expect(solidCount(shape)).toBe(1);
    expect(original - measureVolume(shape)).toBeCloseTo(2 * area * 5.55, 4);
    const parts = printBodies(shape, "Box", ops);
    const ceiling = parts.find(part => part.name === "Recess ceiling")!;
    expect(solidCount(ceiling.shape)).toBe(2);
    const panelArea = 18.5 ** 2 - (4 - Math.PI) * 3.25 ** 2;
    expect(measureVolume(ceiling.shape)).toBeCloseTo(2 * panelArea * 1.25, 4);
    // Sample all four ledges on the right foot. Each column must have box
    // material below the joint and only transparent material above it.
    for (const [x, y] of [[8.6, 0], [-8.6, 0], [0, 8.6], [0, -8.6]]) {
      const column = makeBox([21 + x - 0.5, y - 0.5, 0], [21 + x + 0.5, y + 0.5, 6.8]);
      const frame = parts[0].shape.intersect(column) as typeof shape;
      const panel = ceiling.shape.intersect(column) as typeof shape;
      expect(measureVolume(frame)).toBeCloseTo(5.55, 5);
      expect(measureVolume(panel)).toBeCloseTo(1.25, 5);
      expect(frame.boundingBox.bounds[1][2]).toBeCloseTo(panel.boundingBox.bounds[0][2], 5);
    }
    expect(parts.reduce((v, part) => v + measureVolume(part.shape), 0)).toBeCloseTo(measureVolume(shape), 4);
    const meshes = parts.map(({ name, color, shape }) => ({ name, color, ...shape.mesh(meshOptions) }));
    for (const mesh of meshes) checkSTL(binarySTL(mesh));
    const xml = strFromU8(unzipSync(threeMF("Box", meshes))["3D/3dmodel.model"]);
    expect(xml).toContain('name="Transparent" displaycolor="#99D7E554"');
    expect(xml).toContain('name="Recess ceiling" pid="5" pindex="1"');
  }, 30000);

  test("a custom overlap changes only the transparent material boundary on a Cut-out", () => {
    const doc = fixture("custom"), p = doc.presets.custom;
    p.wallThickness = 1.6;
    p.bottomRecess = { ...defaultBottomRecess, enabled: true, material: "transparent" };
    const original = measureVolume(buildModel(doc));
    for (const overlap of [0, 2.5]) {
      p.bottomRecess.ceilingOverlap = overlap;
      const ops: BodyOperation[] = [];
      const shape = buildModel(doc, undefined, ops);
      const parts = printBodies(shape, "Cut-out", ops);
      const ceiling = parts.find(part => part.name === "Recess ceiling")!;
      const area = (16 + 2 * overlap) ** 2 - (4 - Math.PI) * (2 + overlap) ** 2;
      expect(ceiling.color).toBe(transparentColor);
      expect(measureVolume(ceiling.shape)).toBeCloseTo(area * 1.6, 4);
      expect(measureVolume(shape)).toBeCloseTo(original, 4);
      expect(parts.reduce((v, part) => v + measureVolume(part.shape), 0)).toBeCloseTo(original, 4);
      for (const part of parts) checkSTL(binarySTL(part.shape.mesh(meshOptions)));
    }
  }, 30000);

  test("each recess cross supports a continuous ceiling without changing the floor", () => {
    const doc = fixture("box"), p = doc.presets.box;
    p.cols = 2;
    p.bottomRecess = { ...defaultBottomRecess, enabled: true, width: 25, length: 18, material: "transparent" };
    const open = measureVolume(buildModel(doc));
    p.bottomRecess.crossSupport = true;
    const ops: BodyOperation[] = [];
    const shape = buildModel(doc, undefined, ops);
    expect(solidCount(shape)).toBe(1);
    expect(measureVolume(shape) - open).toBeCloseTo(2 * (25 + 18 - 1.25) * 1.25 * 5.55, 4);
    const [frame, ceiling] = printBodies(shape, "Box", ops);
    expect(ceiling.name).toBe("Recess ceiling");
    expect(solidCount(ceiling.shape)).toBe(2);
    expect(measureVolume(ceiling.shape)).toBeCloseTo(2 * (27.5 * 20.5 - (4 - Math.PI) * 3.25 ** 2) * 1.25, 4);
    for (const x of [-21, 21]) {
      for (const [dx, dy] of [[4, 0], [0, 4], [4, 4]]) {
        const probe = makeBox([x + dx - 0.5, dy - 0.5, 0], [x + dx + 0.5, dy + 0.5, 6.8]);
        expect(measureVolume(frame.shape.intersect(probe) as typeof shape)).toBeCloseTo(dx && dy ? 0 : 5.55, 5);
      }
    }
    for (const solid of [shape, frame.shape, ceiling.shape]) checkSTL(binarySTL(solid.mesh(meshOptions)));
  }, 30000);

  test("matching the scoop trims only front feet and recenters their support ribs", () => {
    const doc = fixture("box"), p = doc.presets.box;
    Object.assign(p, { rows: 2, units: 4, scoop: true });
    p.bottomRecess = { ...defaultBottomRecess, enabled: true, material: "transparent", matchScoop: true, support: "horizontal" };
    const ops: BodyOperation[] = [];
    const shape = buildModel(doc, undefined, ops);
    const ceiling = printBodies(shape, "Box", ops).find(part => part.name === "Recess ceiling")!;
    // The front opening spans -26.5 to -13, the rear spans 13 to 29.
    const [lo, hi] = ceiling.shape.boundingBox.bounds;
    expect(lo[1]).toBeCloseTo(-26.5 - 1.25, 5);
    expect(hi[1]).toBeCloseTo(29 + 1.25, 5);
    for (const [y, filled] of [[-27, true], [-26, false], [-19.75, true], [-21, false],
      [-13.25, false], [-12.75, true], [13.25, false], [21, true], [28.75, false]] as const) {
      const probe = makeBox([-0.5, y - 0.1, 1], [0.5, y + 0.1, 2]);
      expect(measureVolume(shape.intersect(probe) as typeof shape)).toBeCloseTo(filled ? 0.2 : 0, 5);
    }
    checkSTL(binarySTL(shape.mesh(meshOptions)));
  }, 30000);

  test("the standard wall sets the transparent ceiling and single ribs under matched windows", () => {
    const doc = fixture("box"), p = doc.presets.box;
    Object.assign(p, { units: 5, wallThickness: 1.6, scoop: true, label: true });
    p.walls = {
      front: { kind: "transparent", width: 20, aboveScoop: true },
      right: { kind: "transparent", width: 12 },
    };
    p.bottomRecess = { ...defaultBottomRecess, enabled: true, material: "transparent", depth: 2, matchSides: true };
    for (const support of ["vertical", "horizontal"] as const) {
      p.bottomRecess.support = support;
      const ops: BodyOperation[] = [];
      const shape = buildModel(doc, undefined, ops);
      const parts = printBodies(shape, "Box", ops);
      const ceiling = parts.find(part => part.name === "Recess ceiling")!;
      const [lo, hi] = ceiling.shape.boundingBox.bounds;
      // The 20 × 11.3 mm opening tracks the windows. The panel adds 1.6 mm all around.
      for (const [i, v] of [-11.6, -5.75, 5.2].entries()) expect(lo[i]).toBeCloseTo(v, 5);
      for (const [i, v] of [11.6, 8.75, 6.8].entries()) expect(hi[i]).toBeCloseTo(v, 5);
      const front = parts.find(part => part.name === "Transparent window (front)")!;
      const [a, b] = front.shape.boundingBox.bounds;
      expect(b[1] - a[1]).toBeCloseTo(1.6, 5);
      const section = makeBox([-8, -3, 0], [8, 6, 5.2]);
      expect(measureVolume(shape.intersect(section) as typeof shape))
        .toBeCloseTo(5.2 * 1.6 * (support === "vertical" ? 9 : 16), 5);
      for (const part of parts) checkSTL(binarySTL(part.shape.mesh(meshOptions)));
    }
  }, 60000);

  test("intersecting partitions make six compartments and retain independent heights in closed solids", () => {
    for (const mode of ["box", "custom"] as const) {
      const doc = fixture(mode), p = doc.presets[mode];
      Object.assign(p, { cols: 2, rows: 1, topEdge: "flat", surfaceOffset: 10 });
      const full = { ...defaultPartition, enabled: true };
      p.boxFeatures = [
        { kind: "partition", partition: { ...full, position: 25 } },
        { kind: "partition", id: "other", partition: { ...full, position: 75, heightMode: "custom", height: 5 } },
        { kind: "partition", id: "cross", partition: { ...full, direction: "left-right" } },
      ];
      const solid = buildModel(doc);
      expect(solidCount(solid)).toBe(1);
      const floors = solid.faces.filter(f => f.normalAt().z > 0.99999 && Math.abs(f.center.z - 11) < 1e-5);
      expect(floors).toHaveLength(6);
      const right = (83.5 - 3 * 1.25) / 4;
      for (const [x, y, z] of [[right, 5, 16], [-right, 5, 21], [right, 0, 21]]) {
        const sample = makeBox([x - 0.25, y - 0.25, 10], [x + 0.25, y + 0.25, 22]);
        expect((solid.intersect(sample) as typeof solid).boundingBox.bounds[1][2]).toBeCloseTo(z, 5);
      }
      checkSTL(binarySTL(solid.mesh(meshOptions)));
      p.boxFeatures[1].partition!.enabled = false;
      const reduced = buildModel(doc);
      expect(reduced.faces.filter(f => f.normalAt().z > 0.99999 && Math.abs(f.center.z - 11) < 1e-5)).toHaveLength(4);
      expect(measureVolume(reduced)).toBeLessThan(measureVolume(solid));
    }
  }, 30000);
  test("crossed partitions and independent transparent walls export separate printable bodies", () => {
    const doc = fixture("box"), p = doc.presets.box;
    const full = {...defaultPartition, enabled:true};
    p.boxFeatures = [
      {kind:"front"}, {kind:"left"},
      {kind:"partition", partition:full},
      {kind:"partition", id:"cross", partition:{...full, direction:"left-right"}},
    ];
    p.walls = {front:{kind:"transparent",width:15},left:{kind:"transparent",width:12}};
    const ops:BodyOperation[]=[];
    const shape=buildModel(doc, undefined, ops);
    expect(solidCount(shape)).toBe(1);
    const parts=printBodies(shape,"Box",ops);
    expect(parts.map(part=>part.name)).toContain("Transparent window (left)");
    expect(parts.map(part=>part.name)).toContain("Transparent window (front)");
    for (const part of parts) checkSTL(binarySTL(part.shape.mesh(meshOptions)));
    expect(parts.reduce((v,part)=>v+measureVolume(part.shape),0)).toBeCloseTo(measureVolume(shape),4);
  },30000);
  test("a partition uses a custom height above the floor or tracks the underside of the tab", () => {
    const doc = fixture("box"), p = doc.presets.box;
    Object.assign(p, { units: 5, label: true, centerRib: true, sideRibs: true });
    p.partition = { ...defaultPartition, enabled: true, heightMode: "tab" };
    p.bottomRecess = { ...defaultBottomRecess, enabled: true, depth: 3, material: "color" };
    const ops: BodyOperation[] = [];
    const shape = buildModel(doc, undefined, ops);
    const parts = printBodies(shape, "Box", ops);
    const ceiling = parts.find(part => part.name === "Recess ceiling")!;
    expect(ceiling.color).toBe(defaultBottomRecess.color);
    expect(ceiling.shape.boundingBox.bounds[0][2]).toBeCloseTo(3, 5);
    const topAtCenter = (solid: typeof shape) =>
      (solid.intersect(makeBox([-0.5, -0.5, 6], [0.5, 0.5, 36])) as typeof shape).boundingBox.bounds[1][2];
    expect(topAtCenter(shape)).toBeCloseTo(33.65, 5);
    checkSTL(binarySTL(shape.mesh(meshOptions)));
    p.partition.direction = "left-right";
    p.lettering = { ...defaultLettering, text: "M4", style: "raised" };
    expect(topAtCenter(buildModel(doc))).toBeCloseTo(33.05, 5);
    p.partition.heightMode = "custom";
    p.partition.height = 9;
    p.surfaceOffset = 20;
    expect(topAtCenter(buildModel(doc))).toBeCloseTo(24, 5);
  }, 30000);

  test("a partition splits the usable interior and resizes with either box preset", () => {
    for (const mode of ["box", "custom"] as const) {
      const doc = fixture(mode), p = doc.presets[mode];
      Object.assign(p, { cols: 2, rows: 1, topEdge: "flat", surfaceOffset: 8 });
      for (const direction of ["front-back", "left-right"] as const) {
        const alongY = direction === "front-back";
        for (const cells of [1, 2]) {
          p[alongY ? "cols" : "rows"] = cells;
          p.partition = { ...defaultPartition, direction, position: 25, enabled: true };
          const shape = buildModel(doc);
          const floors = shape.faces.filter(f => f.normalAt().z > 0.99999 && Math.abs(f.center.z - 13) < 1e-5);
          expect(floors).toHaveLength(2);
          const axis = alongY ? 0 : 1;
          const spans = floors.map(f => f.boundingBox.bounds)
            .sort((a, b) => a[0][axis] - b[0][axis]);
          const available = cells * 42 - 0.5 - 3 * 1.25;
          expect(spans[0][1][axis] - spans[0][0][axis]).toBeCloseTo(available / 4, 5);
          expect(spans[1][0][axis] - spans[0][1][axis]).toBeCloseTo(1.25, 5);
          expect(solidCount(shape)).toBe(1);
        }
      }
    }
  }, 30000);
  test("a partition clears the stacking seat and label, and disappears on a flush insert", () => {
    const doc = fixture("box"), p = doc.presets.box;
    Object.assign(p, { label: true, scoop: true, screws: true, magnets: true,
      lettering: { ...defaultLettering, text: "M3", style: "raised" } });
    const upper = buildModel(fixture("custom")).translateZ(21);
    const plain = measureVolume(buildModel(doc));
    p.partition = { ...defaultPartition, enabled: true };
    const shape = buildModel(doc);
    expect(solidCount(shape)).toBe(1);
    expect(measureVolume(shape)).toBeGreaterThan(plain);
    expect(Math.abs(measureVolume(shape.intersect(upper) as typeof shape))).toBeLessThan(1e-5);
    checkSTL(binarySTL(modelMesh(shape)), 1e6);
    p.partition.enabled = false;
    expect(measureVolume(buildModel(doc))).toBeCloseTo(plain, 5);
    doc.mode = "custom";
    const flush = measureVolume(buildModel(doc));
    doc.presets.custom.partition = { ...defaultPartition, enabled: true };
    expect(measureVolume(buildModel(doc))).toBeCloseTo(flush, 5);
    // The label relief locally lowers even a shallow floor. The wall must
    // reach that lower surface where it crosses the front of the shelf.
    Object.assign(doc.presets.custom, { label: true, surfaceOffset: 0.5 });
    const relief = makeBox([-0.5, 8, 19.1], [0.5, 8.4, 20.4]);
    const shallow = buildModel(doc);
    expect(measureVolume(shallow.intersect(relief) as typeof shallow))
      .toBeCloseTo(measureVolume(relief), 5);
    checkSTL(binarySTL(modelMesh(shallow)));
  }, 30000);
  test("pocket floor supports extrusion, follows upstream depth edits, and accepts edge finishing", () => {
    const doc = fixture("custom"),
      top = 21;
    const s = sketchOnTop(doc, [circle(9)], top);
    doc.steps.push(s, { id: "cut", kind: "cut", sketch: s.id, depth: 5 });
    const nested = sketchOnTop(
      doc,
      [{ id: "r", kind: "rect", width: 6, height: 6, x: 0, y: 0 }],
      16,
    );
    doc.steps.push(nested, {
      id: "boss",
      kind: "extrude",
      sketch: nested.id,
      depth: 2,
    });
    const mesh = measured(doc),
      edge = Object.values(mesh.edges).find(
        (e) => Math.abs(e.midpoint[2] - 18) < 0.001 && e.type === "LINE",
      )!;
    expect(edge).toBeDefined();
    for (const kind of ["fillet", "chamfer"] as const) {
      doc.steps.push({ id: "finish", kind, edge, size: 0.5 });
      checkSTL(binarySTL(measured(doc)));
      doc.steps.pop();
    }
    (doc.steps[1] as { depth: number }).depth = 7;
    const updated = measured(doc);
    expect(
      Object.values(updated.faces).some(
        (f) => Math.abs(f.origin[2] - 16) < 0.001 && f.normal[2] > 0.999,
      ),
    ).toBe(true);
  }, 30000);
  test("a tangent sketch can cut the curved wall of an earlier pocket", () => {
    const doc = fixture("custom"),
      first = sketchOnTop(doc, [circle(9)], 21);
    doc.steps.push(first, {
      id: "pocket",
      kind: "cut",
      sketch: first.id,
      depth: 8,
    });
    const mesh = measured(doc);
    const wall = Object.values(mesh.faces).find(
      (f) => f.surface === "CYLINDRE" && Math.abs(f.origin[2] - 17) < 0.01,
    );
    expect(wall).toBeDefined();
    const tangent: Sketch = {
      kind: "sketch",
      id: "tangent",
      outline: [],
      entities: [circle(1.5)],
      face: {
        ...wall!,
        center: wall!.origin,
        origin: [0, 9, 17],
        normal: [0, -1, 0],
      },
    };
    doc.steps.push(tangent, {
      kind: "cut",
      sketch: tangent.id,
      depth: 2,
      id: "side-cut",
    });
    const cut = measured(doc);
    expect(cut.volume).toBeLessThan(mesh.volume);
    checkSTL(binarySTL(cut));
  }, 30000);
  test("dimensioned vectors and joined line-arc profiles generate pockets", () => {
    const doc = fixture("custom"),
      base = measureVolume(buildModel(doc));
    const entities: Entity[] = [
      { id: "e", kind: "ellipse", width: 8, height: 4, x: -10, y: 5 },
      { id: "p", kind: "polygon", radius: 3, sides: 5, angle: 0, x: 8, y: 5 },
      { id: "t", kind: "text", text: "A", size: 5, x: -2, y: 8 },
      {
        id: "path",
        kind: "path",
        x: -5,
        y: -8,
        segments: [
          { kind: "line", length: 10, angle: 2, constraint: "horizontal" },
          { kind: "arc", radius: 5, angle: 0, sweep: 180 },
        ],
      },
    ];
    const s = sketchOnTop(doc, entities, 21);
    doc.steps.push(s, { id: "cut", kind: "cut", sketch: s.id, depth: 2 });
    const mesh = measured(doc);
    expect(mesh.volume).toBeLessThan(base);
    checkSTL(binarySTL(mesh));
  }, 30000);
});

test("face-edge dimensions rebuild against a resized support and reach the STL", () => {
  const doc = fixture("custom"),
    hole = { ...circle(2), x: 6 },
    s = sketchOnTop(doc, [hole], 21);
  doc.steps.push(s, { id: "cut", kind: "cut", sketch: s.id, depth: 3 });
  const resolved: Record<string, Sketch> = {};
  buildModel(doc, resolved);
  const edge = resolved[s.id].boundary!.find(
    (e) =>
      e.type === "LINE" &&
      e.points.every((p) => Math.abs(p[0] - 20.75) < 0.001),
  )!;
  expect(edge).toBeDefined();
  s.relations = [
    {
      id: "d",
      kind: "distance",
      a: { entity: hole.id, handle: "center" },
      b: { edge: edge.index, type: edge.type },
      value: 7,
    },
  ];
  doc.presets.custom.cols = 2;
  const shape = buildModel(doc, resolved);
  expect(resolved[s.id].entities[0].x).toBeCloseTo(41.75 - 7, 4);
  const result = modelMesh(shape);
  expect(
    Object.values(result.faces).some(
      (f) =>
        Math.abs(f.origin[0] - 34.75) < 0.001 &&
        Math.abs(f.origin[2] - 18) < 0.001,
    ),
  ).toBe(true);
  checkSTL(binarySTL(result));
}, 30000);

test("flat and stackable boxes keep the requested working plane and label below the mating foot", () => {
  const doc = fixture("custom"),
    p = doc.presets.custom;
  const upper = buildModel(doc).translateZ(21);
  const upwardAt = (shape: ReturnType<typeof buildModel>, z: number) =>
    shape.faces.filter(
      (f) =>
        f.geomType === "PLANE" &&
        f.normalAt().normalized().z > 0.99999 &&
        Math.abs(f.center.z - z) < 0.00001,
    );
  for (const mode of ["box", "custom"] as const) {
    doc.mode = mode;
    const settings = doc.presets[mode];
    for (const edge of ["flat", "stackable"] as const) {
      Object.assign(settings, {
        topEdge: edge,
        surfaceOffset: 5.5,
        label: true,
      });
      const shape = buildModel(doc),
        size = checkSTL(binarySTL(modelMesh(shape)));
      expect(solidCount(shape)).toBe(1);
      expect(size[2]).toBeCloseTo(edge === "flat" ? 21 : 24.8, 4);
      expect(upwardAt(shape, 15.5).length).toBeGreaterThan(0);
      expect(upwardAt(shape, 20.9).length).toBeGreaterThan(0);
      if (edge === "stackable") {
        const seated = upper
          .clone()
          .translate((settings.cols - 1) * 21, (settings.rows - 1) * 21, 0);
        expect(
          Math.abs(measureVolume(shape.intersect(seated) as typeof shape)),
        ).toBeLessThan(0.0001);
        expect(
          measureVolume(
            shape.intersect(seated.clone().translateZ(-1)) as typeof shape,
          ),
        ).toBeGreaterThan(0.1);
      }
    }
  }
  for (const units of [1, 3]) {
    Object.assign(p, {
      units,
      topEdge: "stackable",
      surfaceOffset: 0,
      label: true,
    });
    const shape = buildModel(doc);
    expect(upwardAt(shape, units * 7 - 0.1).length).toBeGreaterThan(0);
    expect(upwardAt(shape, units * 7).length).toBeGreaterThan(0);
    checkSTL(binarySTL(modelMesh(shape)));
  }
}, 30000);

test("changing a flush cut-out to a recessed stackable box moves the sketch, pocket, and nested boss", () => {
  const doc = fixture("custom"),
    p = doc.presets.custom;
  const getSupport = (z: number) => {
    const mesh = modelMesh(buildModel(doc), 21);
    return Object.values(mesh.faces).find(
      (f) => f.normal[2] > 0.99999 && Math.abs(f.origin[2] - z) < 0.0001,
    )!;
  };
  const sketch: Sketch = {
    kind: "sketch",
    id: "deck",
    face: getSupport(21),
    entities: [circle(6)],
    outline: [],
  };
  expect(sketch.face.boxSurface).toBe(true);
  doc.steps.push(sketch, { id: "cut", kind: "cut", sketch: "deck", depth: 3 });
  const nested: Sketch = {
    kind: "sketch",
    id: "pocket-floor",
    face: getSupport(18),
    entities: [circle(2)],
    outline: [],
  };
  doc.steps.push(nested, {
    id: "boss",
    kind: "extrude",
    sketch: nested.id,
    depth: 1,
  });
  Object.assign(p, { topEdge: "stackable", surfaceOffset: 4, label: true });
  const resolved: Record<string, Sketch> = {},
    shape = buildModel(doc, resolved);
  expect(resolved.deck.face.origin).toEqual([
    sketch.face.origin[0],
    sketch.face.origin[1],
    17,
  ]);
  expect(resolved[nested.id].face.origin[2]).toBeCloseTo(14, 5);
  expect(
    shape.faces.some(
      (f) => f.geomType === "PLANE" && Math.abs(f.center.z - 15) < 0.0001,
    ),
  ).toBe(true);
  checkSTL(binarySTL(modelMesh(shape)));
}, 30000);

test("a dimension to the right edge follows the insert wall when a rim and label shelf are added", () => {
  const doc = fixture("custom"),
    p = doc.presets.custom,
    s = sketchOnTop(doc, [{ ...circle(1.5), x: 12 }], 21);
  doc.steps.push(s, { id: "cut", kind: "cut", sketch: s.id, depth: 2 });
  const resolved: Record<string, Sketch> = {};
  buildModel(doc, resolved);
  const old = resolved[s.id],
    edge = old.boundary!.find(
      (e) =>
        e.type === "LINE" &&
        e.points.every((pt) => Math.abs(pt[0] - 20.75) < 0.00001),
    )!;
  Object.assign(s, {
    face: old.face,
    boundary: old.boundary,
    relations: [
      {
        kind: "distance",
        id: "gap",
        a: { entity: s.entities[0].id, handle: "center" },
        b: { edge: edge.index, type: edge.type },
        value: 5,
      },
    ],
  });
  Object.assign(p, { topEdge: "stackable", surfaceOffset: 5, label: true });
  buildModel(doc, resolved);
  const updated = resolved[s.id];
  expect(updated.entities[0].x).toBeCloseTo(19.5 - 5, 4);
  expect(updated.entities[0].y).toBeCloseTo(0, 4);
  const gap = smartDimension(
    old.entities,
    old.boundary!,
    { entity: old.entities[0].id, curve: 0 },
    { edge: edge.index, type: edge.type },
  );
  if (gap?.kind !== "circleGap") throw Error("Expected a circle gap");
  s.relations = [{ ...gap, value: 3 }];
  buildModel(doc, resolved);
  expect(resolved[s.id].entities[0].x).toBeCloseTo(19.5 - 3 - 1.5, 4);
}, 30000);

test("the label tab and its relief stay inside the rounded box walls", () => {
  const inside = drawRectangle(39, 39, 2.5).sketchOnPlane("XY", 4.75).extrude(25);
  for (const mode of ["box", "custom"] as const) {
    const doc = fixture(mode),
      p = doc.presets[mode];
    for (const edge of ["flat", "stackable"] as const) {
      p.topEdge = edge;
      p.label = false;
      const plain = buildModel(doc);
      p.label = true;
      const labelled = buildModel(doc);
      // Deep boxes gain a shelf. Flush inserts also lose material above the shelf.
      const added = labelled.cut(plain),
        removed = plain.cut(labelled);
      expect(measureVolume(added) + measureVolume(removed)).toBeGreaterThan(1);
      for (const change of [added, removed])
        expect(Math.abs(measureVolume(change.cut(inside)))).toBeLessThan(1e-5);
    }
  }
}, 30000);

test("half tabs cover the center support and contain their own lettering and wall rib", () => {
  const doc = fixture("box"), p = doc.presets.box;
  Object.assign(p, { units: 5, wallThickness: 1.6, label: true, centerRib: true,
    sideRibs: true, colorTab: true, supportColor: "tab" });
  for (const tabWidth of ["left", "right"] as const) {
    const left = tabWidth === "left";
    p.tabWidth = tabWidth;
    p.lettering = { ...defaultLettering, text: "M4", style: left ? "colored" : "raised",
      material: left ? "box" : "transparent" };
    const ops: BodyOperation[] = [];
    const shape = buildModel(doc, undefined, ops);
    const parts = printBodies(shape, "Box", ops);
    const tab = parts.find(part => part.name === "Label tab")!;
    const ribs = parts.find(part => part.name === "Tab support")!;
    const letters = parts.find(part => part.name.endsWith("lettering"))!;
    const [lo, hi] = tab.shape.boundingBox.bounds;
    expect(hi[2] - lo[2]).toBeCloseTo(1.6, 5);
    expect(left ? hi[0] : -lo[0]).toBeCloseTo(0.8, 5);
    expect(solidCount(ribs.shape)).toBe(2);
    expect(letters.color).toBe(left ? bodyColor : transparentColor);
    const [start, end] = letters.shape.boundingBox.bounds;
    expect(left ? end[0] : -start[0]).toBeLessThan(0);
    expect(solidCount(shape)).toBe(1);
    for (const part of parts) checkSTL(binarySTL(part.shape.mesh(meshOptions)));
  }
}, 60000);

test("the center rib supports a separate wall-thick cap and clears both sides", () => {
  const doc = fixture("box"), p = doc.presets.box;
  Object.assign(p, { label: true, centerRib: true, colorTab: true, transparentTab: true });
  const operations: BodyOperation[] = [];
  const shape = buildModel(doc, undefined, operations);
  expect(solidCount(shape)).toBe(1);
  const parts = printBodies(shape, "Box", operations);
  const tab = parts.find(part => part.name === "Label tab")!;
  const [lo, hi] = tab.shape.boundingBox.bounds;
  expect(hi[2] - lo[2]).toBeCloseTo(1.25, 4);
  const section = makeBox([-15, 13, 18], [15, 14, 19]);
  const rib = parts[0].shape.intersect(section) as typeof shape;
  const [left, right] = rib.boundingBox.bounds;
  expect(left[0]).toBeCloseTo(-0.625, 5);
  expect(right[0]).toBeCloseTo(0.625, 5);
  expect(measureVolume(rib)).toBeCloseTo(1.25, 5);
  for (const part of parts) checkSTL(binarySTL(part.shape.mesh(meshOptions)));
  p.walls = { back: { kind: "window", width: 18 } };
  const windowed = buildModel(doc);
  const foot = makeBox([-15, 13, 7], [15, 14, 8]);
  expect(measureVolume(windowed.intersect(foot) as typeof shape)).toBeCloseTo(1.25, 5);
  checkSTL(binarySTL(windowed.mesh(meshOptions)));
}, 30000);

test("side wall ribs support the transparent tab and belong to the box", () => {
  const doc = fixture("box"), p = doc.presets.box;
  const pane = { kind: "transparent" as const, width: 18 };
  Object.assign(p, {
    label: true, centerRib: true, sideRibs: true, colorTab: true, transparentTab: true,
    walls: { left: pane, right: pane, front: pane },
  });
  const operations: BodyOperation[] = [];
  const shape = buildModel(doc, undefined, operations);
  expect(solidCount(shape)).toBe(1);
  const parts = printBodies(shape, "Box", operations);
  const frame = parts[0].shape;
  expect(solidCount(frame)).toBe(1);
  // Inside the straight walls, a horizontal section crosses three 1.25 mm ribs.
  const section = makeBox([-19.5, 13, 18], [19.5, 14, 19]);
  const ribs = frame.intersect(section) as typeof shape;
  expect(solidCount(ribs)).toBe(3);
  expect(measureVolume(ribs)).toBeCloseTo(3 * 1.25, 5);
  const [left, right] = ribs.boundingBox.bounds;
  expect(left[0]).toBeCloseTo(-19.5, 5);
  expect(right[0]).toBeCloseTo(19.5, 5);
  const below = makeBox([-19.5, 13, 7], [19.5, 14, 8]);
  expect(measureVolume(frame.intersect(below) as typeof shape)).toBeCloseTo(0, 5);
  expect(parts.filter(part => part.pane)).toHaveLength(3);
  expect(parts.reduce((v, part) => v + measureVolume(part.shape), 0)).toBeCloseTo(measureVolume(shape), 5);
  for (const part of parts) checkSTL(binarySTL(part.shape.mesh(meshOptions)));
  p.supportColor = "tab";
  const coloredOps: BodyOperation[] = [];
  const coloredShape = buildModel(doc, undefined, coloredOps);
  const colored = printBodies(coloredShape, "Box", coloredOps);
  const supports = colored.find(part => part.name === "Tab support")!;
  expect(supports.color).toBe(colored.find(part => part.name === "Label tab")!.color);
  expect(solidCount(supports.shape)).toBe(3);
  expect(measureVolume(supports.shape.intersect(section) as typeof shape)).toBeCloseTo(3 * 1.25, 5);
  expect(colored.reduce((v, part) => v + measureVolume(part.shape), 0)).toBeCloseTo(measureVolume(shape), 5);
  for (const part of colored) checkSTL(binarySTL(part.shape.mesh(meshOptions)));
}, 30000);

test("the label shelf on a stackable insert supports engraved sketch text", () => {
  const doc = fixture("custom");
  Object.assign(doc.presets.custom, {
    topEdge: "stackable",
    surfaceOffset: 4,
    label: true,
  });
  const solid = buildModel(doc),
    info = modelMesh(solid, 17);
  const shelf = Object.values(info.faces).find(
    (f) => Math.abs(f.origin[2] - 20.9) < 0.00001 && f.normal[2] > 0.99999,
  )!;
  expect(shelf).toBeDefined();
  doc.steps.push(
    {
      id: "label-text",
      kind: "sketch",
      face: shelf,
      outline: [],
      entities: [
        { id: "text", kind: "text", text: "M3", size: 4, x: -3, y: -1 },
      ],
    },
    { id: "engraving", kind: "cut", sketch: "label-text", depth: 0.3 },
  );
  const engraved = buildModel(doc);
  expect(measureVolume(engraved)).toBeLessThan(info.volume - 0.1);
  checkSTL(binarySTL(modelMesh(engraved)));
}, 30000);

test("a center-constrained hole on an asymmetric deck rebuilds at the center of the printed box", () => {
  const doc = fixture("custom"),
    p = doc.presets.custom;
  Object.assign(p, { topEdge: "stackable", surfaceOffset: 4, label: true });
  const hole = { ...circle(1.5), x: 5, y: -3 };
  const face = Object.values(modelMesh(buildModel(doc), 17).faces).find(
    (f) => f.boxSurface,
  )!;
  expect(Math.abs(face.origin[1])).toBeGreaterThan(0.1);
  const a = { entity: hole.id, handle: "center" };
  const sketch: Sketch = {
    id: "deck",
    kind: "sketch",
    face,
    outline: [],
    entities: [hole],
    relations: [
      { kind: "centerline", id: "h", a, b: { axis: "horizontal" } },
      { kind: "centerline", id: "v", a, b: { axis: "vertical" } },
    ],
  };
  doc.steps.push(sketch, {
    kind: "cut",
    id: "hole",
    sketch: sketch.id,
    depth: 2,
  });
  for (const offset of [4, 6]) {
    p.surfaceOffset = offset;
    const mesh = modelMesh(buildModel(doc));
    const floor = Object.values(mesh.faces).find(
      (f) =>
        f.normal[2] > 0.99999 &&
        Math.abs(f.origin[2] - (21 - offset - 2)) < 0.00001,
    );
    expect(floor).toBeDefined();
    expect(floor!.origin[0]).toBeCloseTo(0, 5);
    expect(floor!.origin[1]).toBeCloseTo(0, 5);
    checkSTL(binarySTL(mesh));
  }
}, 30000);

test("label text engraves at the specified depth, size and alignment", () => {
  const doc = fixture("custom"),
    p = doc.presets.custom;
  p.label = true;
  const blank = measureVolume(buildModel(doc));
  p.lettering = { ...defaultLettering, text: "   " };
  expect(measureVolume(buildModel(doc))).toBeCloseTo(blank, 5);
  p.lettering.text = "B8";
  p.lettering.height = 0.8;
  const widths: number[] = [];
  for (const [align, size] of [
    ["left", 4],
    ["center", 6],
    ["right", 4],
  ] as const) {
    Object.assign(p.lettering, { align, fontSize: size });
    const shape = buildModel(doc);
    expect(measureVolume(shape)).toBeLessThan(blank);
    const floors = shape.faces.filter(
      (f) =>
        f.geomType === "PLANE" &&
        f.normalAt().z > 0.999 &&
        Math.abs(f.center.z - 20.1) < 1e-5,
    );
    expect(floors).toHaveLength(2);
    const left = Math.min(...floors.map((f) => f.boundingBox.bounds[0][0]));
    const right = Math.max(...floors.map((f) => f.boundingBox.bounds[1][0]));
    if (align === "left") expect(left).toBeCloseTo(-16, 3);
    if (align === "center") expect((left + right) / 2).toBeCloseTo(0, 3);
    if (align === "right") expect(right).toBeCloseTo(16, 3);
    widths.push(right - left);
    // Curved glyphs can have distinct STL vertices less than 0.0001 mm apart.
    checkSTL(binarySTL(modelMesh(shape)), 1e6);
  }
  expect(widths[1] / widths[0]).toBeCloseTo(1.5, 4);
  expect(widths[2]).toBeCloseTo(widths[0], 4);
  p.lettering.fontSize = 100;
  expect(() => buildModel(doc)).toThrow("too large for the label tab");
  p.label = false;
  expect(measureVolume(buildModel(doc))).toBeCloseTo(
    measureVolume(buildModel(fixture("custom"))),
    5,
  );
}, 30000);

test("colored lettering fills the engraving flush and exports its own 3MF material", () => {
  const doc = fixture("custom"), p = doc.presets.custom;
  p.label = true;
  p.colorTab = p.colorTopEdge = true;
  p.tabColor = "#eebb66";
  p.topEdgeColor = "#338877";
  const blank = measureVolume(buildModel(doc));
  p.lettering = { ...defaultLettering, text: "B8", font: "IBM Plex Mono Bold",
    align: "right", padding: { right: 3, front: 2 }, height: 0.8, color: "#32b986" };
  const engraved = buildModel(doc);
  p.lettering.style = "colored";
  const operations: BodyOperation[] = [];
  const solid = buildModel(doc, {}, operations);
  expect(measureVolume(solid)).toBeCloseTo(blank, 5);
  checkSTL(binarySTL(modelMesh(solid)));
  const parts = printBodies(solid, "Box", operations);
  expect(parts.map(part => part.name)).toEqual(["Box", "Colored lettering", "Top edge", "Label tab"]);
  const [base, inlay] = parts;
  expect(parts.filter(part => part !== inlay).reduce((sum, part) => sum + measureVolume(part.shape), 0))
    .toBeCloseTo(measureVolume(engraved), 5);
  expect(measureVolume(inlay.shape)).toBeCloseTo(blank - measureVolume(engraved), 5);
  expect(measureVolume(inlay.shape.intersect(base.shape) as typeof solid)).toBeCloseTo(0, 5);
  const [lo, hi] = inlay.shape.boundingBox.bounds;
  expect(hi[0]).toBeCloseTo(13, 3);
  expect((lo[1] + hi[1]) / 2).toBeCloseTo(15, 3);
  expect(lo[2]).toBeCloseTo(20.1, 5);
  expect(hi[2]).toBeCloseTo(20.9, 5);
  const meshes = parts.map(({ name, shape, color }) => ({ name, color, ...shape.mesh(meshOptions) }));
  const tabMesh = meshes.find(mesh => mesh.name === "Label tab")!;
  const tabHeights = tabMesh.vertices.filter((_, index) => index % 3 === 2);
  expect(Math.max(...tabHeights)).toBeCloseTo(20.9, 5);
  expect(Math.min(...tabHeights)).toBeCloseTo(19.65, 5);
  meshes.forEach(mesh => checkSTL(binarySTL(mesh), 1e6));
  const xml = strFromU8(unzipSync(threeMF("Box", meshes))["3D/3dmodel.model"]);
  expect(xml).toContain('displaycolor="#32B986"');
  expect(xml).toContain('displaycolor="#338877"');
  expect(xml).toContain('displaycolor="#EEBB66"');
  expect(xml).toContain('name="Top edge" pid="6" pindex="2"');
  expect(xml).toContain('name="Label tab" pid="6" pindex="3"');
  expect(xml).toContain('name="Box" pid="6" pindex="0"');
  expect(xml).toContain('name="Colored lettering" pid="6" pindex="1"');
  expect(xml).toContain('<components>' + parts.map((_, i) => `<component objectid="${i + 1}"/>`).join("") + '</components>');

  // A later pocket through the entire label also removes the material assignment.
  const pocket = sketchOnTop(doc, [{
    id: "shelf-pocket", kind: "rect", x: 0, y: 0, width: 35, height: 9,
  }], hi[2]);
  doc.steps.push(pocket, { id: "cut", kind: "cut", sketch: pocket.id, depth: 1 });
  const revised: BodyOperation[] = [];
  const cut = buildModel(doc, {}, revised);
  expect(printBodies(cut, "Box", revised).map(part => part.name)).toEqual(["Box", "Top edge", "Label tab"]);
}, 30000);

test("raised label lettering retains its Z height and clears a stacked box even at 1U", () => {
  const doc = fixture("box"),
    p = doc.presets.box;
  Object.assign(p, {
    label: true,
    units: 1,
    screws: true,
    lettering: {
      ...defaultLettering,
      text: "M3",
      style: "raised",
      height: 0.6,
    },
  });
  const shape = buildModel(doc);
  const surface = (z: number) =>
    shape.faces.filter(
      (f) =>
        f.geomType === "PLANE" &&
        f.normalAt().z > 0.999 &&
        Math.abs(f.center.z - z) < 1e-5,
    );
  expect(surface(6.3).length).toBeGreaterThan(0);
  expect(surface(6.9)).toHaveLength(2);
  expect(solidCount(shape)).toBe(1);
  checkSTL(binarySTL(modelMesh(shape)));
  const upper = buildModel(fixture("custom")).translateZ(7);
  expect(
    Math.abs(measureVolume(shape.intersect(upper) as typeof shape)),
  ).toBeLessThan(1e-4);
  p.topEdge = "flat";
  const flat = buildModel(doc);
  expect(checkSTL(binarySTL(modelMesh(flat)))[2]).toBeCloseTo(7.5, 4);
}, 30000);

test("label font changes the printable glyphs while preserving legacy Barlow labels", () => {
  const doc = fixture("custom"),
    p = doc.presets.custom;
  p.label = true;
  p.lettering = { ...defaultLettering, text: "i1", align: "right" };
  delete p.lettering.font;
  const legacyVolume = measureVolume(buildModel(doc));
  const volumes = new Set<number>();
  for (const font of labelFonts) {
    p.lettering.font = font;
    const shape = buildModel(doc);
    const volume = measureVolume(shape);
    if (font === "Barlow") expect(volume).toBeCloseTo(legacyVolume, 6);
    volumes.add(Number(volume.toFixed(5)));
    const floors = shape.faces.filter(
      (f) =>
        f.geomType === "PLANE" &&
        Math.abs(f.center.z - 20.3) < 1e-5 &&
        f.normalAt().z > 0.999,
    );
    expect(
      Math.max(...floors.map((f) => f.boundingBox.bounds[1][0])),
    ).toBeCloseTo(16, 3);
    checkSTL(binarySTL(modelMesh(shape)), 1e6);
  }
  expect(volumes.size).toBe(labelFonts.length);
}, 30000);

test("two sketch text shapes use independent fonts in the same cut", () => {
  const doc = fixture("custom");
  const left: Extract<Entity, { kind: "text" }> = {
    id: "left",
    kind: "text",
    text: "I",
    size: 6,
    x: -10,
    y: 0,
  };
  const right: typeof left = {
    ...left,
    id: "right",
    x: 4,
    font: "IBM Plex Mono Bold",
  };
  const sketch = sketchOnTop(doc, [left, right], 21);
  doc.steps.push(sketch, {
    kind: "cut",
    id: "letter-cut",
    sketch: sketch.id,
    depth: 1,
  });
  function areas() {
    const shape = buildModel(doc);
    checkSTL(binarySTL(modelMesh(shape)));
    const floors = shape.faces.filter(
      (f) =>
        f.geomType === "PLANE" &&
        Math.abs(f.center.z - 20) < 1e-5 &&
        f.normalAt().z > 0.999,
    );
    expect(floors).toHaveLength(2);
    return floors
      .sort((a, b) => a.center.x - b.center.x)
      .map((f) => measureArea(f));
  }
  const [barlow, monoBold] = areas();
  expect(barlow).not.toBeCloseTo(monoBold, 3);
  left.font = "IBM Plex Mono Bold";
  right.font = "Barlow";
  const [newLeft, newRight] = areas();
  expect(newLeft).toBeCloseTo(monoBold, 5);
  expect(newRight).toBeCloseTo(barlow, 5);
}, 30000);

test("sketch text cuts and extrusions align independently to their baseline anchors", () => {
  const doc = fixture("custom");
  const entities: Extract<Entity, { kind: "text" }>[] = [
    { id: "legacy", kind: "text", text: "AV", size: 5, x: -9, y: -12 },
    {
      id: "center",
      kind: "text",
      text: " IV ",
      size: 4,
      font: "IBM Plex Mono Bold",
      align: "center",
      x: 4,
      y: 0,
    },
    {
      id: "right",
      kind: "text",
      text: "VI  ",
      size: 6,
      font: "Barlow Bold",
      align: "right",
      x: 8,
      y: 10,
    },
  ];
  const sketch = sketchOnTop(doc, entities, 21);
  doc.steps.push(sketch);
  for (const kind of ["cut", "extrude"] as const) {
    doc.steps.push({ id: "letters", kind, sketch: sketch.id, depth: 1 });
    const shape = buildModel(doc);
    checkSTL(binarySTL(modelMesh(shape)), 1e6);
    const z = kind === "cut" ? 20 : 22;
    const faces = shape.faces.filter(
      (f) =>
        f.geomType === "PLANE" &&
        Math.abs(f.center.z - z) < 1e-5 &&
        f.normalAt().z > 0.999,
    );
    for (const e of entities) {
      const font = getFont(e.font ?? "Barlow");
      const width = font.getAdvanceWidth(e.text, e.size);
      const shift =
        e.align === "right" ? width : e.align === "center" ? width / 2 : 0;
      const ink = font.getPath(e.text, 0, 0, e.size).getBoundingBox();
      const bounds = faces
        .filter((f) => f.center.y >= e.y && f.center.y < e.y + e.size)
        .map((f) => f.boundingBox.bounds);
      expect(bounds).toHaveLength(2);
      expect(Math.min(...bounds.map((b) => b[0][0]))).toBeCloseTo(
        e.x - shift + ink.x1,
        3,
      );
      expect(Math.max(...bounds.map((b) => b[1][0]))).toBeCloseTo(
        e.x - shift + ink.x2,
        3,
      );
      expect(Math.min(...bounds.map((b) => b[0][1]))).toBeCloseTo(
        e.y - ink.y2,
        3,
      );
    }
    doc.steps.pop();
  }
}, 30000);

test("3MF keeps only surviving extrusions as closed parts in one aligned assembly", () => {
  const doc = fixture("custom");
  const sketch = sketchOnTop(doc, [circle(5)], 21);
  doc.steps.push(sketch, { id: "boss", kind: "extrude", sketch: sketch.id, depth: 3 });
  const upper = sketchOnTop(doc, [circle(7)], 24);
  doc.steps.push(upper, { id: "trim", kind: "cut", sketch: upper.id, depth: 1 });
  const operations: BodyOperation[] = [];
  const shape = buildModel(doc, {}, operations);
  const parts = printBodies(shape, "Box", operations);
  expect(parts.map(part => part.name)).toEqual(["Box", "Top edge", "Extrusion 2"]);
  expect(measureVolume(parts[2].shape)).toBeCloseTo(Math.PI * 25 * 2, 4);
  expect(parts.reduce((sum, p) => sum + measureVolume(p.shape), 0)).toBeCloseTo(measureVolume(shape), 4);
  const file = threeMF("Box", parts.map(p => ({ name: p.name, ...p.shape.mesh(meshOptions) })));
  const entries = unzipSync(file);
  expect(Object.keys(entries).sort()).toEqual(["3D/3dmodel.model", "[Content_Types].xml", "_rels/.rels"]);
  const xml = strFromU8(entries["3D/3dmodel.model"]);
  expect(xml).toContain('<components>' + parts.map((_, i) => `<component objectid="${i + 1}"/>`).join("") + '</components>');
  expect(xml).toContain('<build><item objectid="4"/></build>');
  for (const [mesh] of xml.matchAll(/<mesh>.*?<\/mesh>/g)) {
    const edges = new Map<string, number>();
    for (const [, a, b, c] of mesh.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"\/>/g)) {
      for (const pair of [[a, b], [b, c], [c, a]]) {
        const key = pair.sort().join(",");
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    expect(edges.size).toBeGreaterThan(0);
    expect([...edges.values()].every(count => count === 2)).toBe(true);
  }
  doc.steps.push({ id: "remove", kind: "cut", sketch: upper.id, depth: 4 });
  const revised: BodyOperation[] = [];
  const cut = buildModel(doc, {}, revised);
  expect(printBodies(cut, "Box", revised).map(p => p.name)).toEqual(["Box", "Top edge"]);
}, 30000);

test("open ends clear the rim down to the floor and round only the neighboring walls", () => {
  const doc = fixture("box"), p = doc.presets.box;
  p.partition = { ...defaultPartition, enabled: true };
  p.scoop = true;
  for (const edge of ["flat", "stackable"] as const) {
    p.topEdge = edge;
    const top = edge === "flat" ? 21 : 24.8;
    for (const cornerRadius of [0, 6]) {
      p.walls = { front: { kind: "open", cornerRadius } };
      const operations: BodyOperation[] = [];
      const body = buildModel(doc, {}, operations);
      expect(solidCount(body)).toBe(1);
      const probe = (x: number, y: number, z: number) =>
        measureVolume(body.intersect(makeBox([x, y, z], [x + 0.2, y + 0.2, z + 0.2])) as typeof body);
      expect(measureVolume(body.intersect(makeBox([-21, -21, 6.8], [21, -17, top + 1])) as typeof body)).toBeCloseTo(0, 6);
      expect(probe(5, -20.6, 6.6)).toBeCloseTo(0.008, 6);
      expect(probe(5, -16, 7)).toBeCloseTo(0, 6);
      expect(probe(0, -16.9, 20.7)).toBeCloseTo(0.008, 6);
      for (const x of [-20.7, 20.5]) {
        expect(probe(x, -16.9, top - 1)).toBeCloseTo(cornerRadius ? 0 : 0.008, 6);
        expect(probe(x, -16.9, top - 7)).toBeCloseTo(0.008, 6);
        expect(probe(x, -10.9, top - 0.3)).toBeCloseTo(0.008, 6);
      }
      const parts = printBodies(body, "Box", operations);
      expect(parts.reduce((v, part) => v + measureVolume(part.shape), 0)).toBeCloseTo(measureVolume(body), 4);
      checkSTL(binarySTL(body.mesh(meshOptions)));
    }
  }
}, 30000);

test("adjacent open ends keep a single printable insert with a fitted corner radius", () => {
  const doc = fixture("custom"), p = doc.presets.custom;
  p.surfaceOffset = 4;
  const open = { kind: "open", cornerRadius: 12 } as const;
  p.walls = { left: open, back: open, right: { kind: "window", width: 40 } };
  const shape = buildModel(doc);
  expect(solidCount(shape)).toBe(1);
  checkSTL(binarySTL(shape.mesh(meshOptions)));
}, 15000);

test("wall cut-outs open the full rim and wall with tangent arcs and no pane", () => {
  const doc = fixture("box"), p = doc.presets.box;
  const cut = { kind: "cutout", width: 26, topRadius: 2, bottomRadius: 3 } as const;
  for (const angle of [0, 15]) {
    p.walls = { front: { ...cut, angle } };
    const operations: BodyOperation[] = [];
    const body = buildModel(doc, {}, operations);
    expect(solidCount(body)).toBe(1);
    expect(printBodies(body, "Box", operations).map(p => p.name)).toEqual(["Box", "Top edge"]);
    const probe = (x: number, z: number, width = 0.1, height = 0.1) =>
      measureVolume(body.intersect(makeBox([x, -20.75, z], [x + width, -18, z + height])) as typeof body);
    expect(probe(-1, 6.8, 2, 18)).toBeCloseTo(0, 6);
    expect(probe(0, 6.6)).toBeGreaterThan(0);
    expect(probe(11.9, 24.7)).toBeCloseTo(0, 6);
    expect(probe(11.9, 23)).toBeGreaterThan(0);
    expect(probe(9, 12) > 0).toBe(angle > 0);
    if (!angle) {
      expect(probe(10.5, 6.9)).toBeGreaterThan(0);
      expect(probe(10.5, 9.8)).toBeCloseTo(0, 6);
    }
    checkSTL(binarySTL(body.mesh(meshOptions)));
  }
}, 15000);

test("offset cut-outs move right as seen from outside and leave the requested sill", () => {
  const doc = fixture("box"), p = doc.presets.box;
  const cut = { kind: "cutout", width: 12, offset: 8, bottomOffset: 4, angle: 8, topRadius: 1, bottomRadius: 1 } as const;
  p.walls = { front: cut, right: cut, back: cut, left: cut };
  const body = buildModel(doc);
  const probe = (x: number, y: number, z: number) =>
    measureVolume(body.intersect(makeBox([x - 0.1, y - 0.1, z], [x + 0.1, y + 0.1, z + 0.2])) as typeof body);
  for (const [x, y] of [[8, -20], [20, 8], [-8, 20], [-20, -8]]) {
    expect(probe(x, y, 10.8)).toBeCloseTo(0, 6);
    expect(probe(x, y, 10.6)).toBeCloseTo(0.008, 6);
    expect(probe(y, x, 12)).toBeCloseTo(0.008, 6);
  }
  checkSTL(binarySTL(body.mesh(meshOptions)));
}, 15000);

test("a full cut-out clears the front scoop while a shorter cut leaves a sill", () => {
  const doc = fixture("box"), p = doc.presets.box;
  const cut = { kind: "cutout", width: 20, topRadius: 0, bottomRadius: 0 } as const;
  p.scoop = true;
  p.topEdge = "flat";
  p.walls = { front: cut, right: { ...cut, depth: 8 } };
  const body = buildModel(doc);
  const overlap = (lo: [number, number, number], hi: [number, number, number]) =>
    measureVolume(body.intersect(makeBox(lo, hi)) as typeof body);
  expect(overlap([-9, -21, 6.8], [9, -8, 21])).toBeCloseTo(0, 6);
  expect(overlap([11, -19, 7], [12, -18, 8])).toBeCloseTo(1, 6);
  // The scoop shifts the usable span on the right wall toward the back.
  expect(overlap([19, -5, 13], [21, 13, 21])).toBeCloseTo(0, 6);
  expect(overlap([19.5, -5, 12], [20.75, 13, 13])).toBeCloseTo(22.5, 6);
  checkSTL(binarySTL(body.mesh(meshOptions)));
}, 15000);

test("wall patterns engrave or perforate and a glass pane slides from above into retaining guides", () => {
  const doc = fixture("box"), p = doc.presets.box;
  const plain = measureVolume(buildModel(doc));
  const feature = { kind: "pattern", pattern: "hexagon", finish: "engraved" } as const;
  p.walls = { front: feature };
  const engraved = buildModel(doc);
  const engraving = plain - measureVolume(engraved);
  expect(engraving).toBeGreaterThan(0);
  p.walls.front = { kind: "pattern", pattern: "hexagon", finish: "through" };
  const perforated = buildModel(doc);
  expect(plain - measureVolume(perforated)).toBeGreaterThan(engraving);
  const area = wallArea(p, "box", "front");
  const [u] = patternLayout(area, feature).centers.at(-1)!;
  // Front-wall u runs toward -X. Probe the notch right at the crown.
  const outerTip = makeBox([-u - 0.1, area.outer, area.top - 0.15], [-u + 0.1, area.outer + 0.4, area.top]);
  const innerTip = makeBox([-u - 0.1, area.outer + 0.45, area.top - 0.15], [-u + 0.1, area.outer + 0.6, area.top]);
  expect(measureVolume(engraved.intersect(outerTip) as typeof engraved)).toBeCloseTo(0, 7);
  expect(measureVolume(engraved.intersect(innerTip) as typeof engraved)).toBeCloseTo(0.2 * 0.15 * 0.15, 7);
  expect(measureVolume(perforated.intersect(innerTip) as typeof perforated)).toBeCloseTo(0, 7);
  expect(solidCount(perforated)).toBe(1);
  checkSTL(binarySTL(perforated.mesh(meshOptions)));
  p.walls = { right: { kind: "window", width: 18, thickness: 1.5 } };
  const frame = buildModel(doc);
  const outer = 20.75, seat = 6.8 + 0.65;
  const overlap = (lo: [number, number, number], hi: [number, number, number]) =>
    measureVolume(frame.intersect(makeBox(lo, hi)) as typeof frame);
  // Sweep the entire pane, including its running clearance, through the rim.
  expect(overlap([outer - 2.55, -9.2, seat], [outer - 0.65, 9.2, 35])).toBeCloseTo(0, 6);
  expect(overlap([outer - 2, -9, seat - 0.4], [outer - 1, 9, seat])).toBeCloseTo(18 * 0.4, 6);
  for (const y of [-8.8, 8.3]) {
    // Both lips retain the glass below the seat; only the outer lip follows
    // the thin crown at this depth above it.
    for (const depth of [0.2, 2.7])
      expect(overlap([outer - depth - 0.2, y, 19], [outer - depth, y + 0.5, 20])).toBeCloseTo(0.1, 6);
    expect(overlap([outer - 0.4, y, 24], [outer - 0.2, y + 0.5, 24.8])).toBeCloseTo(0.08, 6);
    expect(overlap([outer - 2.9, y, 24], [outer - 2.7, y + 0.5, 24.8])).toBeCloseTo(0, 6);
  }
  expect(overlap([outer - 2.9, -7, 23], [outer + 0.1, 7, 25])).toBeCloseTo(0, 6);
  // Just beyond the slot, the rail end retains both tapers and the land.
  expect(overlap([outer - 4, 9.3, 21], [outer, 9.8, 24.8])).toBeCloseTo(
    0.5 * (0.7 * 2.25 + 1.8 * 1.9 + 1.3 * 1.25), 6,
  );
  checkSTL(binarySTL(frame.mesh(meshOptions)));
}, 30000);

test("a second box seats over the glass guides and installed pane", () => {
  const upper = buildModel(fixture("box"));
  for (const [units, thickness, topAboveSeat] of [[1, 0.3, 2.85], [3, 1, 0.35], [1, 3, -0.2]]) {
    const doc = fixture("box"), p = doc.presets.box;
    p.units = units;
    p.walls = { front: { kind: "window", width: 18, thickness } };
    const area = wallArea(p, "box", "front");
    const { seatZ, cutHeight } = glassWindowFit(area, thickness);
    expect(cutHeight).toBeGreaterThan(1);
    expect(seatZ + cutHeight).toBeCloseTo(area.nominal + topAboveSeat, 6);
    // Place the pane at the innermost end of its available running clearance.
    const glass = makeBox([-9, area.outer + 1.05, seatZ], [9, area.outer + 1.05 + thickness, seatZ + cutHeight]);
    const stacked = upper.clone().translateZ(area.nominal);
    const frame = buildModel(doc);
    expect(measureVolume(frame.intersect(stacked) as typeof frame)).toBeCloseTo(0, 6);
    expect(measureVolume(glass.intersect(stacked) as typeof frame)).toBeCloseTo(0, 6);
    expect(measureVolume(glass.intersect(frame) as typeof frame)).toBeCloseTo(0, 6);
    expect(solidCount(frame)).toBe(1);
  }
  const flat = { ...fixture("box").presets.box, topEdge: "flat" as const };
  const area = wallArea(flat, "box", "front");
  const { seatZ, cutHeight } = glassWindowFit(area, 3);
  expect(seatZ + cutHeight).toBe(area.top);
}, 30000);

test("custom panes keep their own edge, and shorter glass retains a top-loading slot", () => {
  const doc = fixture("box"), p = doc.presets.box;
  p.units = 4;
  p.scoop = true;
  p.walls = {
    back: { kind: "transparent", width: 19.1, paneHeight: 10, fixedEdge: "bottom" },
    front: { kind: "transparent", width: 18, paneHeight: 8, fixedEdge: "top" },
    right: { kind: "window", width: 16, paneHeight: 9 },
  };
  const ops: BodyOperation[] = [];
  const solid = buildModel(doc, undefined, ops);
  const parts = printBodies(solid, "Box", ops);
  for (const [side, lo, hi] of [["back", 6.8, 16.8], ["front", 23.8, 31.8]] as const) {
    const pane = parts.find(part => part.name === `Transparent window (${side})`)!;
    const bounds = pane.shape.boundingBox.bounds;
    expect(bounds[0][2]).toBeCloseTo(lo, 5);
    expect(bounds[1][2]).toBeCloseTo(hi, 5);
    checkSTL(binarySTL(pane.shape.mesh(meshOptions)));
  }
  const frame = parts[0].shape;
  const volume = (lo: [number, number, number], hi: [number, number, number]) =>
    measureVolume(frame.intersect(makeBox(lo, hi)) as typeof solid);
  expect(volume([-1, 20, 17], [1, 20.5, 23])).toBeCloseTo(6, 5);
  expect(volume([-1, -19, 7], [1, -18, 8])).toBeCloseTo(2, 5);
  const { seatZ } = glassWindowFit(wallArea(p, "box", "right"), 1, 9);
  expect(seatZ).toBeCloseTo(19.35, 5);
  expect(volume([19, -1, seatZ], [20, 1, 32])).toBeCloseTo(0, 5);
  expect(volume([19, -1, seatZ - 0.5], [20, 1, seatZ])).toBeCloseTo(1, 5);
  checkSTL(binarySTL(solid.mesh(meshOptions)));
}, 30000);

test("offset transparent panes leave solid wall on both sides of their height", () => {
  const doc = fixture("box"), p = doc.presets.box;
  const pane = { kind: "transparent" as const, width: 18, paneHeight: 8, verticalOffset: 3 };
  p.walls = { front: pane, back: { ...pane, fixedEdge: "top" } };
  const ops: BodyOperation[] = [];
  const solid = buildModel(doc, undefined, ops);
  const parts = printBodies(solid, "Box", ops);
  for (const [side, y, z] of [["front", -20.5, 9.8], ["back", 20, 13.8]] as const) {
    const panel = parts.find(part => part.name === `Transparent window (${side})`)!.shape;
    const [lo, hi] = panel.boundingBox.bounds;
    expect(lo[2]).toBeCloseTo(z, 5);
    expect(hi[2]).toBeCloseTo(z + 8, 5);
    for (const dz of [-1, 4, 8.5]) {
      const sample = makeBox([-1, y, z + dz], [1, y + 0.5, z + dz + 0.5]);
      // The upper border may be part of the separately printed stacking rim.
      const opaque = parts.filter(part => !part.pane).reduce((sum, part) =>
        sum + measureVolume(part.shape.intersect(sample) as typeof solid), 0);
      expect(opaque).toBeCloseTo(dz === 4 ? 0 : 0.5, 5);
    }
    checkSTL(binarySTL(panel.mesh(meshOptions)));
  }
  checkSTL(binarySTL(parts[0].shape.mesh(meshOptions)));
}, 30000);

test("a Cut-out pocket still cuts the floor behind the scoop and raised glass window", () => {
  const doc = fixture("custom"), p = doc.presets.custom;
  Object.assign(p, { units: 4, surfaceOffset: 20 });
  const face = Object.values(modelMesh(buildModel(doc), 8).faces).find((f) => f.boxSurface)!;
  const sketch: Sketch = { id: "deck", kind: "sketch", face, entities: [circle(3)], outline: [] };
  doc.steps = [sketch, { id: "pocket", kind: "cut", sketch: sketch.id, depth: 2 }];
  p.scoop = true;
  p.walls = { front: { kind: "window", width: 18, aboveScoop: true, scoopGap: 1 } };
  const area = wallArea(p, "custom", "front");
  expect(area.bottom).toBeCloseTo(8 + 14 + 1, 5);
  const shape = buildModel(doc);
  const sample = makeBox([-1, area.outer + 2, 9], [1, area.outer + 3, 11]);
  expect(measureVolume(shape.intersect(sample) as typeof shape)).toBeCloseTo(4, 5);
  const uncut = buildModel({ ...doc, steps: [] });
  expect(measureVolume(uncut) - measureVolume(shape)).toBeCloseTo(18 * Math.PI, 5);
  expect(solidCount(shape)).toBe(1);
  checkSTL(binarySTL(modelMesh(shape)));
}, 30000);

test("a raised front window preserves the scoop under the pane and adjusts glass guides", () => {
  const doc = fixture("box"), p = doc.presets.box;
  p.units = 5;
  p.scoop = true;
  p.partition = { ...defaultPartition, enabled: true };
  for (const kind of ["transparent", "window"] as const) {
    const front = { kind, width: 18, aboveScoop: true, scoopGap: kind === "transparent" ? 0 : 2 };
    p.walls = { front };
    const area = wallArea(p, "box", "front");
    const ops: BodyOperation[] = [];
    const shape = buildModel(doc, undefined, ops);
    const [frame, pane] = printBodies(shape, "Box", ops);
    const scoop = makeBox([3, area.outer + 2, 7], [4, area.outer + 3, 10]);
    expect(measureVolume(frame.shape.intersect(scoop) as typeof shape)).toBeCloseTo(3, 6);
    if (kind === "transparent") {
      expect(pane.shape.boundingBox.bounds[0][2]).toBeCloseTo(20.8, 5);
      checkSTL(binarySTL(pane.shape.mesh(meshOptions)));
    } else {
      const { seatZ, cutHeight } = glassWindowFit(area);
      expect(seatZ).toBeCloseTo(23.45, 5);
      expect(cutHeight).toBeGreaterThan(10);
      const slot = makeBox([3, area.outer + 0.8, seatZ - 1], [4, area.outer + 1.2, seatZ + 1]);
      expect(measureVolume(shape.intersect(slot) as typeof shape)).toBeCloseTo(0.4, 5);
    }
    checkSTL(binarySTL(frame.shape.mesh(meshOptions)));
  }
}, 30000);

test("a transparent front pane clears the full finger scoop only across its width", () => {
  const doc = fixture("box"), p = doc.presets.box;
  p.scoop = true;
  p.walls = { front: { kind: "transparent", width: 18 } };
  for (const topEdge of ["flat", "stackable"] as const) {
    p.topEdge = topEdge;
    const ops: BodyOperation[] = [];
    const solid = buildModel(doc, undefined, ops);
    const [frame, pane] = printBodies(solid, "Box", ops);
    const area = wallArea(p, "box", "front");
    const thickness = 1.25;
    const opening = makeBox([-9, area.outer + thickness, area.bottom], [9, area.outer + 15, area.top]);
    expect(measureVolume(solid.intersect(opening) as typeof solid)).toBeCloseTo(0, 6);
    for (const x of [-10.5, 9.5]) {
      const scoop = makeBox([x, area.outer + 2, area.bottom + 0.5], [x + 1, area.outer + 3, area.bottom + 1.5]);
      expect(measureVolume(frame.shape.intersect(scoop) as typeof solid)).toBeCloseTo(1, 6);
    }
    expect(pane.name).toBe("Transparent window (front)");
    expect(measureVolume(pane.shape)).toBeCloseTo(18 * (thickness * (area.top - area.bottom) - 0.65 ** 2 / 2), 5);
    const tip = makeBox([-9, area.outer, area.top - 0.65], [9, area.outer + thickness, area.top]);
    expect(measureVolume(solid.intersect(tip) as typeof solid)).toBeCloseTo(18 * 0.65 * (1.25 + 0.6) / 2, 5);
    for (const shape of [solid, frame.shape, pane.shape]) checkSTL(binarySTL(shape.mesh(meshOptions)));
  }
}, 30000);

test("transparent windows and colored lettering are individually printable aligned parts", () => {
  const doc = fixture("custom"), p = doc.presets.custom;
  Object.assign(p, { units: 5, surfaceOffset: 25, topEdge: "stackable", label: true });
  p.colorTab = p.transparentTab = true;
  p.lettering = { ...defaultLettering, text: "M", style: "colored" };
  const oldPane = { kind: "transparent" as const, width: 18, height: 8 };
  p.walls = {
    left: oldPane,
    front: { ...oldPane, width: 20 },
    right: { kind: "pattern", pattern: "diamond", finish: "through" },
  };
  const ops: BodyOperation[] = [];
  const solid = buildModel(doc, {}, ops);
  const parts = printBodies(solid, "Box", ops);
  expect(parts.map(part => part.name)).toEqual([
    "Box", "Colored lettering", "Transparent window (front)", "Transparent window (left)", "Top edge", "Label tab",
  ]);
  // The rectangular pane body ends in a 45-degree bevel across the inside top edge.
  for (const [part, axis, width] of [[parts[2], 1, 20], [parts[3], 0, 18]] as const) {
    const [lo, hi] = part.shape.boundingBox.bounds;
    expect(hi[axis] - lo[axis]).toBeCloseTo(1.25, 5);
    expect(lo[2]).toBeCloseTo(10, 5);
    expect(hi[2]).toBeCloseTo(38.8, 5);
    expect(measureVolume(part.shape)).toBeCloseTo(width * (1.25 * 28.8 - 0.65 ** 2 / 2), 5);
  }
  // The opaque frame must not leave the stacking lip behind the clear pane.
  const behindPane = makeBox([-9, -19.5, 33], [9, -18.15, 38.8]);
  expect(measureVolume(solid.intersect(behindPane) as typeof solid)).toBeCloseTo(0, 6);
  const upper = buildModel(fixture("box")).translateZ(35);
  expect(measureVolume(solid.intersect(upper) as typeof solid)).toBeCloseTo(0, 6);
  const meshes = parts.map(({ name, shape, color }) => {
    const mesh = shape.mesh(meshOptions);
    checkSTL(binarySTL(mesh));
    return { ...mesh, name, color };
  });
  const xml = strFromU8(unzipSync(threeMF("Box", meshes))["3D/3dmodel.model"]);
  expect(xml).toContain('name="Transparent window (front)"');
  expect(xml).toContain('name="Transparent window (left)"');
  expect(xml).toContain('<base name="Transparent" displaycolor="#99D7E554"/>');
  expect(xml).toContain('name="Label tab" pid="8" pindex="3"');
  expect(parts.reduce((v, part) => v + measureVolume(part.shape), 0)).toBeCloseTo(measureVolume(solid), 5);
  for (const pane of parts.filter(part => part.pane))
    expect(measureVolume(pane.shape.intersect(parts[0].shape) as typeof solid)).toBeCloseTo(0, 5);
}, 30000);

test("a 1U flush insert exports a through pattern connected to an open backing channel", () => {
  const doc = fixture("custom"), p = doc.presets.custom;
  p.units = 1;
  p.walls = { front: { kind: "pattern", pattern: "diamond", finish: "through", size: "large" } };
  const perforated = buildModel(doc);
  expect(solidCount(perforated)).toBe(1);
  checkSTL(binarySTL(perforated.mesh(meshOptions)));
  // A top-down probe just inside the front wall reaches the shoulder.
  const exit = makeBox([-10, -19.4, 4.76], [10, -18.6, 8]);
  expect(measureVolume(perforated.intersect(exit) as typeof perforated)).toBeCloseTo(0, 6);
}, 30000);

test("linked sketch diameters and symmetric centers drive both exported pockets", () => {
  const doc = fixture("custom");
  const base = measureVolume(buildModel(doc));
  const left = { ...circle(2), x: -9 }, right = { ...circle(3), x: 7 };
  const sketch = sketchOnTop(doc, [left, right], 21);
  const a = { entity: left.id, curve: 0 }, b = { entity: right.id, curve: 0 };
  const center = { entity: left.id, handle: "center" };
  const size = { id: "size", kind: "diameter" as const, a, value: 8 };
  sketch.relations = [
    { id: "pin", kind: "fix", a: center, position: [-9, 0] },
    { id: "equal", kind: "equal", a, b },
    { id: "mirror", kind: "symmetric", a: center,
      b: { entity: right.id, handle: "center" }, axis: { axis: "vertical" } },
    size,
  ];
  doc.steps.push(sketch, { id: "cut", kind: "cut", sketch: sketch.id, depth: 3 });
  const resolved: Record<string, Sketch> = {};
  for (const diameter of [8, 10]) {
    size.value = diameter;
    const shape = buildModel(structuredClone(doc), resolved);
    expect(resolved[sketch.id].entities[1].x).toBeCloseTo(9, 4);
    expect(base - measureVolume(shape)).toBeCloseTo(6 * Math.PI * (diameter / 2) ** 2, 2);
    checkSTL(binarySTL(modelMesh(shape)));
  }
}, 30000);

test("construction shapes drive a pocket and boss without adding material or cuts", () => {
  const doc = fixture("custom");
  const base = measureVolume(buildModel(doc));
  const guide: Entity = {
    kind: "rect", id: "guide", x: 0, y: 0, width: 20, height: 12, construction: true,
  };
  const helper = { ...circle(8), construction: true };
  const hole = circle(2);
  const sketch = sketchOnTop(doc, [guide, helper, hole], 21);
  sketch.relations = [
    { id: "fix", kind: "fix", a: { entity: guide.id }, shape: guide },
    { id: "mid", kind: "midpoint", a: { entity: hole.id, handle: "center" },
      b: { entity: guide.id, curve: 0 } },
  ];
  const resolved: Record<string, Sketch> = {};
  for (const kind of ["cut", "extrude"] as const) {
    doc.steps = [sketch, { kind, id: "feature", sketch: sketch.id, depth: 3 }];
    const shape = buildModel(structuredClone(doc), resolved);
    expect(resolved[sketch.id].entities[2].y).toBeCloseTo(-6, 4);
    expect(measureVolume(shape) - base).toBeCloseTo((kind === "cut" ? -1 : 1) * 12 * Math.PI, 3);
    checkSTL(binarySTL(modelMesh(shape)));
  }
}, 30000);

test("parameter expressions rebuild the exported pocket when the bin width changes", () => {
  const doc = fixture("custom");
  const hole = circle(2);
  const sketch = sketchOnTop(doc, [hole], 21);
  sketch.variables = [{ name: "bore", expression: "binWidth / 5" }];
  sketch.relations = [
    { id: "radius", kind: "radius", a: { entity: hole.id, curve: 0 },
      name: "holeRadius", expression: "bore / 2", value: 2 },
    { id: "x", kind: "xPosition", a: { entity: hole.id, handle: "center" },
      expression: "holeRadius + 1 mm", value: 0 },
  ];
  for (const cols of [1, 2]) {
    doc.presets.custom.cols = cols;
    doc.steps = [];
    const base = measureVolume(buildModel(doc));
    doc.steps = [sketch, { kind: "cut", id: "cut", depth: 2, sketch: sketch.id }];
    const resolved: Record<string, Sketch> = {};
    const shape = buildModel(structuredClone(doc), resolved);
    const radius = (42 * cols - 0.5) / 10;
    expect(resolved[sketch.id].entities[0].x).toBeCloseTo(radius + 1, 4);
    expect(base - measureVolume(shape)).toBeCloseTo(2 * Math.PI * radius ** 2, 2);
    checkSTL(binarySTL(modelMesh(shape)));
  }
}, 30000);

test("linked copies and offsets reach the exported solid without duplicating source profiles", () => {
  const doc = fixture("custom");
  const base = measureVolume(buildModel(doc));
  const hole = { ...circle(2), x: -10 };
  const sketch = sketchOnTop(doc, [hole], 21);
  doc.steps = [sketch, { kind: "cut", id: "cut", depth: 2, sketch: sketch.id }];
  const src = { id: "gen", sources: [hole.id] };
  sketch.variables = [{ name: "pitch", expression: "10 mm" }];
  for (const [generator, area] of [
    [
      {
        ...src,
        kind: "linear",
        count: "3",
        rows: "1",
        spacing: "pitch",
        angle: "0",
        rowSpacing: "10",
      },
      12,
    ],
    [
      {
        ...src,
        kind: "circular",
        count: "4",
        sweep: "360",
        centerX: "0",
        centerY: "0",
        rotate: true,
      },
      16,
    ],
    [{ ...src, kind: "offset", distance: "-0.5", guide: false }, 2.25],
  ] as const) {
    sketch.generators = [generator];
    const shape = buildModel(doc);
    expect(base - measureVolume(shape)).toBeCloseTo(area * Math.PI * 2, 2);
    checkSTL(binarySTL(modelMesh(shape)));
  }
}, 30000);

test("a projected face edge follows a wider deck and drives a cut without cutting the guide", () => {
  const doc = fixture("custom"),
    hole = { ...circle(2), x: 13 };
  const sketch = sketchOnTop(doc, [hole], 21);
  doc.steps = [sketch];
  const resolved: Record<string, Sketch> = {};
  buildModel(doc, resolved);
  sketch.boundary = resolved[sketch.id].boundary;
  const edge = sketch.boundary!.find(
    (e) =>
      e.type === "LINE" &&
      e.points.every((p) => Math.abs(p[0] - 20.75) < 0.001),
  )!;
  const guide = projectEdge(edge);
  sketch.entities.push(guide);
  sketch.relations = [
    {
      id: "gap",
      kind: "distance",
      a: { entity: hole.id, handle: "center" },
      b: { entity: guide.id, curve: 0 },
      value: 7,
    },
  ];
  doc.presets.custom.cols = 2;
  doc.steps.push({ id: "cut", kind: "cut", depth: 2, sketch: sketch.id });
  const shape = buildModel(doc, resolved);
  expect(resolved[sketch.id].entities[1].x).toBeCloseTo(41.75, 4);
  expect(resolved[sketch.id].entities[0].x).toBeCloseTo(34.75, 4);
  checkSTL(binarySTL(modelMesh(shape)));
}, 30000);

describe("grid features", () => {
  test("adjusting minimal filament changes both the straight rails and curved diamond walls", () => {
    const doc = fixture("grid"), p = doc.presets.grid;
    p.cols = p.rows = 2;
    p.gridFeatures = [{ kind: "minimal-filament", id: "light", thickness: 1.2 }];
    const shape = buildModel(doc);
    checkSTL(binarySTL(modelMesh(shape)));
    expect(solidCount(shape)).toBe(1);
    expect(measureLength(shape.intersect(makeLine([21, -3, 1], [21, 3, 1])))).toBeCloseTo(2.4, 4);
    for (const z of [0.2, 1, 3.5, 4.6])
      expect(measureLength(shape.intersect(makeLine([4, 4, z], [0, 0, z])))).toBeCloseTo(1.2, 4);
  }, 60000);

  for (const [cols, rows] of [[1, 1], [1, 2], [3, 2]]) {
    test(`minimal filament keeps a watertight ${cols}×${rows} grid with seated corners`, () => {
      const doc = fixture("grid"), p = doc.presets.grid;
      Object.assign(p, { cols, rows });
      const standard = measureVolume(buildModel(doc));
      p.gridFeatures = [{ kind: "minimal-filament", id: "light" }];
      const shape = buildModel(doc);
      expect(solidCount(shape)).toBe(1);
      // A single cell saves material only along the rails.
      expect(measureVolume(shape)).toBeLessThan(standard * (cols * rows === 1 ? 0.6 : 0.56));
      const size = checkSTL(binarySTL(modelMesh(shape)));
      expect(size[0]).toBeCloseTo(cols * 42);
      expect(size[1]).toBeCloseTo(rows * 42);
      expect(size[2]).toBeCloseTo(4.65);
      const probe = (x: number, y: number, low = -1, high = 6) => measureVolume(shape.intersect(
        makeBox([x - 0.1, y - 0.1, low], [x + 0.1, y + 0.1, high]),
      ));
      expect(probe(-cols * 21 + 2, -rows * 21 + 21)).toBeCloseTo(0, 6);
      expect(probe(-cols * 21 + 2, -rows * 21 + 2)).toBeGreaterThan(0.1);
      if (rows > 1) expect(probe(-cols * 21 + 0.5, 0)).toBeCloseTo(0, 6);
      if (cols === 3) {
        expect(probe(-21, 0)).toBeCloseTo(0, 6);
        expect(probe(21, 0)).toBeCloseTo(0, 6);
        expect(probe(0, 0)).toBeGreaterThan(0.1);
        // The diamond reaches along the rails, stays clear of the diagonal
        // seat and narrows toward the top of the socket.
        expect(probe(25, 0, 1, 2)).toBeCloseTo(0, 6);
        expect(probe(23.5, 2.5, 1, 2)).toBeGreaterThan(0.03);
        expect(probe(25, 0, 3.8, 4.2)).toBeGreaterThan(0.01);
        // Measure the solid along radii of the socket corner on both
        // chamfers and on the vertical section between them.
        for (const [z, r] of [[0.2, 1.3], [1.5, 1.8], [3.5, 2.8], [4.6, 3.9]]) {
          for (const angle of [35, 45, 55]) {
            const a = angle * Math.PI / 180;
            const ray = makeLine([25, 4, z], [25 - (r + 0.9) * Math.cos(a), 4 - (r + 0.9) * Math.sin(a), z]);
            expect(measureLength(shape.intersect(ray))).toBeCloseTo(0.8, 4);
          }
        }
      }
    }, 60000);
  }

  for (const style of ["flat", "box-fitting"] as const) {
    test(`corner holders seat a ${style} grid without interference`, () => {
      const doc = fixture("grid");
      const p = doc.presets.grid;
      p.gridFeatures = [{
        id: "w", kind: "wall", sides: ["left", "right", "front", "back"],
        height: 24, thickness: 2.4, radius: 5, cornerLayerHolder: true,
        holderHeight: style === "flat" ? 7 : 15,
        holderReach: { front: 18, back: 14, left: 9, right: 12 },
      }];
      const tray = buildModel(doc);
      expect(solidCount(tray)).toBe(1);
      const crown = style === "flat" ? 35.65 : 43.65;
      expect(checkSTL(binarySTL(tray.mesh(meshOptions)))[2]).toBeCloseTo(crown, 4);
      p.gridFeatures = style === "flat" ? [] : [{ id: "b", kind: "stackable-bottom", style, sectionLength: 10 }];
      const upper = buildModel(doc);
      // A floating or interfering foot fails one of these two checks.
      const seat = style === "flat" ? crown : crown - 3.8;
      const overlap = (z: number) => measureVolume(tray.intersect(upper.clone().translateZ(z)));
      expect(overlap(seat)).toBeCloseTo(0, 5);
      expect(overlap(seat - 0.05)).toBeGreaterThan(1);
    }, 30000);
  }
  test("two stackable walls mate at their outer corners without closing the grid", () => {
    const doc = fixture("grid");
    const p = doc.presets.grid;
    p.offsets = { left: 3, right: 0, front: 0, back: 5 };
    p.gridFeatures = [{
      id: "w", kind: "wall", sides: ["left", "right", "front", "back"],
      height: 24, thickness: 2.4, radius: 5, stackable: true, cornerLayerHolder: true, holderFit: "wall",
    }];
    const tray = buildModel(doc);
    expect(solidCount(tray)).toBe(1);
    expect(checkSTL(binarySTL(tray.mesh(meshOptions)))[2]).toBeCloseTo(38.45, 4);
    // A box seats at Z=0 and the outside bevel starts in that same plane.
    const bin = buildModel(fixture("box"));
    expect(measureVolume(tray.intersect(bin))).toBeCloseTo(0, 5);
    expect(measureVolume(tray.intersect(bin.clone().translateZ(-0.5)))).toBeGreaterThan(0.1);
    expect(measureLength(tray.intersect(makeLine([19, 0, -1], [19, 0, 0.5])))).toBeCloseTo(0.5, 5);
    // Both ends of the front-right shelf taper at 45 degrees. The
    // uncut shelf would fill both probes for their entire 4 mm length.
    for (const distance of [10, 11]) {
      const x = 21 - distance;
      const end = 12 + 1.25 - distance;
      expect(measureLength(tray.intersect(makeLine([x, -20, 34.5], [x, -16, 34.5])))).toBeCloseTo(end - 1, 5);
      expect(measureLength(tray.intersect(makeLine([20, -x, 34.5], [16, -x, 34.5])))).toBeCloseTo(end - 1, 5);
    }
    const overlap = (x: number, z: number) => measureVolume(tray.intersect(tray.clone().translate([x, 0, z])));
    expect(overlap(0, 34.65)).toBeCloseTo(0, 5);
    expect(overlap(0, 34.6)).toBeGreaterThan(1);
    expect(overlap(0.5, 34.65)).toBeGreaterThan(0.1);
    expect(measureLength(tray.intersect(makeLine([0, 0, -1], [0, 0, 10])))).toBe(0);
  }, 60000);
  test("a flush stackable wall keeps a solid toe beside slim sockets and edge-only offsets", () => {
    const doc = fixture("grid");
    const p = doc.presets.grid;
    p.cols = 2;
    p.offsets = { left: 6, right: 0, front: 0, back: 0 };
    p.gridFeatures = [
      { id: "slim", kind: "minimal-filament", thickness: 0.4 },
      { id: "w", kind: "wall", sides: ["left", "right", "front", "back"],
        height: 24, thickness: 0.8, radius: 4.6, stackable: true },
    ];
    const grid = buildModel(doc);
    expect(solidCount(grid)).toBe(1);
    expect(checkSTL(binarySTL(grid.mesh(meshOptions)))[2]).toBeCloseTo(28.65, 4);
    // The thin tip is 0.4 mm wide at Z=0 and grows at 45 degrees.
    for (const [x, sign] of [[-48, 1], [42, -1]]) {
      const probe = makeLine([x, 0, 0.1], [x + 3 * sign, 0, 0.1]);
      expect(measureLength(grid.intersect(probe))).toBeCloseTo(0.5, 4);
    }
    const web = makeLine([-2, 0, 0.1], [2, 0, 0.1]);
    expect(measureLength(grid.intersect(web))).toBeCloseTo(0.8, 4);
  }, 60000);
  test("flat grid holders support the perimeter and locate it with 0.25 mm of play", () => {
    const doc = fixture("grid");
    const upper = buildModel(doc);
    doc.presets.grid.gridFeatures = [{
      id: "w", kind: "wall", sides: ["left", "right", "front", "back"],
      height: 24, thickness: 2.4, radius: 5, cornerLayerHolder: true, holderFit: "flat",
    }];
    const tray = buildModel(doc);
    expect(solidCount(tray)).toBe(1);
    expect(checkSTL(binarySTL(tray.mesh(meshOptions)))[2]).toBeCloseTo(38.45, 4);
    const overlap = (x: number, y: number, z = 34.65) =>
      measureVolume(tray.intersect(upper.clone().translate([x, y, z])));
    expect(overlap(0, 0)).toBeCloseTo(0, 5);
    expect(overlap(0, 0, 34.6)).toBeGreaterThan(1);
    expect(overlap(0.24, 0)).toBeCloseTo(0, 5);
    expect(overlap(0.26, 0)).toBeGreaterThan(0.1);
    // The corner arc has the same radial allowance as a straight edge.
    expect(overlap(0.17, 0.17)).toBeCloseTo(0, 5);
    expect(overlap(0.2, 0.2)).toBeGreaterThan(0.01);
  }, 30000);
  test("box-fitting rails clear adjacent box lips while full edges span a single box", () => {
    const doc = fixture("grid");
    doc.presets.grid.cols = 2;
    const lower = fixture("box");
    const single = buildModel(lower).translateX(-21);
    lower.presets.box.cols = 2;
    const wide = buildModel(lower);
    for (const style of ["full-edges", "corners-only", "box-fitting"] as const) {
      doc.presets.grid.gridFeatures = [{ id: "b", kind: "stackable-bottom", style, sectionLength: 32 }];
      const upper = buildModel(doc).translateZ(21);
      expect(solidCount(upper)).toBe(1);
      expect(checkSTL(binarySTL(upper.mesh(meshOptions)))[2]).toBeCloseTo(9.4, 4);
      expect(measureVolume(upper.intersect(wide))).toBeCloseTo(0, 5);
      const volume = measureVolume(upper.intersect(single));
      if (style === "full-edges") expect(volume).toBeGreaterThan(1);
      else expect(volume).toBeCloseTo(0, 5);
    }
  }, 30000);
  test("selected sockets stay open through a chamfered floor", () => {
    const doc = fixture("grid"), p = doc.presets.grid;
    p.cols = 3;
    p.gridFeatures = [{
      id: "f", kind: "floor", thickness: 1.6, includeOffsets: false,
      color: "#257493", chamfer: 0.6,
    }];
    const full = measureVolume(buildModel(doc));
    p.gridFeatures[0].openCells = [[0, 0], [2, 0], [2, 1]];
    const ops: BodyOperation[] = [];
    const tray = buildModel(doc, undefined, ops);
    const socketArea = 36.2 ** 2 - (4 - Math.PI) * 1.1 ** 2;
    expect(full - measureVolume(tray)).toBeCloseTo(2 * socketArea * 1.6, 4);
    expect(solidCount(tray)).toBe(1);
    checkSTL(binarySTL(modelMesh(tray)));
    const parts = printBodies(tray, "Base grid", ops);
    expect(parts).toHaveLength(2);
    for (const part of parts) checkSTL(binarySTL(part.shape.mesh(meshOptions)));
  }, 30000);
  test("floor extends below the sockets and exports a separate colored 3MF layer", () => {
    const doc = fixture("grid"),
      p = doc.presets.grid;
    const base = measureVolume(buildModel(doc));
    const area = 42 * 42 - (4 - Math.PI) * 3.8 ** 2;
    p.gridFeatures = [
      {
        id: "f",
        kind: "floor",
        thickness: 2,
        includeOffsets: true,
        chamfer: 0,
        color: "#223344",
      },
    ];
    const operations: BodyOperation[] = [];
    const shape = buildModel(doc, undefined, operations);
    expect(measureVolume(shape) - base).toBeCloseTo(area * 2, 4);
    expect(solidCount(shape)).toBe(1);
    expect(checkSTL(binarySTL(modelMesh(shape)))[2]).toBeCloseTo(6.65, 4);
    const parts = printBodies(shape, "Base grid", operations);
    expect(parts).toHaveLength(2);
    expect(parts[1].color).toBe("#223344");
    expect(measureVolume(parts[0].shape)).toBeCloseTo(base, 4);
    const file = threeMF(
      "Base grid",
      parts.map((part) => ({
        ...part.shape.mesh(meshOptions),
        name: part.name,
        color: part.color,
      })),
    );
    const xml = strFromU8(unzipSync(file)["3D/3dmodel.model"]);
    expect(xml).toContain("#223344");
  }, 30000);
  for (const style of ["grip", "tee"] as const) {
    test(`handle fillets round both faces of the ${style} and export a closed STL`, () => {
      const doc = fixture("grid");
      const p = doc.presets.grid;
      const handle = {
        id: "h", kind: "handle" as const, style, side: "front" as const,
        width: 23, height: 15, offset: 0, radius: 5, thickness: 4, fillet: 0,
      };
      p.gridFeatures = [handle];
      const plain = measureVolume(buildModel(doc));
      handle.fillet = 1;
      const model = buildModel(doc);
      expect(solidCount(model)).toBe(1);
      expect(measureVolume(model)).toBeLessThan(plain);
      const z = style === "grip" ? 27.65 : 23.65;
      const mesh = modelMesh(model);
      expect(checkSTL(binarySTL(mesh))[2]).toBeCloseTo(z, 4);
      const topYs = mesh.vertices.filter((_, i, a) =>
        i % 3 === 1 && Math.abs(a[i + 1] - z) < 0.001,
      );
      expect(Math.min(...topYs)).toBeCloseTo(-23, 3);
      expect(Math.max(...topYs)).toBeCloseTo(-22, 3);
      p.gridFeatures = [
        { ...handle, barRadius: 0, baseThickness: 0, fillet: 5 },
        { id: "w", kind: "wall", sides: ["front"], height: 12, thickness: 2, radius: 4 },
      ];
      const onWall = buildModel(doc);
      expect(solidCount(onWall)).toBe(1);
      expect(checkSTL(binarySTL(modelMesh(onWall)))[2]).toBeCloseTo(35.65, 4);
    }, 30000);
  }
  for (const style of ["ring", "disc", "vee", "hooks"] as const) {
    test(`${style} handle exports a centered, watertight profile above the wall`, () => {
      const doc = fixture("grid");
      doc.presets.grid.gridFeatures = [
        { id: "w", kind: "wall", sides: ["back"], height: 10, thickness: 2.4, radius: 5 },
        {
          id: "h", kind: "handle", style, side: "back", width: 58, height: 15,
          offset: 2, radius: 7, diameter: 26, vWidth: 28, vHeight: 16,
          hookWidth: 28, hookHeight: 16, curlRadius: 2,
          thickness: 4, fillet: 1, stemWidth: style === "vee" ? 14 : 6,
        },
      ];
      const model = buildModel(doc);
      expect(solidCount(model)).toBe(1);
      const mesh = modelMesh(model);
      const top = 29.65 + (style === "vee" || style === "hooks" ? 16 : 26);
      // The tessellation need not put a vertex exactly at the crown of the arc.
      expect(Math.abs(checkSTL(binarySTL(mesh))[2] - top)).toBeLessThan(meshOptions.tolerance);
      const tips = mesh.vertices.filter((_, i, a) =>
        i % 3 === 0 && Math.abs(a[i + 2] - top) < 0.01,
      );
      const reach = style === "vee" ? 12 : style === "hooks" ? 8 : 0;
      expect(Math.min(...tips)).toBeCloseTo(-2 - reach, 0);
      expect(Math.max(...tips)).toBeCloseTo(-2 + reach, 0);
      if (style === "vee") {
        const cap = makeBox([-3, 21.5, top - 3], [-1, 23, top - 1]);
        expect(measureVolume(model.intersect(cap))).toBeCloseTo(6, 3);
        // The entire stem continues past the bottom of the V, but its
        // center must not plug the lower point of the opening.
        const joint = top - 14;
        const stem = makeBox([-8.9, 22, joint], [4.9, 22.4, joint + 1.5]);
        const opening = makeBox([-2.5, 22, joint + 4], [-1.5, 22.4, joint + 5]);
        expect(measureVolume(model.intersect(stem))).toBeCloseTo(13.8 * 0.4 * 1.5, 3);
        expect(measureVolume(model.intersect(opening))).toBeCloseTo(0, 3);
      }
    }, 30000);
  }
  test("a quarter-turn adds the matching arc length to both exported hook tips", () => {
    const doc = fixture("grid");
    const f = {
      id: "h", kind: "handle" as const, style: "hooks" as const, side: "front" as const,
      width: 58, height: 15, offset: 0, radius: 7, hookWidth: 28, hookHeight: 16,
      thickness: 4, curlRadius: 2, arcAngle: 90, fillet: 0,
    };
    doc.presets.grid.gridFeatures = [f];
    const quarter = measureVolume(buildModel(doc));
    f.arcAngle = 180;
    const half = buildModel(doc);
    // Two 90° extensions at 4 mm centerline radius, each 4 mm wide and 3 mm deep.
    expect(measureVolume(half) - quarter).toBeCloseTo(Math.PI * 4 * 4 * 3, 4);
    expect(solidCount(half)).toBe(1);
    checkSTL(binarySTL(modelMesh(half)));
  }, 30000);
  test("a reverse L on the grip projects from the top and leaves the opening clear", () => {
    const doc = fixture("grid");
    doc.presets.grid.gridFeatures = [{
      id: "h", kind: "handle", style: "grip", side: "front", width: 20, height: 18,
      radius: 5, offset: 0, fillet: 1, topTab: true, tabLength: 10, tabThickness: 3,
    }];
    const model = buildModel(doc);
    expect(solidCount(model)).toBe(1);
    const size = checkSTL(binarySTL(modelMesh(model)));
    expect(size[1]).toBeCloseTo(42 + 3 + 10, 1);
    expect(size[2]).toBeCloseTo(4.65 + 4 + 18 + 4, 3);
    const probe = (y: number, z: number) => makeBox([-2, y, z], [2, y + 1, z + 1]);
    expect(measureVolume(model.intersect(probe(-32, 29.5)))).toBeCloseTo(4);
    expect(measureVolume(model.intersect(probe(-32, 24)))).toBeCloseTo(0);
    expect(measureVolume(model.intersect(probe(-23, 16)))).toBeCloseTo(0);
    // The top straight ends at x = 10. The grip itself extends to x = 14.
    const corner = makeBox([10.1, -30, 29], [14, -25, 34]);
    expect(measureVolume(model.intersect(corner))).toBeCloseTo(0);
    const straight = makeBox([8, -30, 29], [9, -25, 30]);
    expect(measureVolume(model.intersect(straight))).toBeCloseTo(5);
  }, 30000);
  test("a curved wall-mounted ring and horizontal tab export as a single watertight solid", () => {
    const doc = fixture("grid");
    doc.presets.grid.gridFeatures = [
      { id: "wall", kind: "wall", height: 10, thickness: 2, radius: 4, sides: ["left"] },
      { id: "h", kind: "handle", style: "ring", side: "left", width: 20, height: 14,
        radius: 4, diameter: 26, offset: 0, fillet: 0.8, curveOut: true,
        curveAngle: 45, bendRadius: 8, topTab: true, tabLength: 14, tabThickness: 3 },
    ];
    const model = buildModel(doc);
    expect(solidCount(model)).toBe(1);
    const size = checkSTL(binarySTL(modelMesh(model)));
    expect(size[0]).toBeGreaterThan(42 + 40);
    const crown = 14.65 + (10 - 0.8 + 14 + 26 - 0.8) * Math.SQRT1_2 + 0.8;
    expect(size[2]).toBeCloseTo(crown, 2);
  }, 30000);
  test("curved pull bends outside the grid and exports a watertight wall joint", () => {
    const doc = fixture("grid");
    const p = doc.presets.grid;
    const pull = {
      id: "pull", kind: "handle", style: "pull", side: "right",
      width: 30, height: 18, thickness: 4, radius: 7, offset: 1, fillet: 1,
    } as const;
    p.gridFeatures = [pull];
    const upright = buildModel(doc);
    expect(solidCount(upright)).toBe(1);
    const size = checkSTL(binarySTL(modelMesh(upright)));
    expect(size[0]).toBeCloseTo(42 + 18, 1);
    expect(size[2]).toBeCloseTo(4.65 + 18 + 16, 1);
    p.gridFeatures = [
      { ...pull, bendAngle: 180, bendRadius: 8 },
      { id: "wall", kind: "wall", height: 12, thickness: 2, radius: 4, sides: ["right"] },
    ];
    const hooked = buildModel(doc);
    expect(solidCount(hooked)).toBe(1);
    const bent = checkSTL(binarySTL(modelMesh(hooked)));
    expect(bent[0]).toBeCloseTo(42 + 24, 1);
    expect(bent[2]).toBeCloseTo(4.65 + 12 + 18 + 12, 1);
    // The returned tip is solid, with room for fingers underneath the bend.
    const probe = (x: number) => makeBox([x, 0, 35], [x + 1, 2, 36]);
    expect(measureVolume(hooked.intersect(probe(42)))).toBeCloseTo(2);
    expect(measureVolume(hooked.intersect(probe(32)))).toBeCloseTo(0);
  }, 30000);
  test("T profile exports a single watertight solid on a grid or a wall", () => {
    const doc = fixture("grid");
    const p = doc.presets.grid;
    const tee = {
      id: "tee", kind: "handle", style: "tee", side: "right",
      width: 30, height: 16, stemWidth: 8, thickness: 5,
      radius: 7, barRadius: 2, offset: 1,
    } as const;
    p.gridFeatures = [tee];
    const model = buildModel(doc);
    expect(solidCount(model)).toBe(1);
    expect(checkSTL(binarySTL(modelMesh(model)))[2]).toBeCloseTo(25.65, 4);
    p.gridFeatures.push({
      id: "wall", kind: "wall", height: 10, thickness: 2.4,
      radius: 4, sides: ["right"],
    });
    const withWall = buildModel(doc);
    expect(solidCount(withWall)).toBe(1);
    expect(checkSTL(binarySTL(modelMesh(withWall)))[2]).toBeCloseTo(35.65, 4);
  }, 30000);
  test("raised handles, wall openings and partial walls give a connected watertight tray", () => {
    const doc = fixture("grid"),
      p = doc.presets.grid;
    const grip = {
      id: "h",
      kind: "handle",
      style: "grip",
      side: "front",
      width: 58,
      height: 18,
      offset: 0,
      radius: 7,
    } as const;
    p.gridFeatures = [grip];
    const handleOnly = buildModel(doc);
    expect(solidCount(handleOnly)).toBe(1);
    expect(checkSTL(binarySTL(modelMesh(handleOnly)))[1]).toBeCloseTo(45, 4);
    p.gridFeatures = [{ ...grip, thickness: 6, baseThickness: 0 }];
    const flush = buildModel(doc);
    expect(solidCount(flush)).toBe(1);
    expect(checkSTL(binarySTL(modelMesh(flush)))[2]).toBeCloseTo(28.65, 4);
    p.gridFeatures = [grip];
    p.gridFeatures.push({
      id: "w",
      kind: "wall",
      thickness: 2.4,
      radius: 5,
      height: 24,
      sides: ["left", "front", "right", "back"],
    });
    const full = buildModel(doc);
    expect(solidCount(full)).toBe(1);
    const [x, y, z] = checkSTL(binarySTL(modelMesh(full)));
    expect(x).toBeCloseTo(46.8, 4);
    expect(y).toBeCloseTo(46.8, 4);
    expect(z).toBeCloseTo(54.65, 4);
    p.offsets = { left: 8, right: 3, front: 0, back: 4 };
    p.fill = "edge";
    p.gridFeatures = [
      {
        id: "f",
        kind: "floor",
        thickness: 1.6,
        includeOffsets: true,
        chamfer: 0.4,
      },
      {
        id: "w",
        kind: "wall",
        thickness: 2.4,
        radius: 5,
        height: 24,
        sides: ["left", "front", "right"],
      },
      { ...grip, side: "right", offset: 3 },
      { ...grip, id: "slot", side: "left", style: "cutout" },
    ];
    const partial = buildModel(doc);
    expect(solidCount(partial)).toBe(1);
    const [width, depth, height] = checkSTL(binarySTL(modelMesh(partial)));
    expect(width).toBeCloseTo(57.8, 4);
    expect(depth).toBeCloseTo(48.4, 4);
    expect(height).toBeCloseTo(56.25, 4);
    p.gridFeatures.pop();
    expect(measureVolume(buildModel(doc))).toBeGreaterThan(
      measureVolume(partial),
    );
  }, 60000);
});

describe("grid hardware", () => {
  const floor = {
    id: "f",
    kind: "floor",
    thickness: 4,
    chamfer: 0,
    includeOffsets: true,
    color: "#359286",
  } as const;
  const mount = {
    id: "m",
    kind: "mounts",
    placement: "all",
    seat: "countersink",
    diameter: 3.4,
    head: 6.4,
    depth: 3,
    x: 0,
    y: 0,
  } as const;
  const magnets = {
    id: "p",
    kind: "magnets",
    placement: "all",
    diameter: 6.5,
    pitch: 26,
    depth: 2.4,
    pattern: "four",
  } as const;
  const feet = {
    id: "r",
    kind: "feet",
    placement: "corners",
    diameter: 8,
    depth: 1.2,
    height: 2,
    inset: 15,
    style: "recess",
  } as const;
  test("corner tabs leave an open center and four recessed through holes per socket", () => {
    const doc = fixture("grid"), p = doc.presets.grid;
    p.cols = 2;
    p.gridFeatures = [floor];
    const base = measureVolume(buildModel(doc));
    p.gridFeatures.push({
      ...mount, layout: "tabs", seat: "counterbore", head: 6.5, depth: 2.4,
    });
    const shape = buildModel(doc);
    expect(solidCount(shape)).toBe(1);
    const tab = (18.1 - 13 + 4.5) ** 2 - (1 - Math.PI / 4) * 4.5 ** 2;
    const window = 36.2 ** 2 - 4 * tab;
    const bore = Math.PI * (3.25 ** 2 * 2.4 + 1.7 ** 2 * (floor.thickness - 2.4));
    expect(base - measureVolume(shape)).toBeCloseTo(
      2 * (window * floor.thickness + 4 * bore), 4,
    );
    expect(checkSTL(binarySTL(modelMesh(shape)))[2]).toBeCloseTo(8.65, 4);
  }, 60000);
  test("through, counterbored and 90 degree countersunk holes have the requested volumes", () => {
    const doc = fixture("grid"),
      p = doc.presets.grid;
    p.gridFeatures = [floor];
    const base = measureVolume(buildModel(doc));
    const r = 1.7,
      R = 3.2;
    for (const seat of ["plain", "counterbore", "countersink"] as const) {
      p.gridFeatures = [floor, { ...mount, seat }];
      const shape = buildModel(doc);
      const h = seat === "plain" ? 0 : seat === "counterbore" ? 3 : R - r;
      const area = seat === "countersink" ? (r * r + r * R + R * R) / 3 : R * R;
      expect(base - measureVolume(shape)).toBeCloseTo(
        Math.PI * ((4 - h) * r * r + h * area),
        4,
      );
      checkSTL(binarySTL(modelMesh(shape)));
    }
  }, 60000);
  test("magnet and pad recesses cut opposite faces, and printed feet sit on the bed with separate 3MF parts", () => {
    const doc = fixture("grid"),
      p = doc.presets.grid;
    p.gridFeatures = [floor, mount];
    const base = measureVolume(buildModel(doc));
    p.gridFeatures = [floor, mount, magnets, feet];
    const shape = buildModel(doc);
    expect(solidCount(shape)).toBe(1);
    expect(base - measureVolume(shape)).toBeCloseTo(
      4 * Math.PI * (3.25 ** 2 * 2.4 + 4 ** 2 * 1.2),
      4,
    );
    checkSTL(binarySTL(modelMesh(shape)));
    p.gridFeatures = [floor, mount, magnets, { ...feet, style: "printed" }];
    const ops: BodyOperation[] = [];
    const raised = buildModel(doc, undefined, ops);
    expect(solidCount(raised)).toBe(1);
    const mesh = modelMesh(raised);
    expect(mesh.bounds[0][2]).toBeCloseTo(0, 4);
    expect(checkSTL(binarySTL(mesh))[2]).toBeCloseTo(10.65, 4);
    const parts = printBodies(raised, "Base grid", ops);
    expect(parts.map((p) => p.name)).toEqual([
      "Base grid",
      "Grid floor",
      "Printed feet",
    ]);
    for (const part of parts) checkSTL(binarySTL(part.shape.mesh(meshOptions)));
    expect(
      parts.reduce((sum, p) => sum + measureVolume(p.shape), 0),
    ).toBeCloseTo(measureVolume(raised), 4);
  }, 90000);
});

test("removable labels slide clear of the rim, dividers and shallow floors", () => {
  for (const mode of ["box", "custom"] as const) {
    const doc = fixture(mode);
    const p = doc.presets[mode];
    Object.assign(p, { label: true, labelStyle: "removable", units: mode === "box" ? 3 : 2,
      partition: { ...defaultPartition, enabled: true } });
    for (const tabWidth of ["full", "left", "right"] as const) {
      p.tabWidth = tabWidth;
      p.labelClearance = tabWidth === "full" ? 0.2 : 0.5;
      p.wallThickness = tabWidth === "right" ? 2.6 : 0.65;
      const box = buildModel(doc);
      const plate = buildInsert(doc)!;
      expect(solidCount(box)).toBe(1);
      expect(solidCount(plate)).toBe(1);
      for (const dz of [0, 1, 3, 6])
        expect(measureVolume(box.intersect(plate.clone().translate([0, 0, dz])))).toBeCloseTo(0, 5);
      expect(measureVolume(box.intersect(plate.clone().translate([0, 0, -0.15])))).toBeGreaterThan(0);
      checkSTL(binarySTL(box.mesh(meshOptions)));
      checkSTL(exportModel(doc, "stl", true));
    }
  }
}, 30000);

test("the separate label keeps lettering on its inclined face and exports printable parts", () => {
  const doc = fixture("box");
  const p = doc.presets.box;
  Object.assign(p, { label: true, labelStyle: "removable", colorTab: true, tabColor: "#ffffff" });
  const blank = measureVolume(buildInsert(doc)!);
  const box = buildModel(doc);
  for (const style of ["colored", "engraved", "raised"] as const) {
    p.lettering = { ...defaultLettering, text: style === "colored" ? "BT2.5x10" : "M4", style };
    const parts: InsertPart[] = [];
    const plate = buildInsert(doc, parts)!;
    expect(solidCount(plate)).toBe(1);
    expect(measureVolume(box.intersect(plate))).toBeCloseTo(0, 5);
    const volume = measureVolume(plate);
    if (style === "colored") expect(volume).toBeCloseTo(blank, 4);
    else expect(Math.sign(volume - blank)).toBe(style === "raised" ? 1 : -1);
    expect(parts.reduce((v, part) => v + measureVolume(part.shape), 0)).toBeCloseTo(volume, 3);
    const dims = checkSTL(exportModel(doc, "stl", true));
    if (style === "raised") expect(dims[2]).toBeCloseTo(31.1);
    else expect(dims[0]).toBeCloseTo(31.1);
    const xml = strFromU8(unzipSync(new Uint8Array(exportModel(doc, "3mf", true)))["3D/3dmodel.model"]);
    expect(xml).toContain('name="Label insert"');
    if (style === "colored") expect(xml).toContain('name="Colored lettering"');
  }
  p.lettering = { ...defaultLettering, text: "M3", height: 1.2 };
  expect(() => buildInsert(doc)).toThrow("below 1.2 mm");
}, 90000);

test("the assembled view keeps the editable box and both STL files available", () => {
  const doc = fixture("box");
  const p = doc.presets.box;
  Object.assign(p, { label: true, labelStyle: "removable" });
  const box = buildModel(doc);
  const parts: InsertPart[] = [];
  const assembly = withInsert(doc, box, parts);
  expect(solidCount(assembly)).toBe(2);
  expect(solidCount(box)).toBe(1);
  expect(parts.map(part => part.name)).toEqual(["Label insert"]);
  expect(measureVolume(assembly)).toBeCloseTo(measureVolume(box) + measureVolume(parts[0].shape), 3);
  p.hideLabelInsert = true;
  expect(withInsert(doc, box)).toBe(box);
  const files = unzipSync(new Uint8Array(exportParts(doc)));
  expect(Object.keys(files)).toEqual(["1-Main body.stl", "1-Main body-label.stl"]);
  expect(checkSTL(files["1-Main body-label.stl"].buffer)[0]).toBeCloseTo(31.1);
  expect(checkSTL(files["1-Main body.stl"].buffer)[0]).toBeCloseTo(41.5);
}, 30000);

test("adjustable label faces clear a fixed slot and print face down", () => {
  const doc = fixture("box");
  const p = doc.presets.box;
  Object.assign(p, { label: true, labelStyle: "removable", units: 4 });
  const box = buildModel(doc);
  for (const [labelAngle, labelHeight] of [[0, 18], [25, 12], [45, 8], [60, 10], [75, 4], [75, 18]]) {
    Object.assign(p, { labelAngle, labelHeight });
    const plate = buildInsert(doc)!;
    const fit = boxInterior(p, "box").insert!;
    expect(fit.height).toBe(labelHeight);
    expect(solidCount(plate)).toBe(1);
    expect(measureVolume(box.intersect(plate))).toBeCloseTo(0, 5);
    expect(measureVolume(box.intersect(plate.clone().translate([0, 0, 2])))).toBeCloseTo(0, 5);
    expect(measureVolume(box.intersect(plate.clone().translate([0, 0, -0.15])))).toBeGreaterThan(0);
    const stl = exportModel(doc, "stl", true);
    checkSTL(stl);
    const data = new DataView(stl);
    const face: number[] = [];
    for (let i = 0; i < data.getUint32(80, true); i++) {
      for (let j = 0; j < 3; j++) {
        const offset = 84 + 50 * i + 12 + 12 * j;
        const z = data.getFloat32(offset + 8, true);
        expect(z).toBeGreaterThan(-0.00001);
        if (z < 0.00001) face.push(data.getFloat32(offset + 4, true));
      }
    }
    expect(Math.max(...face) - Math.min(...face)).toBeCloseTo(labelHeight, 4);
  }
}, 30000);

test("adjustable labels fit the available depth and leave room for raised lettering", () => {
  for (const mode of ["box", "custom"] as const) {
    const doc = fixture(mode);
    const p = doc.presets[mode];
    Object.assign(p, { units: 2, label: true, labelStyle: "removable", labelHeight: 18,
      labelAngle: 70, partition: { ...defaultPartition, enabled: true } });
    const face = boxInterior(p, mode).insert!;
    expect(face.height).toBeLessThan(8);
    expect(face.reliefBottom).toBeGreaterThanOrEqual(6.8);
    expect(measureVolume(buildModel(doc).intersect(buildInsert(doc)!))).toBeCloseTo(0, 5);
    p.labelAngle = 0;
    p.lettering = { ...defaultLettering, style: "raised", text: "M", height: 1.2 };
    const plate = buildInsert(doc)!;
    expect(plate.boundingBox.bounds[1][2]).toBeLessThan(14);
    expect(measureVolume(buildModel(doc).intersect(plate))).toBeCloseTo(0, 5);
  }
}, 30000);

test("side-by-side inserts have independent slots and leave a continuous full-width holder", () => {
  const doc = fixture("box");
  const p = doc.presets.box;
  Object.assign(p, { label: true, labelStyle: "removable", cols: 2, labelSlotWidth: 20,
    additionalLabels: [{ text: "", slotWidth: 30 }, { text: "" }] });
  const fit = boxInterior(p, "box").insert!;
  expect(fit.right - fit.left).toBe(75.5);
  expect(fit.slots.map(slot => slot.slotWidth)).toEqual([20, 30, 21.5]);
  const box = buildModel(doc);
  expect(solidCount(box)).toBe(1);
  checkSTL(binarySTL(box.mesh(meshOptions)));
  const plates = buildInserts(doc);
  expect(plates).toHaveLength(3);
  const midY = (fit.slotFront + fit.slotBack) / 2;
  const probe = (x: number) => measureVolume(box.intersect(makeBox(
    [x - 0.05, midY - 0.05, fit.slotFloor + 1], [x + 0.05, midY + 0.05, fit.slotFloor + 2],
  )));
  for (const [i, { shape }] of plates.entries()) {
    const slot = fit.slots[i];
    const [lo, hi] = shape.boundingBox.bounds;
    expect(lo[0]).toBeCloseTo(slot.slotLeft + 0.2, 4);
    expect(hi[0]).toBeCloseTo(slot.slotRight - 0.2, 4);
    expect(measureVolume(box.intersect(shape))).toBeCloseTo(0, 5);
    expect(measureVolume(box.intersect(shape.clone().translate([0, 0, 3])))).toBeCloseTo(0, 5);
    expect(probe(slot.x)).toBeCloseTo(0, 6);
    expect(probe(slot.slotLeft - 0.5)).toBeGreaterThan(0.009);
    expect(probe(slot.slotRight + 0.5)).toBeGreaterThan(0.009);
  }
  expect(solidCount(withInsert(doc, box))).toBe(4);
  expect(solidCount(buildInsert(doc)!)).toBe(3);
  p.hideLabelInsert = true;
  const files = unzipSync(new Uint8Array(exportParts(doc)));
  expect(Object.keys(files)).toHaveLength(4);
  fit.slots.forEach((slot, i) => {
    expect(checkSTL(files["1-Main body-label-" + (i + 1) + ".stl"].buffer)[0]).toBeCloseTo(slot.width, 4);
  });
  const printed = checkSTL(exportModel(doc, "stl", true));
  expect(printed[0]).toBeCloseTo(19.6 + 29.6 + 21.1 + 6, 4);
}, 60000);

test("multiple insert exports retain distinct text and lay raised labels on the bed separately", () => {
  const doc = fixture("box");
  const p = doc.presets.box;
  Object.assign(p, { label: true, labelStyle: "removable", labelSlotWidth: 12, additionalLabels: [{ text: "B" }],
    lettering: { ...defaultLettering, style: "colored", text: "A" } });
  const xml = strFromU8(unzipSync(new Uint8Array(exportModel(doc, "3mf", true)))["3D/3dmodel.model"]);
  for (const i of [1, 2]) {
    expect(xml).toContain('name="Colored lettering ' + i + '"');
    expect(xml).toContain('name="Label insert ' + i + '"');
  }
  p.lettering = { ...defaultLettering, style: "raised", text: "" };
  const raised = checkSTL(exportModel(doc, "stl", true));
  expect(raised[2]).toBeCloseTo(labelLayout(p).slots[1].width, 4);
  expect(raised[0]).toBeGreaterThan(15);
}, 60000);

test("clip-in labels put a hook through each selected wall and leave the plate removable", () => {
  for (const mode of ["box", "custom"] as const) {
    const doc = fixture(mode);
    const p = doc.presets[mode];
    Object.assign(p, { label: true, labelStyle: "clip", tabWidth: "right", labelAngle: 60,
      units: mode === "box" ? 3 : 2, partition: { ...defaultPartition, enabled: true } });
    for (const [labelHooks, labelSupport, wallThickness] of [
      ["left", "none", 0.65], ["right", "center", 1.25], ["both", "full", 2.6],
    ] as const) {
      Object.assign(p, { labelHooks, labelSupport, wallThickness });
      const fit = boxInterior(p, mode).insert!;
      const box = buildModel(doc);
      const plate = buildInsert(doc)!;
      expect(solidCount(box)).toBe(1);
      expect(solidCount(plate)).toBe(1);
      expect(measureVolume(box.intersect(plate))).toBeCloseTo(0, 5);
      const z = fit.reliefBottom + 0.95;
      for (const sign of [-1, 1]) {
        const hook = labelHooks === "both" || labelHooks === (sign === -1 ? "left" : "right");
        const probe = (x: number) => makeBox([x - 0.05, fit.y - 5, z], [x + 0.05, fit.y - 3, z + 0.1]);
        expect(measureVolume(box.intersect(probe(sign * 20.45))) < 1e-6).toBe(hook);
        expect(measureVolume(plate.intersect(probe(sign * 17.9))) > 1e-6).toBe(hook);
      }
      checkSTL(binarySTL(box.mesh(meshOptions)));
      const size = checkSTL(exportModel(doc, "stl", true));
      expect(size[1]).toBeCloseTo(8);
      expect(size[2]).toBeCloseTo(fit.z - fit.reliefBottom - 0.2);
    }
  }
}, 30000);

test("clip-in replacements fit the same box across lettering styles and export separately", () => {
  const doc = fixture("box");
  const p = doc.presets.box;
  Object.assign(p, { label: true, labelStyle: "clip", labelSupport: "full", hideLabelInsert: true,
    labelClearance: 0.5, labelAngle: 42, additionalLabels: [{ text: "unused" }] });
  const box = buildModel(doc);
  for (const style of ["colored", "raised", "engraved"] as const) {
    p.lettering = { ...defaultLettering, text: "M4", style };
    const plate = buildInsert(doc)!;
    expect(measureVolume(box.intersect(plate))).toBeCloseTo(0, 5);
    expect(plate.boundingBox.bounds[1][2]).toBeLessThan(21);
    const files = unzipSync(new Uint8Array(exportParts(doc)));
    expect(Object.keys(files)).toEqual(["1-Main body.stl", "1-Main body-label.stl"]);
    const dims = checkSTL(files["1-Main body-label.stl"].buffer);
    expect(dims[2]).toBeCloseTo(style === "raised" ? 8 : 10);
    if (style === "colored") {
      const file = unzipSync(new Uint8Array(exportModel(doc, "3mf", true)));
      expect(strFromU8(file["3D/3dmodel.model"])).toContain('name="Colored lettering"');
    }
  }
}, 45000);
