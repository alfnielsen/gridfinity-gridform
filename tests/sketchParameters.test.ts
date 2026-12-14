import { expect, test } from "bun:test";
import {
  initialProject,
  relationRefs,
  type Entity,
  type Relation,
} from "../src/model";
import { groupRules, groupActions } from "../src/sketchActions";
import { solveSketch, analyzeSketch } from "../src/sketchConstraints";
import {
  moduleCenterInSketch,
  resolveParameters,
  evaluateExpression,
  dimensionInput,
  type Dimension,
} from "../src/sketchParameters";

const p = initialProject().presets.custom;
const radius: Dimension = {
  id: "r",
  kind: "radius",
  a: { entity: "a", curve: 0 },
  value: 3,
};
const atX: Dimension = {
  id: "x",
  kind: "xPosition",
  a: { entity: "a", handle: "center" },
  value: 0,
};

test("sketch variables and named dimensions form one dependency graph", () => {
  const vars = [
    { name: "hole", expression: "toolDiameter + clearance * 2" },
    { name: "toolDiameter", expression: "12 mm" },
    { name: "clearance", expression: ".4mm" },
    { name: "edge", expression: "cutRadius + 2" },
  ];
  const rules = [
    dimensionInput(atX, "", "edge - binWidth / 2"),
    dimensionInput(radius, "cutRadius", "hole / 2"),
  ];
  const result = resolveParameters(vars, rules, p);
  expect(result.values.get("edge")).toBeCloseTo(8.4);
  expect(result.relations[0]).toMatchObject({ value: 8.4 - 83.5 / 2 });
  expect(result.relations[1]).toMatchObject({ value: 6.4 });
  expect(rules[1].value).toBe(3);
  const updated = resolveParameters(
    vars,
    [rules[0], dimensionInput(radius, "cutRadius", "4.25")],
    p,
  );
  expect(updated.relations[0]).toMatchObject({ value: 6.25 - 83.5 / 2 });
  expect(updated.relations[1]).toMatchObject({ value: 4.25 });
});
test("expressions parse only arithmetic with powers, functions, degree angles and explicit units", () => {
  const calc = (source: string) =>
    evaluateExpression(source, () => {
      throw Error("unknown");
    });
  expect(calc("-2^2 + 2^3^2 / 4")).toBe(124);
  expect(calc("sqrt(144) * sin(30°) + cos(60 deg)")).toBeCloseTo(6.5);
  expect(calc("round(2.56) + abs(-2.2e-1)")).toBeCloseTo(3.22);
  for (const s of [
    "",
    "2 / 0",
    "1 +",
    "2mm 3",
    "sqrt(-2)",
    "2(3)",
    "alert(1)",
    "Math.random()",
    "1;2",
    "2^9999",
    "(12",
  ])
    expect(() => calc(s)).toThrow();
});
test("invalid names, cycles, broken links and out of range values are rejected", () => {
  for (const name of ["bad name", "3hole", "pi", "binWidth", "sin", ""])
    expect(() =>
      resolveParameters([{ name, expression: "2" }], [], p),
    ).toThrow();
  expect(() =>
    resolveParameters(
      [{ name: "a", expression: "3" }],
      [dimensionInput(radius, "a", "3")],
      p,
    ),
  ).toThrow("Duplicate");
  expect(() =>
    resolveParameters(
      [{ name: "a", expression: "b" }],
      [dimensionInput(radius, "b", "a")],
      p,
    ),
  ).toThrow("Circular");
  expect(() =>
    resolveParameters([], [dimensionInput(atX, "", "missing")], p),
  ).toThrow("Unknown");
  expect(() =>
    resolveParameters([], [dimensionInput(radius, "", "-1 * 2")], p),
  ).toThrow("between");
  expect(() => dimensionInput(radius, "", "0")).toThrow("between");
  expect(dimensionInput(atX, "", "-10").value).toBe(-10);
  expect(resolveParameters([], [radius], p).relations[0]).toBe(radius);
});
const shapes: Entity[] = [
  [-15, 12],
  [4, 2],
  [9, -1],
  [15, -12],
].map(([x, y], i) => ({ id: String(i), kind: "circle", radius: 2, x, y }));
test("equal spacing sorts anchors, preserves the other axis, and follows endpoint edits", () => {
  for (const kind of ["spaceX", "spaceY"] as const) {
    const rules = groupRules(
      [shapes[2], shapes[0], shapes[3], shapes[1]],
      [],
      kind,
    );
    const refs = relationRefs(rules[0]);
    expect(refs).toHaveLength(4);
    expect(groupRules(shapes, rules, kind)).toHaveLength(1);
    expect(analyzeSketch(shapes, rules, []).dof).toBe(10);
    const axis = kind === "spaceX" ? "x" : "y";
    const other = axis === "x" ? "y" : "x";
    const solved = solveSketch(shapes, rules, [], ["0", "3"]);
    for (let i = 0; i < 4; i++) {
      expect(solved[i][axis]).toBeCloseTo(
        shapes[0][axis] * (1 - (2 * i) / 3),
        4,
      );
      expect(solved[i][other]).toBe(shapes[i][other]);
    }
    const moved = solved.map((e, i) =>
      i === 3 ? { ...e, [axis]: e[axis] + 6 } : e,
    );
    const updated = solveSketch(moved, rules, [], ["0", "3"]);
    expect(updated[1][axis]).toBeCloseTo(solved[1][axis] + 2, 4);
  }
  expect(groupActions(shapes.slice(0, 2), [])).not.toContain("spaceX");
  expect(
    groupActions(
      shapes.map((e) => ({ ...e, x: 0 })),
      [],
    ),
  ).not.toContain("spaceX");
});

test("grid side sketches follow the socket center above the floor", () => {
  const grid = initialProject().presets.grid;
  grid.gridFeatures = [
    { id: "floor", kind: "floor", thickness: 2, includeOffsets: true, chamfer: 0 },
  ];
  const center = moduleCenterInSketch(
    { index: 0, origin: [0, -42, 0], normal: [0, -1, 0] }, grid, "grid",
  );
  expect(center[1]).toBeCloseTo(2 + 4.65 / 2);
  const { values } = resolveParameters([], [], grid, "grid");
  expect(values.get("binWidth")).toBe(126);
  expect(values.get("binDepth")).toBe(84);
  expect(values.get("binHeight")).toBe(4.65);
});
