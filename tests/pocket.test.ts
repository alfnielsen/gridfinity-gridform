import { beforeAll, expect, test } from "bun:test";
import init from "replicad-opencascadejs/src/replicad_with_exceptions.js";
import { drawCircle, drawRectangle, measureVolume, Plane, setOC } from "replicad";
import { angledPocketTool } from "../src/pocket";
import { type PocketSettings } from "../src/model";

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
});

test("Reject a cut that runs parallel to the floor", () => {
  expect(() => tool({ cutAngle: 45, floorAngle: 45 })).toThrow("must meet the floor");
});
