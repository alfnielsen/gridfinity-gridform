import { expect, test } from "bun:test";
import { type Boundary, type Entity, type Relation } from "../src/model";
import {
  dimensionEnds,
  measureAngle,
  angleDimension,
  analyzeSketch,
  perpendicularEndpoint,
  symmetryReversed,
  solveSketch,
  tangentSide,
} from "../src/sketchConstraints";
import {
  dragHandle,
  arcThrough,
  length,
  minus,
  sketchGeometry,
} from "../src/sketchGeometry";

const disk: Entity = { kind: "circle", id: "a", x: 0, y: 0, radius: 3 };
const rect: Entity = {
  kind: "rect",
  id: "b",
  x: 12,
  y: 4,
  width: 8,
  height: 6,
};
const center = (entity: string) => ({ entity, handle: "center" });
const edge: Boundary = {
  index: 2,
  type: "LINE",
  points: [
    [30, -20],
    [30, 20],
  ],
};
test("dimensioned endpoints and face-edge clearances survive edits and movement", () => {
  const d: Relation = {
    kind: "distance",
    id: "d",
    a: center("a"),
    b: center("b"),
    value: 10,
  };
  const h: Relation = {
    kind: "horizontal",
    id: "h",
    a: center("a"),
    b: center("b"),
  };
  const w: Relation = {
    kind: "distance",
    id: "w",
    a: center("b"),
    b: { edge: 2, type: "LINE" },
    value: 15,
  };
  const moved = solveSketch([disk, rect], [d, h, w], [edge]);
  for (const rule of [d, w]) {
    const [a, b] = dimensionEnds(moved, rule, [edge]);
    expect(length(minus(a, b))).toBeCloseTo(rule.value, 4);
  }
  expect(moved[1].y).toBeCloseTo(moved[0].y, 4);
  expect(moved[1].x).toBeCloseTo(15, 4);
  expect((moved[1] as typeof rect).width).toBe(8);
  expect(() =>
    solveSketch(moved, [w, { ...w, id: "impossible", value: 18 }], [edge]),
  ).toThrow("cannot be satisfied");
});
test("a dimension resizes points on the same shape", () => {
  const d: Relation = {
    kind: "distance",
    id: "d",
    a: { entity: "b", handle: "corner0" },
    b: { entity: "b", handle: "corner1" },
    value: 15,
  };
  const [resized] = solveSketch([rect], [d], []);
  expect((resized as typeof rect).width).toBeCloseTo(15, 5);
});
test("horizontal and vertical dimensions drive the separate spans of diagonal points", () => {
  const horizontal: Relation = {
    id: "width",
    kind: "distance",
    mode: "horizontal",
    a: { entity: "b", handle: "corner2" },
    b: { entity: "b", handle: "corner0" },
    value: 15,
  };
  const vertical: Relation = {
    ...horizontal,
    id: "height",
    mode: "vertical",
    value: 3,
  };
  const [wide] = solveSketch([rect], [horizontal], []);
  expect(wide).toMatchObject({ height: 6 });
  const [a, b] = dimensionEnds(
    solveSketch([wide], [horizontal, vertical], []),
    vertical,
    [],
  );
  expect(a[0] - b[0]).toBeCloseTo(15, 5);
  expect(a[1] - b[1]).toBeCloseTo(3, 5);
});
test("a zero projected dimension can be increased from aligned points", () => {
  const d: Relation = {
    id: "span",
    kind: "distance",
    mode: "vertical",
    a: center("a"),
    b: center("b"),
    value: 0,
  };
  const aligned = solveSketch([disk, rect], [d], [], "a");
  const moved = solveSketch(aligned, [{ ...d, value: 7 }], []);
  expect(Math.abs(moved[0].y - moved[1].y)).toBeCloseTo(7, 5);
  expect(moved[1].x - moved[0].x).toBeCloseTo(12, 5);
});
test("parallel and perpendicular lines keep their lengths through a right-angle turn and later edits", () => {
  const line = (
    id: string,
    angle: number,
    x: number,
  ): Extract<Entity, { kind: "path" }> => ({
    id,
    kind: "path",
    x,
    y: 0,
    segments: [{ kind: "line", constraint: "angle", length: 10, angle }],
  });
  for (const kind of ["parallel", "perpendicular"] as const) {
    const first = line("first", 30, 0);
    const second = line("second", kind === "parallel" ? 120 : 210, 15);
    const r: Relation = {
      id: "direction",
      kind,
      a: { entity: first.id, curve: 0 },
      b: { entity: second.id, curve: 0 },
    };
    let entities: Entity[] = [first, second];
    for (const degrees of [30, 55]) {
      const reference = line(first.id, degrees, 0);
      entities = solveSketch([reference, entities[1]], [r], [], first.id);
      expect(entities[0]).toEqual(reference);
      const c = sketchGeometry(entities[1]).curves[0];
      if (c.kind !== "line") throw Error("Expected straight edge");
      const v = minus(c.b, c.a);
      expect(length(v)).toBeCloseTo(10, 4);
      const relative = Math.atan2(v[1], v[0]) - (degrees * Math.PI) / 180;
      expect(Math.abs(Math.cos(relative))).toBeCloseTo(
        kind === "parallel" ? 1 : 0,
        5,
      );
    }
  }
});
test("two edges on one path accept a right angle and reject conflicting relations", () => {
  const path: Entity = {
    id: "p",
    kind: "path",
    x: 2,
    y: 3,
    segments: [
      { kind: "line", constraint: "horizontal", length: 8, angle: 0 },
      { kind: "line", constraint: "angle", length: 6, angle: 25 },
    ],
  };
  const r: Relation = {
    id: "right",
    kind: "perpendicular",
    a: { entity: "p", curve: 0 },
    b: { entity: "p", curve: 1 },
  };
  const solved = solveSketch([path], [r], []);
  const edge = sketchGeometry(solved[0]).curves[1];
  if (edge.kind !== "line") throw Error("Expected straight edge");
  expect(edge.a[0]).toBeCloseTo(edge.b[0], 5);
  expect(() =>
    solveSketch(solved, [r, { ...r, id: "other", kind: "parallel" }], []),
  ).toThrow("cannot be satisfied");
  expect(() => solveSketch(solved, [{ ...r, b: r.a }], [])).toThrow(
    "different straight edges",
  );
  expect(() =>
    solveSketch(
      [...solved, disk],
      [{ ...r, b: { entity: disk.id, curve: 0 } }],
      [],
    ),
  ).toThrow("straight edges");
});
test("perpendicular keeps both point-on-line ends of a semicircle on the sloped edge", () => {
  const line: Entity = {
    kind: "path",
    id: "slope",
    x: 0,
    y: 0,
    segments: [{ kind: "line", constraint: "angle", angle: 45, length: 40 }],
  };
  const a = { entity: "arc", curve: 0 },
    b = { entity: line.id, curve: 0 };
  const attachments: Relation[] = ["node0", "node1"].map((handle) => ({
    id: handle,
    kind: "pointOnLine",
    a: { entity: a.entity, handle },
    b,
  }));
  for (const height of [18, -8]) {
    const segment = arcThrough([5, 5], [10 - height, 10 + height], [15, 15])!;
    const arc: Entity = {
      id: a.entity,
      kind: "path",
      x: 5,
      y: 5,
      segments: [segment],
    };
    const entities = [arc, line];
    expect(
      perpendicularEndpoint(entities, [], attachments, a, b, [14, 15]),
    ).toBe(1);
    const rules: Relation[] = [
      ...attachments,
      { kind: "perpendicular", id: "right", a, b, endpoint: 1 },
    ];
    const solved = solveSketch(entities, rules, [], line.id);
    expect(solved[1]).toEqual(line);
    const c = sketchGeometry(solved[0]).curves[0];
    if (c.kind !== "arc" || segment.kind !== "arc") throw Error("Expected arc");
    expect(c.a).toEqual([5, 5]);
    expect(c.b[0]).toBeCloseTo(15, 5);
    expect(c.b[1]).toBeCloseTo(15, 5);
    expect(c.sweep).toBe(180 * Math.sign(segment.sweep));
    expect(c.center[0]).toBeCloseTo(10, 5);
    expect(c.center[1]).toBeCloseTo(10, 5);
    const analysis = analyzeSketch(solved, rules, []);
    expect(analysis.dof).toBe(6);
    expect(analysis.redundant.size).toBe(0);
    const resized = solveSketch(
      solved,
      [...rules, { id: "r", kind: "radius", a, value: 9 }],
      [],
      line.id,
    );
    const updated = sketchGeometry(resized[0]).curves[0];
    if (updated.kind !== "arc") throw Error("Expected arc");
    expect(updated.radius).toBeCloseTo(9, 4);
    expect(Math.abs(updated.sweep)).toBeCloseTo(180, 3);
  }
});

test("one attached arc endpoint meets a line at 90 degrees in either pick order", () => {
  const arc: Entity = {
    id: "arc",
    kind: "path",
    x: 0,
    y: 4,
    segments: [{ kind: "arc", angle: 0, radius: 4, sweep: -90 }],
  };
  const line: Entity = {
    id: "line",
    kind: "path",
    x: -10,
    y: 0,
    segments: [
      { kind: "line", length: 20, angle: 0, constraint: "horizontal" },
    ],
  };
  const a = { entity: arc.id, curve: 0 },
    b = { entity: line.id, curve: 0 };
  const joint: Relation = {
    kind: "pointOnLine",
    id: "attach",
    a: { entity: arc.id, handle: "node1" },
    b,
  };
  expect(perpendicularEndpoint([arc, line], [], [joint], a, b, [0, 4])).toBe(1);
  for (const refs of [
    { a, b },
    { a: b, b: a },
  ]) {
    const solved = solveSketch(
      [arc, line],
      [joint, { id: "right", kind: "perpendicular", ...refs }],
      [],
      line.id,
    );
    const c = sketchGeometry(solved[0]).curves[0];
    if (c.kind !== "arc") throw Error("Expected arc");
    expect(c.b[1]).toBeCloseTo(0, 4);
    expect(c.center[1]).toBeCloseTo(0, 4);
    expect(Math.abs(c.b[0] - c.center[0])).toBeCloseTo(c.radius, 4);
    expect(solved[1]).toEqual(line);
  }
});

test("finite line-ellipse tangency and circular external tangency", () => {
  const ellipse: Entity = {
    id: "e",
    kind: "ellipse",
    width: 6,
    height: 4,
    x: 10,
    y: 15,
  };
  const a = { entity: "b", curve: 2 },
    b = { entity: "e", curve: 0 };
  const rule: Relation = {
    id: "t",
    kind: "tangent",
    a,
    b,
    side: tangentSide([rect, ellipse], a, b),
  };
  const fitted = solveSketch([rect, ellipse], [rule], [], "b");
  expect(fitted[1].y).toBeCloseTo(9, 5);
  const c = { ...disk, id: "c", x: 20, radius: 2 };
  const circleRule: Relation = {
    id: "cc",
    kind: "tangent",
    a: { entity: "a", curve: 0 },
    b: { entity: "c", curve: 0 },
    side: 1,
  };
  expect(solveSketch([disk, c], [circleRule], [], "a")[1].x).toBeCloseTo(5, 5);
});
test("dragging an arc midpoint and a shared vertex keeps the other endpoints", () => {
  const path: Entity = {
    id: "p",
    kind: "path",
    x: 0,
    y: 0,
    segments: [
      { kind: "line", angle: 0, length: 8, constraint: "angle" },
      { kind: "arc", radius: 4, angle: 0, sweep: 180 },
    ],
  };
  const moved = dragHandle(path, "mid1", [4, 6]);
  const handle = (e: Entity, id: string) =>
    sketchGeometry(e).handles.find((h) => h.id === id)!.point;
  expect(handle(moved, "mid1")[1]).toBeCloseTo(6, 5);
  expect(length(minus(handle(moved, "node2"), [0, 0]))).toBeLessThan(1e-6);
  const shifted = dragHandle(moved, "node1", [10, 1]);
  expect(length(minus(handle(shifted, "node1"), [10, 1]))).toBeLessThan(1e-6);
  expect(length(minus(handle(shifted, "node2"), [0, 0]))).toBeLessThan(1e-6);
});
test("an initially vertical line can become horizontal without losing its length", () => {
  const path: Entity = {
    kind: "path",
    id: "p",
    x: 2,
    y: 3,
    segments: [{ kind: "line", angle: 90, length: 12, constraint: "angle" }],
  };
  const [aligned] = solveSketch(
    [path],
    [
      {
        id: "h",
        kind: "horizontal",
        a: { entity: "p", handle: "node0" },
        b: { entity: "p", handle: "node1" },
      },
    ],
    [],
  );
  const c = sketchGeometry(aligned).curves[0];
  if (c.kind !== "line") throw Error("Expected line");
  expect(c.a[1]).toBeCloseTo(c.b[1], 6);
  expect(length(minus(c.a, c.b))).toBeCloseTo(12, 6);
});
test("a point-to-edge dimension measures to the nearest point of the finite edge", () => {
  const ends = dimensionEnds(
    [{ ...disk, x: 33, y: 24 }],
    {
      kind: "distance",
      id: "d",
      a: center("a"),
      b: { edge: 2, type: "LINE" },
      value: 5,
    },
    [edge],
  );
  expect(ends[1]).toEqual([30, 20]);
  expect(length(minus(...ends))).toBe(5);
});

test("a circle center projects onto a sketch line and follows edits to that line", () => {
  const line: Entity = {
    kind: "path",
    id: "line",
    x: 2,
    y: 1,
    segments: [{ kind: "line", length: 10, angle: 45, constraint: "angle" }],
  };
  const rule: Relation = {
    id: "on",
    kind: "pointOnLine",
    a: center("a"),
    b: { entity: line.id, curve: 0 },
  };
  // The target center projects beyond the endpoint of the finite segment.
  const [moved, support] = solveSketch(
    [dragHandle(disk, "center", [15, 20]), line],
    [rule],
    [],
    line.id,
  );
  expect(support).toEqual(line);
  expect(moved.x).toBeCloseTo(18, 5);
  expect(moved.y).toBeCloseTo(17, 5);
  expect(moved).toMatchObject({ radius: 3 });
  const vertical = dragHandle(line, "node1", [2, 11]);
  const [updated] = solveSketch([moved, vertical], [rule], [], line.id);
  expect(updated.x).toBeCloseTo(2, 5);
  expect(updated.y).toBeCloseTo(17, 5);
  expect(() =>
    solveSketch([disk], [{ ...rule, b: { entity: disk.id, curve: 0 } }], []),
  ).toThrow("straight sketch edge");
});
test("a path vertex can lie on two sketch lines at their intersection", () => {
  const path: Entity = {
    kind: "path",
    id: "p",
    x: -1,
    y: 0,
    segments: [{ kind: "line", length: 2, angle: 0, constraint: "angle" }],
  };
  const rules: Relation[] = [0, 1].map((curve) => ({
    id: "on" + curve,
    kind: "pointOnLine",
    a: { entity: path.id, handle: "node1" },
    b: { entity: rect.id, curve },
  }));
  const [solved, support] = solveSketch([path, rect], rules, [], [rect.id]);
  expect(support).toEqual(rect);
  const vertex = sketchGeometry(solved).handles.find(
    (h) => h.id === "node1",
  )!.point;
  expect(vertex[0]).toBeCloseTo(16, 5);
  expect(vertex[1]).toBeCloseTo(1, 5);
});
test("a point slides along a single box centerline and stays at the intersection with both", () => {
  const horizontal: Relation = {
    id: "h",
    kind: "centerline",
    a: center("a"),
    b: { axis: "horizontal" },
  };
  const vertical: Relation = {
    ...horizontal,
    id: "v",
    b: { axis: "vertical" },
  };
  const moved = dragHandle(disk, "center", [12, 15]);
  for (const [rules, x, y] of [
    [[horizontal], 12, 9],
    [[vertical], -5, 15],
    [[vertical, horizontal], -5, 9],
  ] as const) {
    const [entity] = solveSketch([moved], [...rules], [], undefined, [-5, 9]);
    expect(entity.x).toBeCloseTo(x, 5);
    expect(entity.y).toBeCloseTo(y, 5);
  }
});

const curve = (entity: string, curve = 0) => ({ entity, curve });
const linePath = (
  id: string,
  angle: number,
  x = 0,
  y = 0,
  length = 10,
): Entity => ({
  kind: "path",
  id,
  x,
  y,
  segments: [{ kind: "line", angle, length, constraint: "angle" }],
});
const semicircle: Entity = {
  kind: "path",
  id: "arc",
  x: 4,
  y: 0,
  segments: [{ kind: "arc", angle: 0, sweep: 180, radius: 4 }],
};
const firstCurve = (e: Entity) => sketchGeometry(e).curves[0];

test("fix locks a shape or just one handle, including after serialization", () => {
  const lock: Relation = {
    id: "f",
    kind: "fix",
    a: { entity: "a" },
    shape: disk,
  };
  const moved = { ...disk, x: 8, y: 5, radius: 6 };
  expect(
    solveSketch([moved], JSON.parse(JSON.stringify([lock])), [])[0],
  ).toEqual(disk);
  expect(solveSketch([moved], [], [])[0]).toEqual(moved);
  const pin: Relation = {
    id: "p",
    kind: "fix",
    a: center("a"),
    position: [0, 0],
  };
  const [pinned] = solveSketch([moved], [pin], []);
  expect(pinned.x).toBeCloseTo(0, 4);
  expect(pinned.y).toBeCloseTo(0, 4);
  expect(pinned).toMatchObject({ radius: 6 });
  expect(() =>
    solveSketch(
      [disk],
      [lock, { id: "r", kind: "radius", a: curve("a"), value: 7 }],
      [],
    ),
  ).toThrow("cannot be satisfied");
});
test("driving radius and diameter propagate through equal circular arcs and circles", () => {
  const equal: Relation = {
    id: "eq",
    kind: "equal",
    a: curve("a"),
    b: curve("arc"),
  };
  for (const kind of ["radius", "diameter"] as const) {
    const rules: Relation[] = [
      equal,
      { id: "size", kind, a: curve("arc"), value: kind === "radius" ? 8 : 16 },
    ];
    const [circle, arc] = solveSketch([disk, semicircle], rules, []);
    expect(firstCurve(circle)).toMatchObject({ rx: expect.closeTo(8, 4) });
    expect(firstCurve(arc)).toMatchObject({ radius: expect.closeTo(8, 4) });
    const changed = solveSketch(
      [dragHandle(circle, "rim0", [25, 0]), arc],
      rules,
      [],
      "a",
    );
    expect(firstCurve(changed[0])).toMatchObject({ rx: expect.closeTo(8, 4) });
  }
});
test("equal links line lengths and both ellipse axes", () => {
  const eq: Relation = {
    id: "eq",
    kind: "equal",
    a: curve("a"),
    b: curve("b"),
  };
  const [square] = solveSketch([rect], [{ ...eq, a: curve("b", 1) }], []);
  if (!square || square.kind !== "rect") throw Error("Expected rectangle");
  expect(square.width).toBeCloseTo(square.height, 5);
  const oval: Entity = { ...rect, kind: "ellipse" };
  const [, b] = solveSketch(
    [{ ...oval, id: "a", height: 10, width: 20 }, oval],
    [eq],
    [],
    "a",
  );
  expect(b).toMatchObject({
    width: expect.closeTo(20, 4),
    height: expect.closeTo(10, 4),
  });
  expect(() => solveSketch([disk, rect], [eq], [])).toThrow("Choose two lines");
});
test("midpoint tracks a straight edge and the arc midpoint, not its chord", () => {
  const mid: Relation = {
    id: "m",
    kind: "midpoint",
    a: center("a"),
    b: curve("b"),
  };
  const [p] = solveSketch([disk, rect], [mid], [], "b");
  expect(p.x).toBeCloseTo(12, 4);
  expect(p.y).toBeCloseTo(1, 4);
  const [q] = solveSketch(
    [p, semicircle],
    [{ ...mid, b: curve("arc") }],
    [],
    "arc",
  );
  expect(q.x).toBeCloseTo(0, 4);
  expect(q.y).toBeCloseTo(4, 4);
});
test("point on curve handles a circle, an ellipse and the finite sweep of an arc", () => {
  const rule: Relation = {
    id: "pc",
    kind: "pointOnCurve",
    a: center("a"),
    b: curve("b"),
  };
  const oval: Entity = { ...rect, kind: "ellipse" };
  const [p] = solveSketch([disk, oval], [rule], [], "b");
  expect(Math.hypot((p.x - 12) / 4, (p.y - 4) / 3)).toBeCloseTo(1, 4);
  const [q] = solveSketch([disk, { ...disk, id: "b" }], [rule], [], "b");
  expect(Math.hypot(q.x, q.y)).toBeCloseTo(3, 4);
  for (const [x, y] of [
    [2, -4],
    [-3, -7],
    [0, 9],
    [0, -4],
  ]) {
    const [arcPoint] = solveSketch(
      [{ ...disk, x, y }, semicircle],
      [{ ...rule, b: curve("arc") }],
      [],
      "arc",
    );
    expect(Math.hypot(arcPoint.x, arcPoint.y)).toBeCloseTo(4, 4);
    expect(arcPoint.y).toBeGreaterThanOrEqual(-1e-5);
  }
});
test("concentric circles and arcs share their center without changing radius", () => {
  const rule: Relation = {
    id: "c",
    kind: "concentric",
    a: curve("arc"),
    b: curve("a"),
  };
  const [, c] = solveSketch(
    [semicircle, { ...disk, x: 13, y: 4 }],
    [rule],
    [],
    "arc",
  );
  expect(c).toMatchObject({
    x: expect.closeTo(0, 4),
    y: expect.closeTo(0, 4),
    radius: 3,
  });
});
test("collinear edges stay on the same line even in opposite directions", () => {
  const r: Relation = {
    id: "c",
    kind: "collinear",
    a: curve("a"),
    b: curve("b"),
  };
  const [, b] = solveSketch(
    [linePath("a", 0), linePath("b", 155, 7, 9)],
    [r],
    [],
    "a",
  );
  const edge = firstCurve(b);
  if (edge.kind !== "line") throw Error("Expected line");
  expect(edge.a[1]).toBeCloseTo(0, 4);
  expect(edge.b[1]).toBeCloseTo(0, 4);
  expect(edge.b[0]).toBeLessThan(edge.a[0]);
});
test("a driving line angle and included angle preserve their side across the 180 degree wrap", () => {
  const rules: Relation[] = [
    { id: "l", kind: "lineAngle", a: curve("a"), value: 175 },
    {
      id: "a",
      kind: "angle",
      a: curve("a"),
      b: curve("b"),
      value: 35,
      side: 1,
    },
  ];
  const result = solveSketch(
    [linePath("a", 130), linePath("b", -120)],
    rules,
    [],
  );
  expect(measureAngle(result, curve("a"))).toBeCloseTo(175, 4);
  expect(measureAngle(result, curve("b"))).toBeCloseTo(-150, 4);
  expect(measureAngle(result, curve("a"), curve("b"))).toBeCloseTo(35, 4);
  expect(() =>
    solveSketch(
      result,
      [...rules, { kind: "parallel", id: "p", a: curve("a"), b: curve("b") }],
      [],
    ),
  ).toThrow("cannot be satisfied");
});
test("point symmetry follows a moving box center and selected circles reflect across an angled line", () => {
  const a = { ...disk, x: 10, y: 2 },
    b = { ...disk, id: "b", x: 2, y: 4, radius: 7 };
  const r: Relation = {
    id: "s",
    kind: "symmetric",
    axis: { axis: "vertical" },
    a: center("a"),
    b: center("b"),
  };
  const [, p] = solveSketch([a, b], [r], [], "a", [3, 2]);
  expect(p).toMatchObject({
    x: expect.closeTo(-4, 4),
    y: expect.closeTo(2, 4),
    radius: 7,
  });
  const axis = linePath("axis", 45);
  const [, q] = solveSketch(
    [a, b, axis],
    [{ ...r, a: curve("a"), b: curve("b"), axis: curve("axis") }],
    [],
    ["a", "axis"],
  );
  expect(q).toMatchObject({
    x: expect.closeTo(2, 4),
    y: expect.closeTo(10, 4),
    radius: expect.closeTo(3, 4),
  });
});
test("symmetric edges match endpoints in the selected orientation", () => {
  const r: Relation = {
    id: "s",
    kind: "symmetric",
    axis: { axis: "vertical" },
    a: curve("a"),
    b: curve("b"),
  };
  const inputs = [linePath("a", 30, 3, 2), linePath("b", -25, -13, 9, 7)];
  const reverse = symmetryReversed(inputs, r, [0, 0]);
  expect(reverse).toBe(true);
  const [first, second] = solveSketch(inputs, [{ ...r, reverse }], [], "a");
  const a = firstCurve(first),
    b = firstCurve(second);
  if (a.kind !== "line" || b.kind !== "line") throw Error("Expected lines");
  expect(b.a[0]).toBeCloseTo(-a.b[0], 4);
  expect(b.a[1]).toBeCloseTo(a.b[1], 4);
  expect(b.b[0]).toBeCloseTo(-a.a[0], 4);
  expect(b.b[1]).toBeCloseTo(a.a[1], 4);
});
test("connected segments use the interior angle in either pick order", () => {
  const a = linePath("a", 0),
    b = linePath("b", 60, 10);
  for (const [first, second] of [
    [curve("a"), curve("b")],
    [curve("b"), curve("a")],
  ]) {
    const initial = angleDimension([a, b], first, second);
    expect(initial.value).toBeCloseTo(120, 4);
    const r: Relation = {
      id: "angle",
      kind: "angle",
      a: first,
      b: second,
      ...initial,
      value: 45,
    };
    const solved = solveSketch([a, b], [r], [], "a");
    expect(measureAngle(solved, curve("b"))).toBeCloseTo(135, 4);
  }
});
test("symmetric arcs with the same winding reflect through their midpoints", () => {
  const pair: Entity[] = [
    semicircle,
    { ...structuredClone(semicircle), id: "b", x: -2, y: 7 },
  ];
  const rule: Relation = {
    kind: "symmetric",
    id: "s",
    a: curve("arc"),
    b: curve("b"),
    axis: { axis: "horizontal" },
  };
  const reverse = symmetryReversed(pair, rule, [0, 0]);
  const [, b] = solveSketch(pair, [{ ...rule, reverse }], [], "arc");
  const c = firstCurve(b);
  if (c.kind !== "arc") throw Error("Expected arc");
  expect(c.mid[0]).toBeCloseTo(0, 4);
  expect(c.mid[1]).toBeCloseTo(-4, 4);
  expect(c.radius).toBeCloseTo(4, 4);
});
