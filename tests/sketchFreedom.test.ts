import { expect, test } from "bun:test";
import { type Entity, type Relation, type Boundary } from "../src/model";
import { sketchFreedom, solveSketch } from "../src/sketchConstraints";

const disk: Entity = { kind: "circle", id: "a", x: 0, y: 0, radius: 5 };
const other: Entity = { ...disk, id: "b", x: 12 };
const center = (entity: string) => ({ entity, handle: "center" });
const edge = (entity: string) => ({ entity, curve: 0 });
const pin: Relation = {
  id: "pin",
  kind: "fix",
  a: center("a"),
  position: [0, 0],
};
const size: Relation = { id: "size", kind: "radius", a: edge("a"), value: 5 };
const equal: Relation = { id: "eq", kind: "equal", a: edge("a"), b: edge("b") };
const lock: Relation = {
  id: "lock",
  kind: "fix",
  a: { entity: "a" },
  shape: disk,
};

test("a circle loses two translations and one radius, including with redundant constraints", () => {
  expect(sketchFreedom([], [], []).dof).toBe(0);
  expect(sketchFreedom([disk], [], []).dof).toBe(3);
  expect(sketchFreedom([disk], [pin], []).dof).toBe(1);
  expect(sketchFreedom([disk], [pin, { ...pin, id: "copy" }], []).dof).toBe(1);
  expect(sketchFreedom([disk], [pin, size], [])).toEqual({
    dof: 0,
    movable: new Set(),
  });
  expect(sketchFreedom([disk], [lock, pin, size], []).dof).toBe(0);
});

test("shared variables leave both shapes free until anchored, independent of order", () => {
  const coincident: Relation = {
    id: "join",
    kind: "coincident",
    a: center("a"),
    b: center("b"),
  };
  const b = { ...other, x: 0 };
  for (const shapes of [
    [disk, b],
    [b, disk],
  ]) {
    const original = structuredClone(shapes);
    expect(sketchFreedom(shapes, [coincident, equal], [])).toEqual({
      dof: 3,
      movable: new Set(["a", "b"]),
    });
    expect(sketchFreedom(shapes, [equal, coincident, pin], []).dof).toBe(1);
    expect(sketchFreedom(shapes, [lock, coincident, equal], [])).toEqual({
      dof: 0,
      movable: new Set(),
    });
    expect(sketchFreedom(shapes, [lock, equal], [])).toEqual({
      dof: 2,
      movable: new Set(["b"]),
    });
    expect(shapes).toEqual(original);
  }
});

test("zero length dimensions give coincidence while projected zero constrains one axis", () => {
  const zero: Relation = {
    id: "z",
    kind: "distance",
    a: center("a"),
    b: center("b"),
    value: 0,
  };
  const joined = solveSketch([disk, other], [lock, zero], []);
  expect(joined[1].x).toBeCloseTo(0, 4);
  expect(sketchFreedom(joined, [lock, zero], []).dof).toBe(1);
  expect(
    sketchFreedom(joined, [lock, { ...zero, mode: "horizontal" }], []).dof,
  ).toBe(2);
  const boundary: Boundary[] = [
    {
      index: 1,
      type: "LINE",
      points: [
        [0, -5],
        [0, 5],
      ],
    },
  ];
  expect(
    sketchFreedom([disk], [{ ...zero, b: { edge: 1, type: "LINE" } }], boundary)
      .dof,
  ).toBe(2);
});

test("a closed path stays closed and built-in horizontal and vertical directions remove rotations", () => {
  const horizontal = {
    kind: "line",
    angle: 0,
    length: 8,
    constraint: "horizontal",
  } as const;
  const vertical = {
    ...horizontal,
    constraint: "vertical",
    angle: 90,
  } as const;
  const path: Entity = {
    kind: "path",
    id: "p",
    x: 0,
    y: 0,
    segments: [
      horizontal,
      vertical,
      { ...horizontal, angle: 180 },
      { ...vertical, angle: -90 },
    ],
  };
  expect(sketchFreedom([path], [], []).dof).toBe(4);
  expect(sketchFreedom([{ ...path, segments: [horizontal] }], [], []).dof).toBe(
    3,
  );
  expect(
    sketchFreedom(
      [{ ...path, segments: [{ ...horizontal, constraint: "angle" }] }],
      [],
      [],
    ).dof,
  ).toBe(4);
});

test("symmetry and centerline equations share freedom and released dimensions restore it", () => {
  const mirror: Relation = {
    id: "mirror",
    kind: "symmetric",
    a: center("a"),
    b: center("b"),
    axis: { axis: "vertical" },
  };
  const guide: Relation = {
    id: "guide",
    kind: "centerline",
    a: center("b"),
    b: { axis: "horizontal" },
  };
  const rules = [pin, mirror, equal, guide];
  expect(sketchFreedom([disk, other], rules, [], [6, 0]).dof).toBe(1);
  expect(sketchFreedom([disk, other], [...rules, size], [], [6, 0]).dof).toBe(
    0,
  );
});
