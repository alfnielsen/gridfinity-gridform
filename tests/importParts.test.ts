import { beforeAll, expect, test } from "bun:test";
import init from "replicad-opencascadejs/src/replicad_with_exceptions.js";
import manifold from "manifold-3d";
import { makeBox, makeCompound, measureVolume, setOC } from "replicad";
import { strToU8, unzipSync, zipSync } from "fflate";
import { buildModel, modelMesh } from "../src/geometry";
import { importParts } from "../src/importParts";
import { readParts } from "../src/readParts";
import { readThreeMF } from "../src/readThreeMF";
import { displayMesh, importedStock, placedMesh } from "../src/importedMesh";
import { combineMeshes, combineSolids } from "../src/combineParts";
import { stockBody } from "../src/modelParts";
import { exportModel } from "../src/export";
import { threeMF } from "../src/threeMF";
import { partsOverview, exportParts } from "../src/partsExport";
import { modelFile } from "../src/modelFile";
import { parseModel } from "../src/importModel";
import { parseHistory, serializeHistory, startHistory, recordChanges } from "../src/history";

beforeAll(async () => {
  const wasm = import.meta.resolve("replicad-opencascadejs/src/replicad_with_exceptions.wasm");
  setOC(await init({ wasmBinary: await Bun.file(new URL(wasm)).arrayBuffer() }));
});

const plate = stockBody({ kind: "plate", width: 40, depth: 30, height: 5, radius: 0, openings: [] });
const tool = stockBody({ kind: "plate", width: 10, depth: 10, height: 10, radius: 0, openings: [] });
const fixture = (format: "step" | "stl" | "3mf") => new File([exportModel(tool, format)], "Tool." + format);

test("STEP round trip keeps editable solid faces, transforms, cut and union", async () => {
  const [item] = await readParts(new File([fixture("step")], "solid.STP"));
  const doc = stockBody(item.stock);
  expect(parseModel(JSON.stringify(modelFile("Example", doc))).project).toEqual(doc);
  expect(modelMesh(buildModel(doc)).faceGroups).toHaveLength(6);
  const moved = stockBody({ ...item.stock, position: [1,2,3], scale: 2, rotation: [90,0,0] });
  expect(measureVolume(buildModel(moved))).toBeCloseTo(8000);
  expect(modelMesh(buildModel(moved)).bounds[0][1]).toBeCloseTo(-18);
  for (const action of ["subtract", "join"] as const) {
    const result = combineSolids(plate, doc, action);
    expect(measureVolume(buildModel(stockBody(result)))).toBeCloseTo(action === "join" ? 6500 : 5500);
  }
  expect(exportModel(doc, "step").byteLength).toBeGreaterThan(100);
});

test("multi-solid STEP splits into independent parts in file coordinates", async () => {
  const compound = makeCompound([makeBox([0,0,0],[1,1,1]),makeBox([10,0,0],[12,2,2])]);
  const file = new File([exportModel(stockBody(importedStock("step", compound.serialize())), "step")], "pair.step");
  const parts = await readParts(file);
  expect(parts).toHaveLength(2);
  expect(parts.map(p => modelMesh(buildModel(stockBody(p.stock))).bounds[0][0]).sort((a,b) => a-b)).toEqual([0,10]);
});

test("STL and 3MF import, transform, print, ZIP, mesh booleans and history", async () => {
  const api = await manifold();
  api.setup();
  for (const format of ["stl", "3mf"] as const) {
    const [{ stock }] = await readParts(fixture(format));
    expect(displayMesh(stock).volume).toBeCloseTo(1000);
    const moved = { ...stock, scale: 2, rotation: [90,0,0], position: [1,2,3] } as typeof stock;
    expect(displayMesh(moved).bounds[0][1]).toBeCloseTo(-18);
    const doc = stockBody(stock);
    for (const action of ["subtract", "join"] as const) {
      const result = combineMeshes(api, plate, doc, action);
      expect(displayMesh(result).volume).toBeCloseTo(action === "join" ? 6500 : 5500);
    }
    const parts = importParts([{stock},{stock:moved}], "Tool", []);
    expect(parts.map(p => p.name)).toEqual(["Tool","Tool 2"]);
    const project = { ...plate, parts };
    const restored = parseModel(JSON.stringify(modelFile("Example", project))).project;
    expect(restored).toEqual(project);
    expect(partsOverview(restored).layout).toHaveLength(3);
    const zip = unzipSync(new Uint8Array(exportParts(restored)));
    expect(zip["2-Tool.stl"]).toEqual(new Uint8Array(exportModel(doc,"stl")));
    expect(readThreeMF(exportModel(doc,"3mf"))).toHaveLength(1);
    expect(() => exportModel(doc, "step")).toThrow("solid");
    const history = recordChanges(startHistory("Start", project), [{label:"Move",value:{...project,parts:parts.slice(1)}}]);
    expect(parseHistory(serializeHistory(history))).toEqual(history);
  }
});

test("3MF resolves named components, object colors, units, nested transforms and repeated items", async () => {
  const mesh = buildModel(tool).mesh();
  const buffer = threeMF("pair", [{...mesh,name:"Left & right",color:"#123456"},{...mesh,name:"Pin"}]);
  const parts = readThreeMF(buffer.buffer);
  expect(parts.map(p => p.name)).toEqual(["Left & right","Pin"]);
  expect(parts[0].stock.color).toBe("#123456");
  const files = unzipSync(buffer);
  files["3D/Objects/part.model"] = files["3D/3dmodel.model"];
  files["3D/3dmodel.model"] = strToU8(`<model unit="centimeter"><resources><object id="1"><components>
    <component objectid="1" p:path="/3D/Objects/part.model" transform="1 0 0 0 1 0 0 0 1 2 0 0"/>
    </components></object></resources><build><item objectid="1" transform="-1 0 0 0 1 0 0 0 1 1 0 0"/><item objectid="1"/></build></model>`);
  const result = readThreeMF(zipSync(files).buffer);
  expect(result.map(item => displayMesh(item.stock).bounds[0][0])).toEqual([-15,15]);
});

test("ASCII STL and invalid files", async () => {
  const [{stock}] = await readParts(new File([`solid tri
facet normal 0 0 1
outer loop
vertex 0 0 0
vertex 1 0 0
vertex 0 1 0
endloop
endfacet
endsolid tri`], "tri.stl"));
  expect(placedMesh(stock).triangles).toHaveLength(3);
  for (const ext of ["stl","step","3mf","obj"])
    await expect(readParts(new File(["broken"], "bad." + ext))).rejects.toThrow();
});

test("invalid embedded sources and cyclic 3MF assemblies are rejected", () => {
  for (const format of ["stl", "step", "3mf"] as const) {
    const file = modelFile("Broken", stockBody(importedStock(format, "invalid")));
    expect(() => parseModel(JSON.stringify(file))).toThrow("Invalid Gridform model");
  }
  const archive = zipSync({ "3D/3dmodel.model": strToU8(
    '<model><resources><object id="1"><components><component objectid="1"/></components></object></resources><build><item objectid="1"/></build></model>'
  ) });
  expect(() => readThreeMF(archive.buffer)).toThrow("circular");
});

test("non-intersecting parts and open surfaces cannot produce misleading results", async () => {
  const api = await manifold();
  api.setup();
  const [{stock}] = await readParts(fixture("stl"));
  const away = stockBody({...stock, position: [100,0,0]});
  expect(() => combineMeshes(api, plate, away, "subtract")).toThrow("No change");
  expect(() => combineMeshes(api, plate, away, "join")).toThrow("touches");
  const single = threeMF("surface", [{name:"triangle",vertices:[0,0,0,1,0,0,0,1,0],triangles:[0,1,2]}]);
  const open = stockBody(readThreeMF(single.buffer)[0].stock);
  expect(() => combineMeshes(api, plate, open, "subtract")).toThrow("closed");
});
