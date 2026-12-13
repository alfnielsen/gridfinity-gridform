import { beforeAll, expect, test } from "bun:test";
import init from "replicad-opencascadejs/src/replicad_with_exceptions.js";
import { setOC, measureVolume, DistanceTool } from "replicad";
import {
  buildModel,
  modelMesh,
  printBodies,
  type BodyOperation,
} from "../src/geometry";
import {
  initialProject,
  withSteps,
  type Pattern,
  type Sketch,
  type Step,
} from "../src/model";
beforeAll(async () => {
  const path = import.meta.resolve(
    "replicad-opencascadejs/src/replicad_with_exceptions.wasm",
  );
  setOC(
    await init({ wasmBinary: await Bun.file(new URL(path)).arrayBuffer() }),
  );
});
test("Signed face extrusion adds and removes real volume on each module", () => {
  for (const mode of ["custom", "box", "grid"] as const) {
    const doc = { ...initialProject(), mode };
    doc.presets[mode].cols = doc.presets[mode].rows = 1;
    const shape = buildModel(doc),
      mesh = modelMesh(shape);
    const face = Object.values(mesh.faces)
      .filter((f) => f.surface === "PLANE" && f.normal[2] > 0.999)
      .sort((a, b) => b.origin[2] - a.origin[2])[0];
    const step: Step = { kind: "push", id: "pull", face, distance: 0.5 };
    const added = buildModel(withSteps(doc, [step]));
    expect(measureVolume(added)).toBeGreaterThan(mesh.volume);
    const reduced = buildModel(withSteps(doc, [{ ...step, distance: -0.25 }]));
    expect(measureVolume(reduced)).toBeLessThan(mesh.volume);
    const faces = shape.faces;
    expect(new DistanceTool().distanceBetween(faces[0], faces[0])).toBeCloseTo(
      0,
    );
  }
}, 60000);
test("Linear, circular and reflected cutters follow their source and give printable parts", () => {
  const doc = initialProject();
  doc.mode = "custom";
  const base = modelMesh(buildModel(doc));
  const face = Object.values(base.faces).find(
    (f) => f.normal[2] > 0.999 && f.origin[2] > 20,
  )!;
  const sketch: Sketch = {
    kind: "sketch",
    id: "s",
    face,
    outline: [],
    entities: [{ id: "circle", kind: "circle", x: -12, y: 0, radius: 3 }],
  };
  const cut: Step = { kind: "cut", id: "cut", sketch: "s", depth: 2 };
  const pattern: Pattern = {
    kind: "pattern",
    id: "array",
    source: "cut",
    axis: 0,
    layout: "linear",
    spacing: 10,
    count: 3,
    sweep: 360,
    center: [0, 0, 0],
  };
  for (const p of [
    pattern,
    { ...pattern, layout: "circular", axis: 2 },
    { ...pattern, layout: "mirror" },
  ] as Pattern[]) {
    const ops: BodyOperation[] = [];
    const solid = buildModel(withSteps(doc, [sketch, cut, p]), undefined, ops);
    const n = p.layout === "mirror" ? 2 : 3;
    expect(base.volume - measureVolume(solid)).toBeCloseTo(n * 18 * Math.PI, 3);
    expect(
      printBodies(solid, "box", ops).reduce(
        (sum, p) => sum + measureVolume(p.shape),
        0,
      ),
    ).toBeCloseTo(measureVolume(solid), 3);
    const updated = buildModel(
      withSteps(doc, [sketch, { ...cut, depth: 3 }, p]),
    );
    expect(base.volume - measureVolume(updated)).toBeCloseTo(
      n * 27 * Math.PI,
      3,
    );
  }
}, 60000);
