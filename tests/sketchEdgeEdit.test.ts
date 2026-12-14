import { expect, test } from "bun:test";
import { type Entity, type Pt, type Relation } from "../src/model";
import { sketchGeometry } from "../src/sketchGeometry";
import { solveSketch } from "../src/sketchConstraints";
import { edgeLoops } from "../src/sketchProfiles";
import { edgePicker, applyEdgeEdit } from "../src/sketchEdgeEdit";

type State = { entities: Entity[]; relations: Relation[] };
const circle = (id: string, x = 0): Entity => ({
  id,
  kind: "circle",
  x,
  y: 0,
  radius: 10,
});
const line = (
  id: string,
  x: number,
  y: number,
  length: number,
  angle = 0,
): Entity => ({
  id,
  kind: "path",
  standalone: true,
  x,
  y,
  segments: [{ kind: "line", angle, length, constraint: "angle" }],
});
function edit(
  tool: "trim" | "extend",
  { entities, relations }: State,
  point: Pt,
) {
  const pick = edgePicker(tool, entities, relations)(point, 0.01);
  if (!pick || "reason" in pick) throw Error(pick?.reason ?? "Missing pick");
  const result = applyEdgeEdit(entities, relations, pick);
  expect(solveSketch(result.entities, result.relations, [])).toEqual(
    result.entities,
  );
  return result;
}
const trim = (state: State, point: Pt) => edit("trim", state, point);
const extend = (state: State, point: Pt) => edit("extend", state, point);
const curve = (e: Entity) => sketchGeometry(e).curves[0];

test("trimming a circle at the angle seam and two line tails joins both endpoints", () => {
  const initial: State = {
    entities: [circle("c"), line("l", -15, 0, 30)],
    relations: [
      { id: "r", kind: "radius", a: { entity: "c", curve: 0 }, value: 10 },
      {
        id: "length",
        kind: "distance",
        a: { entity: "l", handle: "node0" },
        b: { entity: "l", handle: "node1" },
        value: 30,
      },
    ],
  };
  const before = structuredClone(initial);
  const half = trim(initial, [0, -10]);
  const arc = curve(half.entities[0]);
  expect(arc).toMatchObject({ kind: "arc", radius: 10 });
  if (arc.kind === "arc") expect(arc.sweep).toBeCloseTo(180, 8);
  expect(edgeLoops(half.entities)).toHaveLength(0);
  expect(half.relations.map((r) => r.kind)).toEqual([
    "radius",
    "distance",
    "pointOnLine",
    "pointOnLine",
  ]);
  const short = trim(half, [12, 0]);
  expect(short.dropped).toBe(1);
  const closed = trim(short, [-12, 0]);
  expect(closed.relations.map((r) => r.kind)).toEqual([
    "radius",
    "coincident",
    "coincident",
  ]);
  expect(edgeLoops(closed.entities)[0]).toHaveLength(2);
  expect(initial).toEqual(before);
});

test("intersecting circles retain both major arcs across the angle seam", () => {
  const left = trim(
    { entities: [circle("a", -6), circle("b", 6)], relations: [] },
    [4, 0],
  );
  const closed = trim(left, [-4, 0]);
  const loop = edgeLoops(closed.entities)[0];
  expect(loop).toHaveLength(2);
  for (const arc of loop) {
    expect(arc.kind).toBe("arc");
    if (arc.kind === "arc")
      expect(arc.sweep).toBeCloseTo(
        360 - (2 * Math.atan2(8, 6) * 180) / Math.PI,
      );
  }
  expect(closed.relations.map((r) => r.kind)).toEqual([
    "coincident",
    "coincident",
  ]);
});

test("trim splits a clockwise arc, clips to its sweep, and retains construction status", () => {
  const arc: Entity = {
    kind: "path",
    standalone: true,
    construction: true,
    id: "a",
    x: -10,
    y: 0,
    segments: [{ kind: "arc", radius: 10, angle: 180, sweep: -180 }],
  };
  const chord = line("chord", -12, 8, 24);
  const result = trim({ entities: [arc, chord], relations: [] }, [0, 10]);
  expect(result.entities).toHaveLength(3);
  for (const e of result.entities.slice(0, 2)) {
    expect(e.construction).toBe(true);
    const c = curve(e);
    expect(c).toMatchObject({ kind: "arc", radius: 10 });
    if (c.kind === "arc")
      expect(c.sweep).toBeCloseTo((-Math.atan2(8, 6) * 180) / Math.PI);
  }
  const pick = edgePicker("trim", [arc, line("miss", -12, -8, 24)], []);
  expect(pick([0, -8], 0.1)).toHaveProperty("reason");
  expect(pick([0, -10], 0.1)).toBeNull();
});

test("a split line keeps the axis rule on each side and assigns contacts to the right piece", () => {
  const state: State = {
    entities: [
      line("base", -15, 0, 30),
      line("a", -4, -5, 10, 90),
      line("b", 4, -5, 10, 90),
      line("end", 10, 0, 5, 90),
    ],
    relations: [
      {
        kind: "horizontal",
        id: "h",
        a: { entity: "base", handle: "node0" },
        b: { entity: "base", handle: "node1" },
      },
      {
        kind: "pointOnLine",
        id: "p",
        a: { entity: "end", handle: "node0" },
        b: { entity: "base", curve: 0 },
      },
    ],
  };
  const split = trim(state, [0, 0]);
  expect(split.entities).toHaveLength(5);
  expect(split.relations.filter((r) => r.kind === "horizontal")).toHaveLength(
    2,
  );
  expect(split.relations.find((r) => r.id === "p")).toMatchObject({
    b: { entity: split.entities[1].id, curve: 0 },
  });
  expect(split.entities[1].x).toBeCloseTo(4);
  expect(curve(split.entities[0])).toMatchObject({ kind: "line", b: [-4, 0] });
});

test("a tangent or repeated contact is one cut, and a fixed shape is only a cutter", () => {
  const c = circle("c");
  const tangent = line("t", -15, 10, 30);
  const pick = edgePicker(
    "trim",
    [c, tangent, line("second", 0, 10, 5, 90)],
    [],
  );
  expect(pick([10, 0], 0.1)).toHaveProperty("reason");
  expect(pick([15, 4], 0.1)).toBeNull();
  const state: State = {
    entities: [c, line("l", -15, 0, 30)],
    relations: [{ kind: "fix", id: "lock", a: { entity: "c" }, shape: c }],
  };
  expect(
    edgePicker("trim", state.entities, state.relations)([0, 10], 0.1),
  ).toHaveProperty("reason");
  expect(trim(state, [14, 0]).entities[0]).toEqual(c);
});

test("cutting a rectangle edge opens the path without an implicit closing chord", () => {
  const rect: Entity = {
    id: "r",
    kind: "rect",
    width: 20,
    height: 10,
    x: 0,
    y: 0,
  };
  const result = trim(
    { entities: [rect, line("bar", 0, 0, 10, 90)], relations: [] },
    [5, 5],
  );
  expect(result.entities).toHaveLength(5);
  expect(result.relations.filter((r) => r.kind === "coincident")).toHaveLength(
    3,
  );
  expect(edgeLoops(result.entities)).toHaveLength(0);
});

function arc(id: string, start: number, sweep: number, cx = 0): Entity {
  const a = (start * Math.PI) / 180;
  return {
    id,
    kind: "path",
    standalone: true,
    x: cx + 10 * Math.cos(a),
    y: 10 * Math.sin(a),
    segments: [{ kind: "arc", radius: 10, angle: start, sweep }],
  };
}

test("Extend picks the first finite hit from either end and keeps the original line editable", () => {
  const state: State = {
    entities: [
      line("base", -2, 0, 4),
      circle("ring"),
      line("stop", 6, -2, 4, 90),
      line("short", 3, 1, 5, 90),
      arc("miss", 60, 70, 6),
    ],
    relations: [
      {
        kind: "horizontal",
        id: "h",
        a: { entity: "base", handle: "node0" },
        b: { entity: "base", handle: "node1" },
      },
      {
        kind: "distance",
        id: "length",
        a: { entity: "base", handle: "node0" },
        b: { entity: "base", handle: "node1" },
        value: 4,
      },
    ],
  };
  const before = structuredClone(state);
  const right = extend(state, [1, 0]);
  expect(right.dropped).toBe(1);
  expect(right.relations.map((r) => r.kind)).toEqual([
    "horizontal",
    "pointOnLine",
  ]);
  expect(curve(right.entities[0])).toMatchObject({ a: [-2, 0], b: [6, 0] });
  const left = extend(right, [-1, 0]);
  expect(left.entities[0].id).toBe("base");
  expect(curve(left.entities[0])).toMatchObject({ a: [-10, 0], b: [6, 0] });
  expect(left.relations.at(-1)).toMatchObject({
    kind: "pointOnCurve",
    a: { handle: "node0" },
    b: { entity: "ring" },
  });
  expect(left.entities.slice(1)).toEqual(state.entities.slice(1));
  expect(state).toEqual(before);
});

test("Extend to arc endpoints closes a profile, and a hit within the arc creates a sliding contact", () => {
  const sides: State = {
    entities: [line("base", -4, 0, 8), arc("cap", 0, 180)],
    relations: [],
  };
  const closed = extend(extend(sides, [-3, 0]), [3, 0]);
  expect(closed.relations.map((r) => r.kind)).toEqual([
    "coincident",
    "coincident",
  ]);
  expect(edgeLoops(closed.entities)[0]).toHaveLength(2);
  const interior = extend(
    { entities: [line("l", 0, 6, 3), arc("cap", 0, 180)], relations: [] },
    [2, 6],
  );
  expect(interior.relations[0].kind).toBe("pointOnCurve");
  expect(curve(interior.entities[0])).toMatchObject({ b: [8, 6] });
});

test("both ends of a clockwise arc extend to a line with the original center and radius", () => {
  const state: State = {
    entities: [arc("a", 135, -90), line("bar", -10, 0, 20)],
    relations: [
      { kind: "radius", id: "r", a: { entity: "a", curve: 0 }, value: 10 },
    ],
  };
  const x = Math.sqrt(50);
  const closed = extend(extend(state, [-x, x]), [x, x]);
  const c = curve(closed.entities[0]);
  expect(c.kind).toBe("arc");
  if (c.kind === "arc") {
    expect(c.center[0]).toBeCloseTo(0);
    expect(c.center[1]).toBeCloseTo(0);
    expect(c.radius).toBe(10);
    expect(c.sweep).toBeCloseTo(-180);
  }
  expect(closed.relations.map((r) => r.kind)).toEqual([
    "radius",
    "coincident",
    "coincident",
  ]);
  expect(edgeLoops(closed.entities)[0]).toHaveLength(2);
});

test("an arc extending across zero stops at the first contact on the actual circle or arc", () => {
  for (const other of [circle("round", 12), arc("round", 90, 90, 12)]) {
    const result = extend(
      { entities: [arc("a", 180, 90), other], relations: [] },
      [0, -10],
    );
    const c = curve(result.entities[0]);
    expect(c.kind).toBe("arc");
    if (c.kind === "arc") {
      expect(c.b[0]).toBeCloseTo(6);
      expect(c.b[1]).toBeCloseTo(other.kind === "circle" ? -8 : 8);
      expect(c.sweep).toBeLessThan(360);
    }
    expect(result.relations[0].kind).toBe("pointOnCurve");
  }
});

test("Extend rejects unreachable hits, a full turn, and moving a fixed point", () => {
  const base = line("base", 0, 0, 3);
  const pick = edgePicker(
    "extend",
    [base, line("behind", -5, -2, 4, 90), line("parallel", 2, 3, 6)],
    [],
  );
  expect(pick([2, 0], 0.1)).toHaveProperty("reason");
  expect(
    edgePicker(
      "extend",
      [arc("a", 0, 180), line("l", -10, 0, 20)],
      [],
    )([0, 10], 0.1),
  ).toHaveProperty("reason");
  const locked: State = {
    entities: [base, circle("ring")],
    relations: [
      {
        kind: "fix",
        id: "lock",
        a: { entity: "base", handle: "node1" },
        position: [3, 0],
      },
    ],
  };
  expect(() => extend(locked, [3, 0])).toThrow("Unfix");
  expect(extend(locked, [0, 0]).relations[0]).toEqual(locked.relations[0]);
});
