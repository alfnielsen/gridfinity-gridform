import { expect, test } from "bun:test";
import { type Entity, type Relation } from "../src/model";
import {
  analyzeSketch,
  ConstraintConflict,
  solveSketch,
} from "../src/sketchConstraints";
import {
  conflictSet,
  groupActions,
  groupRules,
  missingDimensions,
  withoutShapes,
} from "../src/sketchActions";

const a: Entity = { id: "a", kind: "circle", x: -7, y: 2, radius: 4 };
const b: Entity = { ...a, id: "b", x: 12, y: 8, radius: 6 };
const c: Entity = { ...a, id: "c", x: 21, y: 11, radius: 3 };
const shapes = [a, b, c];
const line = {
  kind: "line",
  length: 10,
  angle: 0,
  constraint: "horizontal",
} as const;
const path: Entity = { id: "p", kind: "path", x: 4, y: 3, segments: [line] };
const radius: Relation = {
  id: "size",
  kind: "radius",
  a: { entity: "a", curve: 0 },
  value: 4,
};

test("a batch respects pick order and skips reverse duplicates", () => {
  const group = [b, a, c];
  const sizes = groupRules(group, [], "equal");
  const rules = groupRules(group, sizes, "horizontal");
  expect(groupRules([b, a], rules, "equal")).toHaveLength(4);
  expect(groupRules([a, b], rules, "horizontal")).toHaveLength(4);
  const solved = solveSketch(shapes, rules, [], b.id);
  for (const e of solved) {
    expect(e.y).toBeCloseTo(b.y, 4);
    expect(e.kind === "circle" && e.radius).toBeCloseTo(b.radius, 4);
  }
  expect(groupActions(group, rules)).not.toContain("parallel");
  const fixed = groupRules(group, rules, "fix");
  expect(groupActions(group, fixed)).toEqual(["unfix"]);
  expect(groupRules(group, fixed, "unfix")).toEqual(rules);
});
test("batch equality constrains both rectangle dimensions and excludes ambiguous paths", () => {
  const r: Entity = { id: "a", kind: "rect", width: 15, height: 5, x: 1, y: 2 };
  const group = [r, { ...r, id: "b", width: 20, height: 30 }];
  const rules = groupRules(group, [], "equal");
  expect(rules).toHaveLength(2);
  const second = solveSketch(group, rules, [], "a")[1];
  expect(second.kind === "rect" && second.width).toBeCloseTo(15, 4);
  expect(second.kind === "rect" && second.height).toBeCloseTo(5, 4);
  expect(groupActions([path, { ...path, id: "q" }], [])).toContain("parallel");
  expect(
    groupActions([path, { ...path, id: "q", segments: [line, line] }], []),
  ).not.toContain("equal");
});
test("auto dimensions span only the remaining freedom, preserving exact geometry", () => {
  const arc = { kind: "arc", radius: 3, angle: 0, sweep: -180 } as const;
  const vertical = { ...line, angle: 90, constraint: "vertical" } as const;
  const vectors: Entity[] = [
    a,
    { ...a, id: "b", x: 20 },
    { id: "rect", kind: "rect", width: 12, height: 8, x: 0, y: 0 },
    { id: "oval", kind: "ellipse", width: 7, height: 13, x: -1, y: -3 },
    {
      id: "hex",
      kind: "polygon",
      radius: 12,
      angle: 7,
      sides: 6,
      x: 10,
      y: 15,
    },
    { id: "t", kind: "text", text: "A", size: 9, x: 1, y: 2 },
    {
      ...path,
      construction: true,
      segments: [
        line,
        arc,
        { ...line, angle: 12, constraint: "angle" },
        { ...arc, angle: 45, sweep: 48 },
      ],
    },
    {
      ...path,
      id: "closed",
      segments: [
        line,
        vertical,
        { ...line, angle: 180 },
        { ...vertical, angle: -90 },
      ],
    },
  ];
  const rules = groupRules(vectors.slice(0, 2), [radius], "equal");
  const center: [number, number] = [3, -4];
  const original = structuredClone(vectors);
  const extra = missingDimensions(vectors, rules, [], center);
  expect(extra.length).toBe(analyzeSketch(vectors, rules, [], center).dof);
  expect(extra.some((r) => r.kind === "fix")).toBeFalse();
  const all = [...rules, ...extra];
  expect(solveSketch(vectors, all, [], undefined, center)).toEqual(original);
  expect(analyzeSketch(vectors, all, [], center)).toEqual({
    dof: 0,
    movable: new Set(),
    redundant: new Set(),
  });
  expect(missingDimensions(vectors, all, [], center)).toEqual([]);
  expect(vectors).toEqual(original);
});
test("signed coordinate dimensions follow box center and allow edits", () => {
  const rules = missingDimensions([a], [], [], [2, 3]);
  expect(rules).toHaveLength(3);
  const shifted = solveSketch([a], rules, [], undefined, [4, 5])[0];
  expect(shifted.x).toBeCloseTo(-5, 4);
  expect(shifted.y).toBeCloseTo(4, 4);
  const edited = solveSketch(
    [a],
    rules.map((r) => (r.kind === "xPosition" ? { ...r, value: -12 } : r)),
    [],
    undefined,
    [2, 3],
  )[0];
  expect(edited.x).toBeCloseTo(-10, 4);
});
test("redundancy is evaluated per whole rule including locks and partial dependence", () => {
  const same = { ...b, y: a.y, x: a.x };
  const rules = groupRules([a, same], [], "horizontal");
  const joined = groupRules([a, same], rules, "coincident");
  expect(analyzeSketch([a, same], joined, []).redundant.size).toBe(0);
  const redundant = groupRules([a, same], joined, "vertical");
  expect(analyzeSketch([a, same], redundant, []).redundant).toEqual(
    new Set([redundant.at(-1)!.id]),
  );
  const fixed = groupRules(shapes, [radius], "fix");
  expect(analyzeSketch(shapes, fixed, []).redundant).toEqual(new Set(["size"]));
  expect(missingDimensions(shapes, fixed, [])).toEqual([]);
});
test("diagnostics isolate an indirect conflict despite many unrelated rules", () => {
  const others = Array.from({ length: 20 }, (_, i) => ({
    ...a,
    id: "other" + i,
  }));
  const local = [a, { ...b, radius: 4 }, c];
  const old = groupRules(
    local.slice(0, 2),
    [radius, ...missingDimensions(others, [], [])],
    "equal",
  );
  const conflict = {
    ...radius,
    id: "edit",
    a: { entity: "b", curve: 0 },
    value: 9,
  };
  const rules = [...old, conflict];
  const entities = [...others, ...local];
  expect(() => solveSketch(entities, rules, [])).toThrow(ConstraintConflict);
  expect(conflictSet(entities, rules, old, [])).toEqual([
    radius,
    old.at(-1)!,
    conflict,
  ]);
  expect(solveSketch(entities, old, [])).toEqual(entities);
});

test("deleting several shapes removes only their dependent relations, including group and axis references", () => {
  const edge = (entity: string) => ({ entity, curve: 0 });
  const rules: Relation[] = [
    radius,
    { kind: "equal", id: "pair", a: edge(a.id), b: edge(b.id) },
    {
      kind: "symmetric",
      id: "mirror",
      a: edge(a.id),
      b: edge(c.id),
      axis: edge(path.id),
    },
    ...groupRules(shapes, [], "spaceX"),
  ];
  const before = [...shapes, path];
  const next = withoutShapes(before, rules, [b.id, path.id]);
  expect(next.entities).toEqual([a, c]);
  expect(next.relations).toEqual([radius]);
  expect(before).toHaveLength(4);
  expect(rules).toHaveLength(4);
  expect(
    withoutShapes(
      before,
      rules,
      before.map((e) => e.id),
    ),
  ).toEqual({ entities: [], relations: [] });
});
