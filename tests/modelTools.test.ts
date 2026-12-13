import { expect, test } from "bun:test";
import {
  initialProject,
  stepsFor,
  withSteps,
  type Pattern,
  type Project,
  type Step,
  type ModelMesh,
} from "../src/model";
import { evaluateTable } from "../src/modelParameters";
import { sectionGeometry, probeAngle } from "../src/modelInspection";
import { directDimensions, snapDrag } from "../src/directDimensions";
import { featureChange } from "../src/featureActions";
import { previewThrough } from "../src/featureInspection";
import { timelineItems } from "../src/FeatureTimeline";
import { newGridFeature } from "../src/gridFeatures";
const push: Step = {
  kind: "push",
  distance: 4,
  id: "face",
  face: { index: 1, normal: [0, 0, 1], origin: [0, 0, 3] },
  snap: 1,
};
const pattern: Pattern = {
  kind: "pattern",
  id: "array",
  source: "face",
  axis: 0,
  layout: "linear",
  count: 3,
  center: [0, 0, 0],
  spacing: 8,
  sweep: 360,
};
test("Each module has its own persistent operations with rollback and dependency protection", () => {
  for (const mode of ["grid", "box", "custom"] as const) {
    const doc = withSteps({ ...initialProject(), mode }, [push, pattern]);
    expect(
      stepsFor({ ...doc, mode: mode === "box" ? "grid" : "box" }),
    ).toHaveLength(0);
    expect(timelineItems(doc).map((i) => i.id)).toEqual([
      "base",
      "face",
      "array",
    ]);
    expect(stepsFor(previewThrough(doc, "base"))).toHaveLength(0);
    expect(stepsFor(previewThrough(doc, "face"))).toEqual([push]);
    expect(
      featureChange(doc, "face", "Face", { type: "delete" }),
    ).toBeUndefined();
    expect(
      featureChange(doc, "face", "Face", { type: "move", target: "array" }),
    ).toBeUndefined();
    expect(
      featureChange(doc, "array", "Array", { type: "move", target: "face" }),
    ).toBeUndefined();
    expect(
      featureChange(doc, "array", "Array", { type: "delete" })?.steps,
    ).toEqual([push]);
  }
});
test("Parameter links resolve expressions across features and reject cycles", () => {
  const doc = initialProject();
  const floor = newGridFeature("floor");
  doc.presets.grid.gridFeatures = [floor];
  const rows = [
    {
      name: "thick",
      expression: "pitch/10",
      target: { id: floor.id, label: "Thickness" },
    },
    { name: "pitch", expression: "gridPitch - 2" },
  ];
  const result = evaluateTable(doc, rows);
  expect(result.doc.presets.grid.gridFeatures![0]).toMatchObject({
    thickness: 4,
  });
  expect(floor).toMatchObject({ thickness: 1.6 });
  expect(() =>
    evaluateTable(doc, [rows[0], { name: "pitch", expression: "thick" }]),
  ).toThrow("Circular");
  expect(() => evaluateTable(doc, [{ ...rows[0], expression: "50" }])).toThrow(
    "0.4",
  );
  const link = {
    name: "n",
    expression: "3",
    target: { id: "base", label: "Columns" },
  };
  const driven = evaluateTable(withSteps(doc, [push, pattern]), [
    link,
    {
      name: "a",
      expression: "n * 2",
      target: { id: "array", label: "Spacing" },
    },
  ]).doc;
  expect(stepsFor(driven)[1]).toMatchObject({ spacing: 6 });
});
test("Snap parallel faces and grid, with a precise override", () => {
  const d = directDimensions(
    initialProject(),
    "face",
    {
      faces: {
        4: { origin: [0, 0, 5.25], surface: "PLANE", normal: [0, 0, -1] },
      },
    } as ModelMesh,
    push,
  )[0];
  expect(snapDrag(d, 2.34, false, 20)).toBe(2.25);
  expect(snapDrag(d, 2.34, true, 20)).toBe(2.34);
  expect(snapDrag(d, -1.7, false, 20)).toBe(-2);
});
test("Cut planes cap a cube and angular probes distinguish planes and edges", () => {
  const mesh = {
    vertices: [
      0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1,
    ],
    triangles: [
      0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7,
    ],
  } as ModelMesh;
  const { fill, lines } = sectionGeometry(mesh, {
    axis: 2,
    position: 0.5,
    reverse: false,
  });
  expect(lines.length).toBe(48);
  let area = 0;
  for (let i = 0; i < fill.length; i += 9)
    area +=
      Math.abs(
        (fill[i + 3] - fill[i]) * (fill[i + 7] - fill[i + 1]) -
          (fill[i + 4] - fill[i + 1]) * (fill[i + 6] - fill[i]),
      ) / 2;
  expect(area).toBeCloseTo(1);
  const plane = {
    kind: "face",
    index: 0,
    point: [0, 0, 0],
    type: "PLANE",
    direction: [0, 0, 1],
  } as const;
  expect(
    probeAngle(
      { ...plane, point: [0, 0, 0], direction: [0, 0, 1] },
      { ...plane, point: [0, 0, 0], direction: [0, 0, 1], kind: "edge" },
    ),
  ).toBe(90);
});
