import { dot, type Vec, type ModelMesh } from "./model";

export type Section = { axis: 0 | 1 | 2; position: number; reverse: boolean };
export type Probe = {
  kind: "face" | "edge";
  index: number;
  point: Vec;
  type: string;
  direction?: Vec;
  length?: number;
  radius?: number;
};
export const subtract = (a: Vec, b: Vec): Vec => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
export function probeAngle(a: Probe, b: Probe) {
  if (!a.direction || !b.direction) return;
  const cosine = Math.abs(dot(a.direction, b.direction));
  const angle = (Math.acos(Math.min(1, cosine)) * 180) / Math.PI;
  return a.kind === b.kind ? angle : 90 - angle;
}

// Intersect the actual triangles, then fill alternate spans between contours.
// Each strip has a constant edge ordering, including around internal holes.
export function sectionGeometry(mesh: ModelMesh, section: Section) {
  const { axis, position } = section,
    u = (axis + 1) % 3,
    v = (axis + 2) % 3;
  const { vertices: p, triangles: t } = mesh;
  type Segment = { x: number; y: number; end: number; slope: number };
  const segments: Segment[] = [],
    lines: number[] = [],
    fill: number[] = [];
  function point(list: number[], x: number, y: number) {
    const i = list.length;
    list[i + axis] = position;
    list[i + u] = x;
    list[i + v] = y;
  }
  for (let i = 0; i < t.length; i += 3) {
    let x = 0,
      y = 0,
      found = false;
    for (let j = 0; j < 3; j++) {
      const a = 3 * t[i + j],
        b = 3 * t[i + ((j + 1) % 3)];
      const da = p[a + axis] - position,
        db = p[b + axis] - position;
      if (da < 0 === db < 0) continue;
      const r = da / (da - db);
      const xx = p[a + u] + r * (p[b + u] - p[a + u]),
        yy = p[a + v] + r * (p[b + v] - p[a + v]);
      if (!found) {
        x = xx;
        y = yy;
        found = true;
        continue;
      }
      point(lines, x, y);
      point(lines, xx, yy);
      if (Math.abs(y - yy) > 1e-8)
        segments.push({
          x: y < yy ? x : xx,
          y: Math.min(y, yy),
          end: Math.max(y, yy),
          slope: (xx - x) / (yy - y),
        });
      break;
    }
  }
  segments.sort((a, b) => a.y - b.y);
  const levels = Array.from(
    new Set(segments.flatMap((s) => [s.y, s.end])),
  ).sort((a, b) => a - b);
  let start = 0,
    active: Segment[] = [];
  const at = (s: Segment, y: number) => s.x + s.slope * (y - s.y);
  for (let i = 1; i < levels.length; i++) {
    const lo = levels[i - 1],
      hi = levels[i],
      mid = (lo + hi) / 2;
    active = active.filter((s) => s.end > lo);
    while (start < segments.length && segments[start].y <= lo)
      active.push(segments[start++]);
    if (hi - lo < 1e-7) continue;
    active.sort((a, b) => at(a, mid) - at(b, mid));
    for (let j = 1; j < active.length; j += 2) {
      const a = active[j - 1],
        b = active[j];
      point(fill, at(a, lo), lo);
      point(fill, at(b, lo), lo);
      point(fill, at(b, hi), hi);
      point(fill, at(a, lo), lo);
      point(fill, at(b, hi), hi);
      point(fill, at(a, hi), hi);
    }
  }
  return { lines, fill };
}
