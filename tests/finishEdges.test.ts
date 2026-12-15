import { beforeAll, expect, test } from "bun:test";
import { strFromU8, unzipSync } from "fflate";
import init from "replicad-opencascadejs/src/replicad_with_exceptions.js";
import { measureVolume, setOC } from "replicad";
import { edgeChain, findFinishEdge, finishEdges, toggleEdges } from "../src/finishEdges";
import { buildModel, finishShape, modelMesh } from "../src/geometry";
import { parseModel } from "../src/importModel";
import { initialProject, type Finish, type Vec } from "../src/model";
import { modelFile } from "../src/modelFile";
import { exportSolidCraft } from "../src/solidcraft";

beforeAll(async () => {
  const wasm = import.meta.resolve("replicad-opencascadejs/src/replicad_with_exceptions.wasm");
  setOC(await init({ wasmBinary: await Bun.file(new URL(wasm)).arrayBuffer() }));
});

function pocket() {
  const doc = initialProject();
  doc.mode = "custom";
  Object.assign(doc.presets.custom, { cols: 1, rows: 1 });
  doc.steps = [
    {
      kind: "sketch", id: "s", outline: [],
      face: { index: 0, normal: [0, 0, 1], origin: [0, 0, 21], boxSurface: true, surfaceZ: 21 },
      entities: [{ id: "r", kind: "rect", x: 0, y: 0, width: 10, height: 8 }],
    },
    { kind: "cut", id: "pocket", sketch: "s", depth: 3 },
  ];
  return doc;
}

test("Tangent follows the rounded rim and Loop separates a pocket from the outer boundary", () => {
  const mesh = modelMesh(buildModel(pocket()), 21);
  const top = +Object.keys(mesh.faces).find(id => mesh.faces[+id].boxSurface)!;
  const [inner, outer] = mesh.faceLoops[top].sort((a, b) => a.length - b.length);
  const view: Vec = [0, 0, 1];
  expect(inner).toHaveLength(4);
  expect(outer).toHaveLength(8);
  expect(edgeChain(mesh, outer[0], "off", top, view)).toEqual([outer[0]]);
  expect(new Set(edgeChain(mesh, outer[0], "tangent", top, view))).toEqual(new Set(outer));
  expect(edgeChain(mesh, inner[0], "tangent", top, view)).toEqual([inner[0]]);
  expect(edgeChain(mesh, inner[0], "loop", top, view)).toEqual(inner);
  expect(edgeChain(mesh, inner[0], "loop", undefined, view)).toEqual(inner);
  const group = inner.map(id => mesh.edges[id]);
  const first = toggleEdges([], [group[0]]);
  const full = toggleEdges(first, group);
  expect(full).toEqual(group);
  expect(toggleEdges(full, [group[0]])).toEqual(group.slice(1));
  expect(toggleEdges(full, group)).toEqual([]);
}, 30000);

test("Multiple edges survive JSON and build together in both finish operations", async () => {
  const doc = pocket();
  const mesh = modelMesh(buildModel(doc), 21);
  const [a, b] = Object.values(mesh.edges).filter(e =>
    Math.abs(e.midpoint[2] - 21) < 1e-5 && Math.abs(e.length - 10) < 1e-5);
  expect(a).toBeDefined();
  expect(b).toBeDefined();
  for (const kind of ["fillet", "chamfer"] as const) {
    const single: Finish = { kind, id: "finish", edge: a, size: 0.5 };
    doc.steps[2] = single;
    const one = measureVolume(buildModel(doc));
    expect(one).toBeLessThan(mesh.volume);
    doc.steps[2] = { ...single, additionalEdges: [b] };
    const saved = parseModel(JSON.stringify(modelFile("Pocket", doc))).project;
    expect(finishEdges(saved.steps[2] as Finish)).toEqual([a, b]);
    const both = measureVolume(buildModel(saved));
    expect(mesh.volume - both).toBeCloseTo(2 * (mesh.volume - one), 5);
    const { file } = await exportSolidCraft(saved);
    const design = JSON.parse(strFromU8(unzipSync(new Uint8Array(file))["document.json"]));
    expect(design.features.at(-1)).toMatchObject({ type: kind, edges: [a.midpoint, b.midpoint] });
  }
  doc.steps[2] = { kind: "fillet", id: "finish", edge: a, additionalEdges: [{ ...b, midpoint: [0, 0, 0] }], size: 0.5 };
  expect(() => buildModel(doc)).toThrow("selected edge changed");
}, 30000);

test("Reopening a finish matches moved and renumbered edges, including fixed edges", () => {
  const ref = { type: "LINE", index: 0, midpoint: [2, 0, 21] as Vec, surfaceZ: 21 };
  const moved = { ...ref, index: 1, midpoint: [2, 0, 17] as Vec };
  expect(findFinishEdge(ref, 17, [ref, moved], e => e)).toBe(moved);
  expect(findFinishEdge(ref, 17, [ref], e => e)).toBe(ref);
});

test("Live previews reuse unmodified edges through size changes, failures and switching tools", () => {
  const doc = pocket();
  const base = buildModel(doc);
  const mesh = modelMesh(base, 21);
  const [a, b] = Object.values(mesh.edges).filter(e =>
    Math.abs(e.midpoint[2] - 21) < 1e-5 && Math.abs(e.length - 10) < 1e-5);
  const first: Finish = { kind: "fillet", id: "finish", edge: a, size: 0.25 };
  const small = measureVolume(finishShape(base, first, 21));
  const large = measureVolume(finishShape(base, { ...first, size: 1 }, 21));
  expect(large).toBeLessThan(small);
  expect(() => finishShape(base, { ...first, size: 200 }, 21)).toThrow();
  const next: Finish = { ...first, kind: "chamfer", size: 1, additionalEdges: [b] };
  const preview = finishShape(base, next, 21);
  doc.steps.push(next);
  expect(measureVolume(preview)).toBeCloseTo(measureVolume(buildModel(doc)), 5);
  expect(measureVolume(base)).toBeCloseTo(mesh.volume, 5);
  expect(measureVolume(finishShape(base, first, 21))).toBeCloseTo(small, 5);
}, 30000);
