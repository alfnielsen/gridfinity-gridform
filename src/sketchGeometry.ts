import {
  polygonPoints,
  rad,
  segmentAt,
  type Boundary,
  type CenterlineRef,
  type Entity,
  type Pt,
  type Segment,
  type Vec,
  cross,
  dot,
  planeX,
  type FaceRef,
} from "./model";

export const plus = (a: Pt, b: Pt): Pt => [a[0] + b[0], a[1] + b[1]];
export const minus = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
export const scale = (a: Pt, n: number): Pt => [a[0] * n, a[1] * n];
export const length = (a: Pt) => Math.hypot(...a);
export const dot2 = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1];
export const angle = (a: Pt) => (Math.atan2(a[1], a[0]) * 180) / Math.PI;
const polar = (r: number, a: number): Pt => [
  r * Math.cos(rad(a)),
  r * Math.sin(rad(a)),
];

export function arcThrough(start: Pt, through: Pt, end: Pt): Segment | null {
  const a = minus(through, start),
    b = minus(end, start),
    k = 2 * (a[0] * b[1] - a[1] * b[0]);
  if (Math.abs(k) < 1e-8) return null;
  const u = dot2(a, a),
    v = dot2(b, b);
  const center = plus(start, [
    (u * b[1] - v * a[1]) / k,
    (v * a[0] - u * b[0]) / k,
  ]);
  const startAngle = angle(minus(start, center)),
    delta = (p: Pt) => (angle(minus(p, center)) - startAngle + 720) % 360;
  const sweep = delta(end);
  return {
    kind: "arc",
    radius: length(minus(start, center)),
    angle: startAngle,
    sweep: delta(through) <= sweep ? sweep : sweep - 360,
  };
}

export type Handle = { id: string; point: Pt };
export type Curve =
  | { kind: "line"; a: Pt; b: Pt; ends: [string, string] }
  | { kind: "ellipse"; center: Pt; rx: number; ry: number }
  | {
      kind: "arc";
      center: Pt;
      radius: number;
      start: number;
      sweep: number;
      a: Pt;
      mid: Pt;
      b: Pt;
      ends: [string, string];
    };
export function sketchGeometry(e: Entity) {
  const center: Pt = [e.x, e.y],
    handles: Handle[] = [],
    curves: Curve[] = [];
  const point = (id: string, p: Pt) => handles.push({ id, point: p });
  const loop = (pts: Pt[], prefix: string) =>
    pts.forEach((p, i) => {
      const next = (i + 1) % pts.length,
        id = prefix + i;
      point(id, p);
      curves.push({
        kind: "line",
        a: p,
        b: pts[next],
        ends: [id, prefix + next],
      });
    });
  if (e.kind !== "path") point("center", center);
  switch (e.kind) {
    case "rect": {
      const w = e.width / 2,
        h = e.height / 2;
      loop(
        [
          [-w, -h],
          [w, -h],
          [w, h],
          [-w, h],
        ].map((v) => plus(center, v as Pt)),
        "corner",
      );
      break;
    }
    case "circle":
    case "ellipse": {
      const rx = e.kind === "circle" ? e.radius : e.width / 2,
        ry = e.kind === "circle" ? e.radius : e.height / 2;
      (
        [
          [rx, 0],
          [0, ry],
          [-rx, 0],
          [0, -ry],
        ] as Pt[]
      ).forEach((v, i) => point("rim" + i, plus(center, v)));
      curves.push({ kind: "ellipse", center, rx, ry });
      break;
    }
    case "polygon":
      loop(polygonPoints(e), "vertex");
      break;
    case "text":
      point("height", [e.x, e.y + e.size]);
      break;
    case "path": {
      let a = center;
      point("node0", a);
      e.segments.forEach((s, i) => {
        const { end: b, mid } = segmentAt(a, s);
        const ends: [string, string] = ["node" + i, "node" + (i + 1)];
        point(ends[1], b);
        if (s.kind === "line") curves.push({ kind: "line", a, b, ends });
        else {
          point("mid" + i, mid);
          curves.push({
            kind: "arc",
            a,
            b,
            mid,
            ends,
            radius: s.radius,
            start: s.angle,
            sweep: s.sweep,
            center: minus(a, polar(s.radius, s.angle)),
          });
        }
        a = b;
      });
      if (e.segments.length > 1 && length(minus(a, center)) > 0.00001)
        curves.push({
          kind: "line",
          a,
          b: center,
          ends: ["node" + e.segments.length, "node0"],
        });
      break;
    }
  }
  return { handles, curves };
}

export type OutlineEdge =
  | { kind: "line"; a: Pt; b: Pt }
  | { kind: "arc"; a: Pt; b: Pt; mid: Pt; radius: number; sweep: number };
export type MirrorOutline = { edges: OutlineEdge[]; seamEdges: Set<number> };

// Walk the outside of a half-profile and return along its reflection. The
// centerline may be the implicit closing edge or one or more drawn segments.
export function joinedMirrorOutline(
  e: Entity,
  axis: CenterlineRef["axis"],
  center: Pt,
): MirrorOutline | null {
  if (e.kind !== "path" && e.kind !== "rect" && e.kind !== "polygon")
    return null;
  const coord = axis === "vertical" ? 0 : 1;
  const origin = center[coord];
  // Match the sketch solver's positional tolerance before giving vertices to CAD.
  const tolerance = 1e-5;
  const onAxis = (p: Pt) => Math.abs(p[coord] - origin) <= tolerance;
  const seamEdges = new Set<number>();
  const curves = sketchGeometry(e).curves.filter((c) => c.kind !== "ellipse");
  let low = Infinity,
    high = -Infinity;
  function include(value: number) {
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  for (const [i, c] of curves.entries()) {
    include(c.a[coord]);
    include(c.b[coord]);
    if (c.kind === "line" && onAxis(c.a) && onAxis(c.b)) seamEdges.add(i);
    if (c.kind === "arc") {
      // Check extrema on the swept arc as well as its endpoints.
      for (const degrees of coord === 0 ? [0, 180] : [90, 270]) {
        const turn = Math.sign(c.sweep) * (degrees - c.start);
        if (((turn % 360) + 360) % 360 <= Math.abs(c.sweep))
          include(c.center[coord] + polar(c.radius, degrees)[coord]);
      }
    }
  }
  if (low < origin - tolerance && high > origin + tolerance) return null;
  // A single arc has an implicit closing chord which is absent from the editable curves.
  let start = curves.findIndex(
    (_, i) =>
      !seamEdges.has(i) &&
      seamEdges.has((i + curves.length - 1) % curves.length),
  );
  if (start < 0) {
    if (curves.length !== 1 || curves[0].kind !== "arc") return null;
    start = 0;
  }
  const rim = [...curves.slice(start), ...curves.slice(0, start)].slice(
    0,
    curves.length - seamEdges.size,
  );
  if (
    rim.slice(1).some((c) => onAxis(c.a)) ||
    !onAxis(rim[0].a) ||
    !onAxis(rim[rim.length - 1].b)
  )
    return null;

  function point(p: Pt, reflect: boolean): Pt {
    const q: Pt = [...p];
    q[coord] = onAxis(p) ? origin : reflect ? 2 * origin - p[coord] : p[coord];
    return q;
  }
  const edges: OutlineEdge[] = [];
  for (const reflect of [false, true]) {
    for (const c of reflect ? [...rim].reverse() : rim) {
      const a = point(reflect ? c.b : c.a, reflect);
      const b = point(reflect ? c.a : c.b, reflect);
      // Reflection and reversed traversal together preserve the arc's sweep.
      edges.push(
        c.kind === "arc"
          ? {
              kind: "arc",
              a,
              b,
              mid: point(c.mid, reflect),
              radius: c.radius,
              sweep: c.sweep,
            }
          : { kind: "line", a, b },
      );
    }
  }
  return { edges, seamEdges };
}

export function dragHandle(e: Entity, id: string, p: Pt): Entity {
  if (id === "center") return { ...e, x: p[0], y: p[1] };
  const delta = minus(p, [e.x, e.y]),
    i = Number(id.match(/\d+$/)?.[0] ?? 0),
    minimum = 0.05;
  switch (e.kind) {
    case "rect": {
      const sx = [-1, 1, 1, -1][i],
        sy = [-1, -1, 1, 1][i],
        opposite: Pt = [e.x - (sx * e.width) / 2, e.y - (sy * e.height) / 2];
      const width = Math.max(minimum, sx * (p[0] - opposite[0])),
        height = Math.max(minimum, sy * (p[1] - opposite[1]));
      return {
        ...e,
        width,
        height,
        x: opposite[0] + (sx * width) / 2,
        y: opposite[1] + (sy * height) / 2,
      };
    }
    case "ellipse":
      return i % 2
        ? { ...e, height: Math.max(minimum, 2 * Math.abs(delta[1])) }
        : { ...e, width: Math.max(minimum, 2 * Math.abs(delta[0])) };
    case "circle":
      return { ...e, radius: Math.max(minimum, length(delta)) };
    case "polygon":
      return {
        ...e,
        radius: Math.max(minimum, length(delta)),
        angle: angle(delta) - (360 * i) / e.sides,
      };
    case "text":
      return { ...e, size: Math.max(0.5, delta[1]) };
    case "path": {
      const { handles } = sketchGeometry(e);
      const points = handles
        .filter((h) => h.id.startsWith("node"))
        .map((h) => h.point);
      const closed = length(minus(points[0], points.at(-1)!)) < 0.00001;
      if (id.startsWith("node")) {
        points[i] = p;
        if (closed && (i === 0 || i === points.length - 1))
          points[0] = points[points.length - 1] = p;
      }
      const segments: Segment[] = [];
      for (let j = 0; j < e.segments.length; j++) {
        const s = e.segments[j],
          a = points[j],
          b = points[j + 1];
        const diff = minus(b, a);
        if (length(diff) < 0.001) return e;
        if (s.kind === "line") {
          // Preserve intrinsic axis locks, including the direction of travel.
          if (s.constraint === "horizontal") b[1] = a[1];
          if (s.constraint === "vertical") b[0] = a[0];
          const v = minus(b, a);
          if (length(v) < 0.001) return e;
          segments.push({ ...s, length: length(v), angle: angle(v) });
        } else {
          const mid =
            id === "mid" + j
              ? p
              : handles.find((h) => h.id === "mid" + j)!.point;
          const arc = arcThrough(a, mid, b);
          if (!arc) return e;
          segments.push(arc);
        }
      }
      return { ...e, x: points[0][0], y: points[0][1], segments };
    }
  }
}

export function nearestOnSegment(p: Pt, a: Pt, b: Pt): Pt {
  const v = minus(b, a),
    t = dot2(minus(p, a), v) / (dot2(v, v) || 1);
  return plus(a, scale(v, Math.max(0, Math.min(1, t))));
}
// A radial snap is valid only on the drawn part of a circular arc.
export function radialProjection(
  p: Pt, { center, radius, start, sweep }: NonNullable<Boundary["arc"]>,
): Pt | null {
  const v = minus(p, center);
  const a = length(v) ? angle(v) : start;
  const along = (((Math.sign(sweep) * (a - start)) % 360) + 360) % 360;
  return along <= Math.abs(sweep) + 1e-7 ? plus(center, polar(radius, a)) : null;
}

export function nearestOnBoundary(p: Pt, edge: Boundary) {
  if (edge.arc) {
    const projected = radialProjection(p, edge.arc);
    if (projected) return projected;
    const first = edge.points[0],
      last = edge.points.at(-1)!;
    return length(minus(p, first)) <= length(minus(p, last)) ? first : last;
  }
  let nearest = edge.points[0],
    dist = Infinity;
  for (let n = 1; n < edge.points.length; n++) {
    const q = nearestOnSegment(p, edge.points[n - 1], edge.points[n]),
      d = length(minus(p, q));
    if (d < dist) {
      dist = d;
      nearest = q;
    }
  }
  return nearest;
}
function circularBoundary(points: Pt[]): Boundary["arc"] {
  if (points.length < 4) return;
  const start = points[0],
    q = points[Math.floor(points.length / 3)],
    end = points[Math.floor((points.length * 2) / 3)];
  const arc = arcThrough(start, q, end);
  if (!arc || arc.kind !== "arc") return;
  const center = minus(start, polar(arc.radius, arc.angle));
  // A circle on an inclined face can project to an ellipse. Only use
  // radial projection when the edge remains circular in sketch coordinates.
  if (
    points.some(
      (p) => Math.abs(length(minus(p, center)) - arc.radius) > 0.00001,
    )
  )
    return;
  let sweep = 0,
    previous = arc.angle;
  for (const p of points.slice(1)) {
    const a = angle(minus(p, center));
    sweep += ((a - previous + 540) % 360) - 180;
    previous = a;
  }
  return { center, radius: arc.radius, start: arc.angle, sweep };
}
// Both the viewport pick and the modeling worker use the face's local B-rep
// edge order. An edge can have many tessellated segments but one dimension.
export function projectBoundary(
  ids: number[],
  lines: number[],
  groups: { start: number; count: number; edgeId: number }[],
  types: Record<number, string>,
  face: FaceRef,
): Boundary[] {
  const x = planeX(face.normal),
    y = cross(face.normal, x),
    lookup = new Map(groups.map((g) => [g.edgeId, g]));
  return ids.flatMap((id, index) => {
    const g = lookup.get(id);
    if (!g || g.count < 2) return [];
    const points: Pt[] = [];
    for (let i = 0; i < g.count; i++) {
      if (i > 0 && i % 2 === 0) continue;
      const base = (i + g.start) * 3,
        offset = face.origin.map((v, j) => lines[base + j] - v) as Vec;
      points.push([dot(offset, x), dot(offset, y)]);
    }
    return [
      {
        index,
        type: types[id],
        points,
        arc: types[id] === "CIRCLE" ? circularBoundary(points) : undefined,
      },
    ];
  });
}
export const outlineFromBoundary = (edges: Boundary[]) =>
  edges.flatMap((e) => e.points.slice(1).map((p, i) => [...e.points[i], ...p]));
