import { test, expect } from "bun:test";
import {
  type Entity,
  type SketchGenerator,
  type Boundary,
  type Pt,
  type Segment,
} from "../src/model";
import { expandSketch, generate, projectEdge } from "../src/sketchGenerators";
import { analyzeSketch, solveSketch } from "../src/sketchConstraints";
import { sketchGeometry } from "../src/sketchGeometry";
import { missingDimensions } from "../src/sketchActions";

const source: Entity = { kind: "circle", x: 11, y: 2, radius: 3, id: "a" };
const offset: SketchGenerator = {
  kind: "offset",
  distance: "-1",
  id: "o",
  sources: ["a"],
  guide: false,
};
const linear: SketchGenerator = {
  kind: "linear",
  count: "3",
  rows: "2",
  spacing: "pitch",
  rowSpacing: "20",
  angle: "90",
  id: "l",
  sources: ["a"],
};
const circular: SketchGenerator = {
  kind: "circular",
  count: "4",
  centerX: "0",
  centerY: "0",
  sweep: "360",
  rotate: true,
  id: "c",
  sources: ["a"],
};
const copies = (g: SketchGenerator, e: Entity = source) =>
  generate(g, [e], new Map([["pitch", 10]]), [1, 2]);
test("formula-driven grids count the original once and rotate both axes", () => {
  const group = copies(linear);
  expect(group).toHaveLength(5);
  expect(group.map((e) => [Math.round(e.x), Math.round(e.y)])).toEqual([
    [11, 12],
    [11, 22],
    [-9, 2],
    [-9, 12],
    [-9, 22],
  ]);
  expect(copies(linear, { ...source, radius: 5 })[2]).toMatchObject({
    radius: 5,
  });
  expect(new Set(group.map((e) => e.id)).size).toBe(5);
  expect(copies(linear).map((e) => e.id)).toEqual(group.map((e) => e.id));
  expect(() => copies({ ...linear, count: "3.5" })).toThrow();
  expect(() => copies({ ...linear, count: "100000" })).toThrow();
  expect(() => copies({ ...linear, spacing: "bad" })).toThrow();
});
test("circular patterns close once at 360 and include the end of partial sweeps", () => {
  expect(
    copies(circular).map((e) => [Math.round(e.x), Math.round(e.y)]),
  ).toEqual([
    [1, 12],
    [-9, 2],
    [1, -8],
  ]);
  const last = copies({ ...circular, sweep: "-90" }).at(-1)!;
  expect(last.x).toBeCloseTo(1);
  expect(last.y).toBeCloseTo(-8);
  const rect: Entity = {
    id: "a",
    kind: "rect",
    width: 6,
    height: 2,
    x: 11,
    y: 2,
  };
  const turned = copies(circular, rect)[0];
  expect(turned.kind).toBe("path");
  expect(sketchGeometry(turned).handles[0].point[0]).toBeCloseTo(2);
  expect(sketchGeometry(turned).handles[0].point[1]).toBeCloseTo(9);
  expect(copies({ ...circular, rotate: false }, rect)[0]).toMatchObject({
    kind: "rect",
    width: 6,
    height: 2,
  });
});
test("offset profiles replace the original while construction offsets retain it", () => {
  const result = expandSketch([source], [offset], new Map(), [0, 0]);
  expect(result.all[0].construction).toBeTrue();
  expect(result.all[1]).toMatchObject({ radius: 2, construction: false });
  expect(source.construction).toBeUndefined();
  expect(copies({ ...offset, guide: true })[0].construction).toBeTrue();
  expect(() => copies({ ...offset, distance: "-3" })).toThrow("collapses");
  const polygon: Entity = {
    kind: "polygon",
    angle: 30,
    sides: 6,
    radius: 8,
    id: "a",
    x: 0,
    y: 0,
  };
  expect(copies(offset, polygon)[0]).toMatchObject({
    radius: 8 - 1 / Math.cos(Math.PI / 6),
  });
});
test("offsets keep mitered straight paths and signed line and arc distances", () => {
  const segment = (angle: number): Segment => ({
    kind: "line",
    angle,
    length: 6,
    constraint: "angle",
  });
  const path: Entity = {
    id: "a",
    kind: "path",
    x: 0,
    y: 0,
    segments: [segment(0), segment(90), segment(180)],
  };
  const result = copies(offset, path)[0];
  expect(result.x).toBeCloseTo(1);
  expect(result.y).toBeCloseTo(1);
  expect(
    result.kind === "path" &&
      result.segments[0].kind === "line" &&
      result.segments[0].length,
  ).toBeCloseTo(4);
  expect(() => copies({ ...offset, distance: "-4" }, path)).toThrow(
    "collapses",
  );
  expect(copies(offset, { ...path, segments: [segment(0)] })[0].y).toBeCloseTo(
    -1,
  );
  const arc: Segment = { kind: "arc", radius: 4, angle: 0, sweep: 90 };
  const shifted = copies(offset, { ...path, segments: [arc] })[0];
  expect(shifted.x).toBeCloseTo(-1);
  expect(sketchGeometry(shifted).curves[0]).toMatchObject({
    kind: "arc",
    radius: 3,
    center: [-4, 0],
  });
});
test("face projections keep endpoints oriented and act as immutable references", () => {
  const edge: Boundary = {
    index: 1,
    type: "LINE",
    points: [
      [6, 0],
      [6, 10],
    ],
  };
  const guide = projectEdge(edge);
  const moved = projectEdge(
    {
      ...edge,
      points: [
        [15, 20],
        [15, 0],
      ],
    },
    guide,
  );
  expect(moved).toMatchObject({
    id: guide.id,
    x: 15,
    y: 0,
    construction: true,
  });
  expect(analyzeSketch([moved], [], []).dof).toBe(0);
  expect(missingDimensions([moved], [], [])).toEqual([]);
  const solved = solveSketch(
    [source, moved],
    [
      {
        kind: "midpoint",
        id: "m",
        a: { entity: "a", handle: "center" },
        b: { entity: guide.id, curve: 0 },
      },
    ],
    [],
  );
  expect(solved[0].x).toBeCloseTo(15, 4);
  expect(solved[0].y).toBeCloseTo(10, 4);
  expect(solved[1]).toEqual(moved);
  const arc = { center: [0, 0] as Pt, radius: 6, start: 0, sweep: 90 };
  expect(
    projectEdge({
      index: 2,
      type: "CIRCLE",
      arc,
      points: [
        [6, 0],
        [0, 6],
      ],
    }).kind,
  ).toBe("path");
  expect(
    projectEdge({
      index: 2,
      type: "CIRCLE",
      arc: { ...arc, sweep: -360 },
      points: [
        [6, 0],
        [6, 0],
      ],
    }).kind,
  ).toBe("circle");
});
