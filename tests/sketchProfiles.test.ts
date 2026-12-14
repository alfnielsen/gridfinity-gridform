import { expect, test } from "bun:test";
import {
  hasSketchProfile,
  isProfile,
  type Entity,
  type Pt,
} from "../src/model";
import { edgeLoops } from "../src/sketchProfiles";
import { arcThrough, angle, length, minus } from "../src/sketchGeometry";

function edge(id: string, a: Pt, b: Pt, through?: Pt): Entity {
  const v = minus(b, a);
  return {
    id,
    kind: "path",
    standalone: true,
    x: a[0],
    y: a[1],
    segments: [
      through
        ? arcThrough(a, through, b)!
        : {
            kind: "line",
            constraint: "angle",
            length: length(v),
            angle: angle(v),
          },
    ],
  };
}

const top = edge("top", [0, 0], [10, 0], [5, 5]);
const bottom = edge("bottom", [0, 0], [10, 0]);

test("an arc remains open until joined by a real edge", () => {
  expect(isProfile(top)).toBe(false);
  expect(hasSketchProfile({ entities: [top] })).toBe(false);
  expect(hasSketchProfile({ entities: [top, bottom] })).toBe(true);
  expect(
    hasSketchProfile({ entities: [top, { ...bottom, construction: true }] }),
  ).toBe(false);
  expect(hasSketchProfile({ entities: [top, { ...bottom, x: 0.001 }] })).toBe(
    false,
  );
  expect(
    hasSketchProfile({ entities: [top, { ...bottom, x: 8e-6, y: 8e-6 }] }),
  ).toBe(true);
  expect(
    hasSketchProfile({ entities: [bottom, { ...bottom, id: "twice" }] }),
  ).toBe(false);
  // Existing projects with an implicit chord keep their area.
  expect(isProfile({ ...top, standalone: undefined })).toBe(true);
});

test("unordered, reversed and dangling edges leave two independent closed regions", () => {
  const entities = [
    edge("branch", [10, 0], [8, 1]),
    edge("left", [20, 0], [20, 10]),
    top,
    edge("diagonal", [30, 0], [20, 10]),
    bottom,
    edge("base", [30, 0], [20, 0]),
  ];
  const original = structuredClone(entities);
  const loops = edgeLoops(entities);
  expect(loops).toHaveLength(2);
  expect(
    loops
      .flat()
      .map((e) => e.id)
      .sort(),
  ).toEqual(["base", "bottom", "diagonal", "left", "top"]);
  for (const loop of loops) {
    loop.forEach((e, i) => expect(e.a).toEqual(loop.at(i - 1)!.b));
  }
  expect(entities).toEqual(original);
});

test("mirror joins open edges only where their endpoints meet the reflection", () => {
  const entities = [
    edge("side", [2, 0], [7, 4]),
    edge("cap", [2, 8], [7, 4], [6, 7]),
  ];
  expect(edgeLoops(entities, "vertical", [0, 0])).toHaveLength(0);
  expect(edgeLoops(entities, "vertical", [2, 0])[0]).toHaveLength(4);
  expect(hasSketchProfile({ entities: [top], mirrorAxis: "horizontal" })).toBe(
    true,
  );
});

test("two long arcs and parallel lines close without extra chords", () => {
  const edges = [
    edge("upper", [-14, 4], [14, 4]),
    edge("lower", [-14, -4], [14, -4]),
    edge("left", [-14, 4], [-14, -4], [-29, 0]),
    edge("right", [14, 4], [14, -4], [29, 0]),
  ];
  expect(edgeLoops(edges.slice(0, 3))).toHaveLength(0);
  const loops = edgeLoops(edges);
  expect(loops).toHaveLength(1);
  expect(loops[0]).toHaveLength(4);
  const arcs = loops[0].filter((e) => e.kind === "arc");
  expect(arcs).toHaveLength(2);
  for (const arc of arcs) expect(arc.sweep).toBeGreaterThan(180);
});
