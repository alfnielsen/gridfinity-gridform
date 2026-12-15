import type { Pt, Side } from "../model";
import { Profile } from "./design";

const sides: Side[] = ["front", "right", "back", "left"];
const corners: Pt[] = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];

// Each corner has two straight tangencies and an arc center. Keeping their
// coordinates as expressions lets the outer walls and corner radii resize together.
export function rounded(
  width: number,
  depth: number,
  radius: number,
  w: string,
  h: string,
  r: string,
  center: Pt = [0, 0],
  cx = "0",
  cy = "0",
  sketch = new Profile(),
  trim?: { sides: Side[]; inset: number; expr: string; ends: number[] },
) {
  const has = (i: number) => !trim || trim.sides.includes(sides[i]);
  const points = corners.map(([i, j], index) => {
    function point(dx: boolean, dy: boolean, inset = radius, expr = r) {
      return sketch.point(
        [center[0] + i * (width / 2 - (dx ? inset : 0)), center[1] + j * (depth / 2 - (dy ? inset : 0))],
        {
          x: `(${cx}) + ${i} * ((${w})/2 - (${dx ? expr : "0"}))`,
          y: `(${cy}) + ${j} * ((${h})/2 - (${dy ? expr : "0"}))`,
        },
      );
    }
    const before = has((index + 3) % 4),
      after = has(index);
    if (!before && !after) return;
    if (trim && before !== after) {
      // A wall that stops here ends flush with the grid's tangent point.
      const horizontal = after ? i === j : i !== j;
      const end = point(horizontal, !horizontal, trim.inset, trim.expr);
      trim.ends.push(end);
      return { a: end, b: end };
    }
    const c = point(true, true),
      a = point(i !== j, i === j),
      b = point(i === j, i !== j);
    return { a, b, c };
  });
  points.forEach((corner, index) => {
    if (!corner) return;
    if (corner.c !== undefined) sketch.curve("arc", corner);
    const next = points[(index + 1) % 4];
    if (has(index) && next) sketch.curve("line", { a: corner.b, b: next.a });
  });
  return sketch;
}
