import { expect, test } from "bun:test";
import { type Boundary, type Entity, type Pt, isProfile } from "../src/model";
import { sketchGeometry, length, minus, angle } from "../src/sketchGeometry";
import {
  attachment,
  inferPick,
  inferredEdge,
  inferenceLabel,
} from "../src/sketchInference";
import { smartDimension } from "../src/smartDimension";
import {
  analyzeSketch,
  dimensionEnds,
  solveSketch,
} from "../src/sketchConstraints";

const line = (
  id: string,
  x = 0,
  y = 0,
  direction = 0,
): Extract<Entity, { kind: "path" }> => ({
  id,
  kind: "path",
  x,
  y,
  segments: [
    { kind: "line", angle: direction, length: 12, constraint: "angle" },
  ],
});
const circle: Entity = { kind: "circle", id: "circle", x: 6, y: 5, radius: 5 };
const arc: Entity = {
  kind: "path",
  id: "arc",
  x: 4,
  y: 0,
  segments: [{ kind: "arc", radius: 4, angle: 0, sweep: 180 }],
};
const edge = (entity: string) => ({ entity, curve: 0 });
const center = { entity: circle.id, handle: "center" };

test("construction vectors still drive geometry without supplying profiles", () => {
  for (const item of [
    circle,
    arc,
    { kind: "rect" as const, id: "rect", width: 8, height: 5, x: 0, y: 0 },
  ]) {
    expect(isProfile(item)).toBe(true);
    expect(isProfile({ ...item, construction: true })).toBe(false);
  }
  expect(isProfile(line("a"))).toBe(false);
  const guide = { ...line("guide"), construction: true };
  const pick = inferPick({
    tool: "circle",
    point: [6.5, 0.2],
    entities: [guide],
    tolerance: 1,
  });
  expect(pick.point).toEqual([6, 0]);
  const rules = attachment(pick, center);
  expect(rules[0].kind).toBe("midpoint");
  const result = solveSketch([{ ...guide, x: 10 }, circle], rules, [], "guide");
  expect(result[1].x).toBeCloseTo(16, 4);
  expect(result[1].y).toBeCloseTo(0, 4);
});
test("ruler infers circle diameter, arc radius, ellipse spans and edge length", () => {
  const oval: Entity = {
    kind: "ellipse",
    width: 8,
    height: 6,
    id: "oval",
    x: 0,
    y: 0,
  };
  const shapes = [circle, arc, oval, line("a")];
  expect(smartDimension(shapes, [], edge("circle"))).toMatchObject({
    kind: "diameter",
    value: 10,
  });
  expect(smartDimension(shapes, [], edge("arc"))).toMatchObject({
    kind: "radius",
    value: 4,
  });
  expect(
    smartDimension(shapes, [], edge("oval"), undefined, [4, 0]),
  ).toMatchObject({ value: 8 });
  expect(
    smartDimension(shapes, [], edge("oval"), undefined, [0, 3]),
  ).toMatchObject({ value: 6 });
  expect(smartDimension(shapes, [], edge("a"))).toBeNull();
  const d = smartDimension(shapes, [], edge("a"), edge("a"));
  if (d?.kind !== "distance") throw Error("Expected a distance");
  expect(d.value).toBe(12);
  const changed = solveSketch(shapes, [{ ...d, value: 18 }], []);
  const c = sketchGeometry(changed[3]).curves[0];
  if (c.kind !== "line") throw Error("Expected straight line");
  expect(length(minus(c.b, c.a))).toBeCloseTo(18, 4);
});
test("two lines give a driving angle or a parallel gap that follows edits", () => {
  const shapes = [line("a"), line("b", 12, 5, 180)];
  const gap = smartDimension(shapes, [], edge("a"), edge("b"));
  if (gap?.kind !== "gap") throw Error("Expected a gap");
  expect(gap.value).toBeCloseTo(5, 5);
  const moved = solveSketch(
    [shapes[0], line("b", 12, 7, 160)],
    [{ ...gap, value: 9 }],
    [],
    "a",
  );
  const c = sketchGeometry(moved[1]).curves[0];
  if (c.kind !== "line") throw Error("Expected straight line");
  expect(c.a[1]).toBeCloseTo(9, 4);
  expect(c.b[1]).toBeCloseTo(9, 4);
  const a = smartDimension(
    [line("a"), line("b", 12, 0, 45)],
    [],
    edge("a"),
    edge("b"),
  );
  expect(a?.kind).toBe("angle");
  if (a?.kind === "angle") expect(a.value).toBeCloseTo(135, 4);
});
test("smart point-to-line distances measure to the infinite line in either order", () => {
  const shapes = [line("a"), { ...circle, x: 20 }];
  for (const [a, b] of [
    [edge("a"), center],
    [center, edge("a")],
  ]) {
    const d = smartDimension(shapes, [], a, b);
    if (d?.kind !== "distance") throw Error("Expected distance");
    expect(d.value).toBeCloseTo(5, 5);
    const result = solveSketch(shapes, [{ ...d, value: 8 }], [], "a");
    expect(result[1].x).toBeCloseTo(20, 5);
    expect(result[1].y).toBeCloseTo(8, 4);
    expect(dimensionEnds(result, d, [])[1]).toEqual([20, 0]);
  }
});
test("circle gaps measure along the line normal in either pick order and follow radius edits", () => {
  const guide = line("a", 0, 0, 45);
  const disk = { ...circle, x: -1, y: 9, radius: 2 };
  for (const [first, second] of [
    [edge("circle"), edge("a")],
    [edge("a"), edge("circle")],
  ]) {
    const gap = smartDimension([disk, guide], [], first, second);
    if (gap?.kind !== "circleGap") throw Error("Expected a circle gap");
    expect(gap.value).toBeCloseTo(Math.sqrt(50) - 2, 6);
    const [rim, foot] = dimensionEnds([disk, guide], gap, []);
    expect(rim[0]).toBeCloseTo(-1 + Math.SQRT2, 6);
    expect(rim[1]).toBeCloseTo(9 - Math.SQRT2, 6);
    expect(foot[0]).toBeCloseTo(4, 6);
    expect(foot[1]).toBeCloseTo(4, 6);
    const edited = { ...gap, value: 3 };
    const moved = solveSketch(
      [{ ...disk, radius: 4 }, guide],
      [edited],
      [],
      "a",
    );
    expect(moved[1]).toEqual(guide);
    expect(moved[0]).toMatchObject({ radius: 4 });
    expect(moved[0].y - moved[0].x).toBeCloseTo(7 * Math.SQRT2, 4);
  }
});

test("intersecting lines give zero clearance and keep the circle on its side of the line", () => {
  const guide = line("a");
  const shapes = [{ ...circle, y: -3 }, guide];
  const gap = smartDimension(shapes, [], edge("a"), edge("circle"));
  if (gap?.kind !== "circleGap") throw Error("Expected a circle gap");
  expect(gap.value).toBe(0);
  const tangent = solveSketch(shapes, [gap], [], "a");
  expect(tangent[0].y).toBeCloseTo(-5, 4);
  const moved = solveSketch([circle, guide], [{ ...gap, value: 2 }], [], "a");
  expect(moved[0].y).toBeCloseTo(-7, 4);
});

test("circle gaps and tangency follow straight face edges through reversal and translation", () => {
  const ref = { edge: 3, type: "LINE" };
  const wall: Boundary = {
    index: 3,
    type: "LINE",
    points: [
      [-2, 0],
      [-2, 10],
    ],
  };
  const rebuilt: Boundary = {
    ...wall,
    points: [
      [1, 10],
      [1, 0],
    ],
  };
  for (const [a, b] of [
    [ref, edge("circle")],
    [edge("circle"), ref],
  ]) {
    const gap = smartDimension([circle], [wall], a, b);
    if (gap?.kind !== "circleGap") throw Error("Expected a circle gap");
    expect(gap.value).toBe(3);
    expect(dimensionEnds([circle], gap, [wall])).toEqual([
      [1, 5],
      [-2, 5],
    ]);
    expect(analyzeSketch([circle], [gap], [wall]).dof).toBe(2);
    const moved = solveSketch([circle], [gap], [rebuilt]);
    expect(moved[0].x).toBeCloseTo(9, 4);
    const tangent = solveSketch(
      moved,
      [{ kind: "tangent", id: "touch", a: gap.a, b: gap.b, side: gap.side }],
      [rebuilt],
    );
    expect(tangent[0].x).toBeCloseTo(6, 4);
    expect(() => solveSketch([circle], [gap], [])).toThrow("supporting edge");
  }
});

test("a rim gap, a diameter and tangency to a sloped line fully locate a circle", () => {
  const guide = line("guide", 8, 0, 45);
  const wall: Boundary = {
    index: 0,
    type: "LINE",
    points: [
      [0, 0],
      [0, 20],
    ],
  };
  const shapes = [circle, guide];
  const gap = smartDimension(shapes, [wall], edge("circle"), {
    edge: 0,
    type: "LINE",
  });
  if (gap?.kind !== "circleGap") throw Error("Expected a circle gap");
  const rules = [
    {
      id: "anchor",
      kind: "fix" as const,
      a: { entity: guide.id },
      shape: guide,
    },
    { ...gap, value: 3 },
    { id: "size", kind: "diameter" as const, a: edge("circle"), value: 10 },
    {
      id: "touch",
      kind: "tangent" as const,
      a: edge("circle"),
      b: edge("guide"),
      side: 1,
    },
  ];
  const solved = solveSketch(shapes, rules, [wall]);
  expect(solved[0].x).toBeCloseTo(8, 4);
  expect(solved[0].y).toBeCloseTo(5 * Math.SQRT2, 4);
  expect(analyzeSketch(solved, rules, [wall]).dof).toBe(0);
});

test("arc gaps use the selected path segment and work in either pick order", () => {
  const path = line("path", -8);
  path.segments.push({ kind: "arc", radius: 4, angle: 0, sweep: 180 });
  const arcRef = { entity: path.id, curve: 1 };
  const guide = line("guide", -6, 7);
  const shapes = [path, guide];
  for (const [first, second] of [
    [arcRef, edge("guide")],
    [edge("guide"), arcRef],
  ]) {
    const gap = smartDimension(shapes, [], first, second);
    if (gap?.kind !== "circleGap") throw Error("Expected an arc gap");
    expect(gap.a).toEqual(arcRef);
    expect(gap.value).toBeCloseTo(3, 6);
    expect(dimensionEnds(shapes, gap, [])).toEqual([
      [0, 4],
      [0, 7],
    ]);
    const updated = solveSketch(shapes, [{ ...gap, value: 5 }], [], guide.id);
    expect(updated[0].y).toBeCloseTo(-2, 4);
    expect(updated[1]).toEqual(guide);
  }
});

test("a clockwise arc can be dimensioned or tangent to a straight face edge", () => {
  const lower = {
    ...arc,
    segments: [{ kind: "arc" as const, radius: 4, angle: 0, sweep: -180 }],
  };
  const face: Boundary = {
    index: 4,
    type: "LINE",
    points: [
      [6, -7],
      [-6, -7],
    ],
  };
  const ref = { edge: 4, type: "LINE" };
  const gap = smartDimension([lower], [face], ref, edge("arc"));
  if (gap?.kind !== "circleGap") throw Error("Expected an arc gap");
  expect(gap.value).toBeCloseTo(3, 6);
  const tangent = {
    id: "touch",
    kind: "tangent" as const,
    a: gap.a,
    b: ref,
    side: gap.side,
  };
  for (const rule of [tangent, { ...gap, value: 0 }]) {
    const result = solveSketch([lower], [rule], [face]);
    expect(result[0].y).toBeCloseTo(-3, 4);
    expect(result[0]).toMatchObject({ segments: lower.segments });
    const [rim, foot] = dimensionEnds(result, gap, [face]);
    expect(length(minus(rim, foot))).toBeLessThan(1e-5);
  }
});

test("arc clearance stops at an endpoint when the radial projection misses the sweep", () => {
  const guide = line("guide", -6, -4);
  const shapes = [arc, guide];
  const gap = smartDimension(shapes, [], edge("arc"), edge("guide"));
  if (gap?.kind !== "circleGap") throw Error("Expected an arc gap");
  expect(gap.value).toBeCloseTo(4, 6);
  const [rim, foot] = dimensionEnds(shapes, gap, []);
  expect(Math.abs(rim[0])).toBeCloseTo(4, 6);
  expect(foot[1]).toBe(-4);
  const locked = shapes.map((shape) => ({
    id: "lock-" + shape.id,
    kind: "fix" as const,
    a: { entity: shape.id },
    shape,
  }));
  expect(() =>
    solveSketch(shapes, [...locked, { ...gap, value: 0 }], []),
  ).toThrow();
});

test("automatic snaps prioritize vertices and special points and leave diagonals alone", () => {
  const guide = line("a");
  const infer = (point: Pt, tolerance = 1) =>
    inferPick({
      tool: "line",
      entities: [guide],
      point,
      start: [1, 5],
      tolerance,
    });
  expect(infer([1.2, 15]).axis).toBe("vertical");
  expect(infer([10, 5.2]).axis).toBe("horizontal");
  expect(infer([9, 11]).axis).toBeUndefined();
  expect(infer([10, 5.2], 0).axis).toBeUndefined();
  expect(attachment(infer([11.8, 0.3]), center)[0]).toMatchObject({
    kind: "coincident",
    b: { entity: "a", handle: "node1" },
  });
  expect(
    inferPick({
      tool: "circle",
      entities: [arc],
      point: [0.2, 4.2],
      tolerance: 1,
    }).attach,
  ).toEqual(edge("arc"));
});
test("circle and line tangencies are exact, finite and persistent", () => {
  const guide = line("a");
  const pick = inferPick({
    tool: "circle",
    entities: [guide],
    start: [6, 5],
    point: [6, 0.3],
    tolerance: 1,
  });
  expect(pick.point).toEqual([6, 0]);
  const rules = inferredEdge(pick, circle, [guide]);
  expect(rules[0].kind).toBe("tangent");
  const moved = solveSketch([guide, { ...circle, y: 10 }], rules, [], "a");
  expect(moved[1].y).toBeCloseTo(5, 4);
  const along = (x: number) =>
    inferPick({
      tool: "line",
      entities: [circle],
      start: [0, 0],
      point: [x, 0.1],
      tolerance: 1,
    });
  expect(along(12).tangent).toEqual(edge("circle"));
  expect(along(12).point[1]).toBeCloseTo(0, 5);
  expect(along(4).tangent).toBeUndefined();
});
test("a path can infer tangency going from a line to an arc and back", () => {
  const path = line("path");
  const pick = inferPick({
    tool: "arc",
    path,
    entities: [path],
    start: [12, 0],
    through: [16.1, 4],
    point: [12, 8],
    tolerance: 1,
  });
  expect(pick.arc?.kind).toBe("arc");
  const next = { ...path, segments: [...path.segments, pick.arc!] };
  const rules = inferredEdge(pick, next, [path]);
  expect(solveSketch([next], rules, [])[0]).toEqual(next);
  const end = inferPick({
    tool: "line",
    path: next,
    entities: [next],
    start: [12, 8],
    point: [0, 8.2],
    tolerance: 1,
  });
  expect(end.tangent).toEqual({ entity: "path", curve: 1 });
  expect(angle(minus(end.point, [12, 8]))).toBeCloseTo(180, 4);
});

test("snapping to either end of a separate line can infer a tangent arc", () => {
  const edge = { ...line("bar"), standalone: true };
  for (const sign of [-1, 1]) {
    const x = sign === 1 ? 12 : 0;
    const start: Pt = [x, 0];
    const pick = inferPick({
      tool: "arc",
      entities: [edge],
      start,
      startAttach: { entity: edge.id, handle: sign === 1 ? "node1" : "node0" },
      through: [x + sign * 4.1, 4],
      point: [x, 8],
      tolerance: 1,
    });
    expect(pick.tangent).toEqual({ entity: edge.id, curve: 0 });
    expect(pick.arc).toMatchObject({
      kind: "arc",
      radius: 4,
      sweep: sign * 180,
    });
  }
});

test("line and arc endpoints snap to a circle rim and follow radius edits", () => {
  for (const tool of ["line", "arc"]) {
    const pick = inferPick({
      tool,
      entities: [circle],
      start: [16, 5],
      through: tool === "arc" ? [12, 10] : undefined,
      point: [9.06, 9.08],
      tolerance: 0.25,
    });
    expect(inferenceLabel(pick)).toBe("Point on circle");
    expect(pick.point[0]).toBeCloseTo(9, 6);
    expect(pick.point[1]).toBeCloseTo(9, 6);
    const rules = attachment(pick, { entity: "bar", handle: "node1" });
    expect(rules[0]).toMatchObject({ kind: "pointOnCurve", b: edge("circle") });
    const [bar] = solveSketch(
      [
        { ...line("bar", -3, 9), standalone: true },
        { ...circle, radius: 8 },
      ],
      rules,
      [],
      "circle",
    );
    const end = sketchGeometry(bar).handles[1].point;
    expect(length(minus(end, [circle.x, circle.y]))).toBeCloseTo(8, 4);
  }
});

test("arc snaps respect both sweep directions and prioritize endpoints and midpoints", () => {
  for (const sign of [-1, 1]) {
    const target = {
      ...arc,
      standalone: true,
      segments: [
        { kind: "arc" as const, radius: 4, angle: 0, sweep: 180 * sign },
      ],
    };
    const pick = (point: Pt, tolerance = 0.3) =>
      inferPick({
        tool: "line",
        point,
        tolerance,
        entities: [target],
      });
    const hit = pick([2.46, 3.28 * sign]);
    expect(inferenceLabel(hit)).toBe("Point on arc");
    expect(length(hit.point)).toBeCloseTo(4, 6);
    const [rule] = attachment(hit, { entity: "bar", handle: "node0" });
    expect(rule).toMatchObject({ kind: "pointOnCurve", b: edge("arc") });
    const [bar] = solveSketch(
      [line("bar", 3, -6 * sign), target],
      [rule],
      [],
      "arc",
    );
    expect(bar.x).toBeCloseTo(4, 4);
    expect(bar.y).toBeCloseTo(0, 4);
    expect(pick([2.4, -3.2 * sign]).attach).toBeUndefined();
    expect(pick([2.4, 3.2 * sign], 0).attach).toBeUndefined();
    expect(inferenceLabel(pick([4, sign * 0.1]))).toBe("Coincident");
    expect(inferenceLabel(pick([0.1, sign * 4]))).toBe("Midpoint");
  }
});
