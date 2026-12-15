import { beforeAll, expect, test } from "bun:test";
import init from "replicad-opencascadejs/src/replicad_with_exceptions.js";
import { drawCircle, drawRectangle, measureVolume, Plane, setOC } from "replicad";
import { angledPocketTool } from "../src/pocket";
import { initialProject, type PocketSettings } from "../src/model";
import { buildModel } from "../src/geometry";
import { modelFile } from "../src/modelFile";
import { parseModel } from "../src/importModel";
import { exportModel } from "../src/export";
import { exportSolidCraft } from "../src/solidcraft";

beforeAll(async () => {
  const path = import.meta.resolve("replicad-opencascadejs/src/replicad_with_exceptions.wasm");
  setOC(await init({ wasmBinary: await Bun.file(new URL(path)).arrayBuffer() }));
});

function tool(pocket: PocketSettings) {
  return angledPocketTool(drawRectangle(12, 8), new Plane([0, 0, 0]), 0, 6, pocket);
}

test("Floor rotates about the profile center independently of the walls", () => {
  const solid = tool({ floorAngle: 45, floorDirection: 90 });
  expect(measureVolume(solid)).toBeCloseTo(12 * 8 * 6, 4);
  expect(solid.boundingBox.bounds[0][2]).toBeCloseTo(-10);
  expect(solid.faces.some(face => face.normalAt().y < -0.7 && face.normalAt().z < -0.7)).toBeTrue();
});

test("An oblique cut shifts the bottom while clearance opens it back to the sketch plane", () => {
  const pocket = { cutAngle: 45 };
  const angled = tool(pocket);
  expect(angled.boundingBox.bounds[1][0]).toBeCloseTo(12);
  expect(measureVolume(angled)).toBeCloseTo(12 * 8 * 6, 4);
  const cleared = tool({ ...pocket, clearAbove: true });
  expect(measureVolume(cleared)).toBeCloseTo(12 * 8 * 6 + 6 * 6 * 8 / 2, 4);
});

test("Clearance follows a curved profile on a side face with both angles active", () => {
  const pocket = { cutAngle: 60, cutDirection: 90, floorAngle: -15 };
  const make = (clearAbove: boolean) => angledPocketTool(
    drawCircle(5), new Plane([10, 0, 0], [0, 1, 0], [1, 0, 0]), 0, 6,
    { ...pocket, clearAbove },
  );
  expect(measureVolume(make(true))).toBeGreaterThan(measureVolume(make(false)));
}, 30000);

test("Reject a cut that runs parallel to the floor", () => {
  expect(() => tool({ cutAngle: 45, floorAngle: 45 })).toThrow("must meet the floor");
});

test("Clear the entire sweep when the shift is wider than each opening", () => {
  const rect = drawRectangle(2, 4);
  const profile = rect.translate(0, -6).fuse(rect.translate(0, 6));
  const solid = angledPocketTool(profile, new Plane([0, 0, 0]), 0, 8,
    { cutAngle: 45, cutDirection: 180, clearAbove: true });
  expect(solid.boundingBox.bounds[0][0]).toBeCloseTo(-9);
  expect(measureVolume(solid)).toBeCloseTo(2 * 4 * (2 * 8 + 8 * 8 / 2), 4);
});

test("Both angles round-trip, cut the part and reach the solid exporters", async () => {
  const doc = initialProject();
  doc.mode = "custom";
  const base = measureVolume(buildModel(doc));
  const pocket = { cutAngle: 45, cutDirection: 90, floorAngle: 15, floorDirection: 0, clearAbove: true };
  doc.steps = [
    { id: "s", kind: "sketch", outline: [],
      face: { index: 0, normal: [0, 0, 1], origin: [0, 0, 21], boxSurface: true },
      entities: [{ id: "r", kind: "rect", x: 8, y: -7, width: 12, height: 8 }] },
    { id: "c", kind: "cut", sketch: "s", depth: 6, pocket },
  ];
  const restored = parseModel(JSON.stringify(modelFile("Pocket", doc))).project;
  expect(restored.steps).toEqual(doc.steps);
  // Each X slice removes an 8 mm rectangle and a 45° triangle of varying depth.
  const slope = Math.tan(Math.PI / 12);
  const expected = 12 * (8 * 6 + (36 + 12 * slope ** 2) / 2);
  expect(base - measureVolume(buildModel(restored))).toBeCloseTo(expected, 3);
  for (const format of ["step", "stl", "3mf"] as const)
    expect(exportModel(restored, format).byteLength).toBeGreaterThan(1000);
  await expect(exportSolidCraft(restored)).rejects.toThrow("Angled pockets");
  pocket.cutAngle = 0;
  expect(() => parseModel(JSON.stringify(modelFile("Invalid", doc)))).toThrow();
}, 30000);
