import { beforeAll, expect, test } from "bun:test";
import init from "replicad-opencascadejs/src/replicad_with_exceptions.js";
import { iterTopo, measureVolume, setOC } from "replicad";
import { unzipSync } from "fflate";
import { buildModel, modelMesh } from "../src/geometry";
import { parseModel } from "../src/importModel";
import { modelFile } from "../src/modelFile";
import { cross, dot, type Vec } from "../src/model";

import { allBodies, newPart, recordBodyChanges, stockBody } from "../src/modelParts";
import { startHistory, restoreRevision } from "../src/history";
import { initialProject, withSteps, type Project } from "../src/model";
import { exportParts, partsOverview } from "../src/partsExport";
import { createFeaturePicker, featureHighlight } from "../src/featureHighlight";
import { exportModel } from "../src/export";

beforeAll(async () => {
  const wasm = import.meta.resolve("replicad-opencascadejs/src/replicad_with_exceptions.wasm");
  setOC(await init({ wasmBinary: await Bun.file(new URL(wasm)).arrayBuffer() }));
});

function stlProperties(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  let volume = 0;
  for (let i = 0; i < view.getUint32(80, true); i++) {
    const [a, b, c] = [0, 1, 2].map(j => [0, 1, 2].map(axis => {
      const n = view.getFloat32(96 + 50 * i + j * 12 + axis * 4, true);
      min[axis] = Math.min(min[axis], n);
      max[axis] = Math.max(max[axis], n);
      return n;
    }) as Vec);
    volume += dot(a, cross(b, c)) / 6;
  }
  return { volume, bounds: [min, max] };
}

for (const path of new Bun.Glob("src/models/*/*.zip").scanSync(".")) {
  test("editable bodies match the original print files for " + path, async () => {
    const json = await Bun.file(path.replace(".zip", ".json")).text();
    const { name, project } = parseModel(json);
    const files = unzipSync(new Uint8Array(await Bun.file(path).arrayBuffer()));
    expect(project.partNotes).toBeTruthy();
    expect(project.parts?.length).toBe(Object.keys(files).length - 1);
    expect(parseModel(JSON.stringify(modelFile(name, project))).project).toEqual(project);
    for (const part of project.parts!) {
      const original = stlProperties(files[part.id + ".stl"]);
      const solid = buildModel(part.body);
      expect([...iterTopo(solid.wrapped, "solid")]).toHaveLength(1);
      const mesh = modelMesh(solid);
      expect(mesh.triangles.length).toBeGreaterThan(0);
      // The original STLs approximate curved surfaces with flat facets.
      expect(Math.abs(measureVolume(solid) / original.volume - 1)).toBeLessThan(0.005);
      mesh.bounds.flat().forEach((value, i) => expect(value).toBeCloseTo(original.bounds.flat()[i], 1));
    }
  }, 30000);
}

test("edits use the selected body, keeping the other timelines, undo and JSON independent", () => {
  const part = newPart("Divider", stockBody({ kind: "plate", width: 73, depth: 38, height: 3, radius: 1, openings: [] }));
  const main = initialProject();
  main.mode = "box";
  const project: Project = { ...main, parts: [part], partNotes: "Print two dividers." };
  const duplicate = newPart("Second box", project);
  expect(duplicate.body).toEqual(main);
  expect(duplicate.body.presets).not.toBe(project.presets);
  const resized = { ...part.body, stock: { ...part.body.stock!, width: 77 } };
  const h = recordBodyChanges(startHistory("Start", project), part.id, [{ label: "Resize", value: resized }]);
  const edited = h.entries[h.index].value;
  expect(edited.presets).toBe(project.presets);
  expect(edited.parts![0].body).toEqual(resized);
  expect(restoreRevision(h, 0).entries[0].value).toEqual(project);
  const file = modelFile("Test", edited);
  expect(parseModel(JSON.stringify(file)).project).toEqual(edited);
  expect(() => parseModel(JSON.stringify({ ...file, project: { ...project, parts: [part, part] } }))).toThrow("parts");
  expect(() => parseModel(JSON.stringify({ ...file, project: { ...project, parts: [{ ...part, body: { ...resized, stock: { kind: "cup" } } }] } }))).toThrow("parts");
});

test("layout picking, separate print coordinates and added face operations", () => {
  const plate = stockBody({ kind: "plate", width: 50, depth: 32, height: 3, radius: 2, openings: [] });
  const part = newPart("Plate", withSteps(plate, [
    { id: "s", kind: "sketch", outline: [], face: { index: 0, origin: [0,0,3], normal: [0,0,1] },
      entities: [{ id: "c", kind: "circle", x: 0, y: 0, radius: 4 }] },
    { id: "cut", kind: "cut", sketch: "s", depth: 5 },
  ]));
  const project = { ...initialProject(), parts: [part] };
  const layout = partsOverview(project);
  const pick = createFeaturePicker(project, layout);
  expect(layout.layout?.map(p => p.id)).toEqual(allBodies(project).map(p => p.id));
  layout.layout!.forEach(({ start, end }, i) => {
    expect(pick([0, 0, 0], start / 3)).toBe(String(i));
    expect(featureHighlight(project, layout, String(i)).positions.length).toBe(3 * (end - start));
  });
  const files = unzipSync(new Uint8Array(exportParts(project)));
  expect(Object.keys(files)).toEqual(["1-Main body.stl", "2-Plate.stl"]);
  const stl = stlProperties(files["2-Plate.stl"]);
  expect(stl.bounds).toEqual([[-25,-16,0],[25,16,3]]);
  expect(stl.volume).toBeCloseTo((50 * 32 - (4 - Math.PI) * 4 - 16 * Math.PI) * 3, 0);
  expect(exportModel(part.body, "step").byteLength).toBeGreaterThan(100);
  expect(exportModel(part.body, "3mf").byteLength).toBeGreaterThan(100);
}, 30000);
