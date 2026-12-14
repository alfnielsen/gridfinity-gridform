import type { Entity, Pt, Segment, Sketch } from "./gridform-model";
import type { OutlineEdge } from "./sketchGeometry";

export const rad = (n: number) => (n * Math.PI) / 180;
export function segmentAt(start: Pt, s: Segment) {
  const a = rad(s.angle);
  if (s.kind === "line") {
    const direction =
      s.constraint === "horizontal"
        ? Math.cos(a) < 0
          ? Math.PI
          : 0
        : s.constraint === "vertical"
          ? Math.sin(a) < 0
            ? -Math.PI / 2
            : Math.PI / 2
          : a;
    const end: Pt = [
      start[0] + s.length * Math.cos(direction),
      start[1] + s.length * Math.sin(direction),
    ];
    return { end, mid: start };
  }
  const point = (fraction: number): Pt => [
    start[0] + s.radius * (Math.cos(a + rad(s.sweep) * fraction) - Math.cos(a)),
    start[1] + s.radius * (Math.sin(a + rad(s.sweep) * fraction) - Math.sin(a)),
  ];
  return { end: point(1), mid: point(0.5) };
}

export const isStandalone = (
  e: Entity,
): e is Extract<Entity, { kind: "path" }> & { standalone: true } =>
  e.kind === "path" && e.standalone === true && e.segments.length === 1;
export const canFormProfile = (e: Entity) =>
  e.kind !== "path" ||
  isStandalone(e) ||
  e.segments.length > 1 ||
  e.segments[0]?.kind === "arc";
// Standalone edges contribute only through a closed loop.
export const isProfile = (e: Entity) =>
  !e.construction && !isStandalone(e) && canFormProfile(e);

type Edge = OutlineEdge & { id: string };
type Vertex = { point: Pt; outgoing: Step[] };
type Step = {
  edge: Edge;
  from: Vertex;
  to: Vertex;
  heading: number;
  reverse: Step;
};

// Twice the signed area, including the circular segment between each arc and
// its chord. This also distinguishes a two-arc lens from a doubled-back line.
function area(edges: Edge[]) {
  return edges.reduce((sum, e) => {
    const chord = e.a[0] * e.b[1] - e.a[1] * e.b[0];
    const theta = e.kind === "arc" ? rad(e.sweep) : 0;
    return (
      sum +
      chord +
      (e.kind === "arc" ? e.radius ** 2 * (theta - Math.sin(theta)) : 0)
    );
  }, 0);
}

// Derive profiles from solved endpoints without combining their editable
// entities. Each edge can be traversed in either direction, in any draw order.
export function edgeLoops(
  entities: Entity[],
  mirrorAxis?: Sketch["mirrorAxis"],
  center: Pt = [0, 0],
): Edge[][] {
  const vertices: Vertex[] = [];
  const axis = mirrorAxis === "vertical" ? 0 : 1;
  const tolerance = 1e-5;
  // Coincidence is solved independently along X and Y.
  const same = (p: Pt, q: Pt) =>
    Math.abs(p[0] - q[0]) <= tolerance && Math.abs(p[1] - q[1]) <= tolerance;
  function vertex(p: Pt): Vertex {
    let v = vertices.find(({ point }) => same(point, p));
    if (!v) {
      v = { point: p, outgoing: [] };
      vertices.push(v);
    }
    return v;
  }
  function connect(edge: Edge) {
    const from = vertex(edge.a),
      to = vertex(edge.b);
    if (
      from === to ||
      from.outgoing.some(
        ({ to: end, edge: other }) =>
          end === to &&
          (edge.kind === "line"
            ? other.kind === "line"
            : other.kind === "arc" && same(edge.mid, other.mid)),
      )
    )
      return;
    const a = from.point,
      b = to.point;
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const turn = edge.kind === "arc" ? rad(edge.sweep) / 2 : 0;
    const forward: Step = {
      edge: { ...edge, a, b },
      from,
      to,
      heading: angle - turn,
      get reverse() {
        return backward;
      },
    };
    const backward: Step = {
      edge:
        edge.kind === "arc"
          ? { ...edge, a: b, b: a, sweep: -edge.sweep }
          : { ...edge, a: b, b: a },
      from: to,
      to: from,
      heading: angle + Math.PI + turn,
      reverse: forward,
    };
    from.outgoing.push(forward);
    to.outgoing.push(backward);
  }
  for (const e of entities) {
    if (!isStandalone(e) || e.construction || e.projection) continue;
    const c = e.segments[0];
    const start: Pt = [e.x, e.y];
    const { end, mid } = segmentAt(start, c);
    for (const reflect of mirrorAxis ? [false, true] : [false]) {
      function point(p: Pt): Pt {
        if (!mirrorAxis) return p;
        const q: Pt = [...p];
        if (Math.abs(q[axis] - center[axis]) <= tolerance)
          q[axis] = center[axis];
        else if (reflect) q[axis] = 2 * center[axis] - q[axis];
        return q;
      }
      const ends = { id: e.id, a: point(start), b: point(end) };
      connect(
        c.kind === "line"
          ? { ...ends, kind: "line" }
          : {
              ...ends,
              kind: "arc",
              mid: point(mid),
              radius: c.radius,
              sweep: reflect ? -c.sweep : c.sweep,
            },
      );
    }
  }

  // At a junction take the first clockwise exit from the incoming edge's
  // reverse. This walks each bounded face counterclockwise. Split the walk
  // on revisiting a vertex so dangling branches never reach the CAD kernel.
  const heading = (s: Step) => (s.heading + 2 * Math.PI) % (2 * Math.PI);
  for (const v of vertices) v.outgoing.sort((a, b) => heading(a) - heading(b));
  const visited = new Set<Step>();
  const loops: Edge[][] = [];
  for (const v of vertices) {
    for (let step of v.outgoing) {
      const path: Step[] = [];
      while (!visited.has(step)) {
        visited.add(step);
        path.push(step);
        const start = path.findIndex((s) => s.from === step.to);
        if (start >= 0) {
          const edges = path.splice(start).map((s) => s.edge);
          if (area(edges) > 1e-8) loops.push(edges);
        }
        const exits = step.to.outgoing;
        step = exits.at(exits.indexOf(step.reverse) - 1)!;
      }
    }
  }
  return loops;
}

export function hasSketchProfile(
  s: Pick<Sketch, "entities" | "generators" | "mirrorAxis">,
  center?: Pt,
) {
  return (
    s.entities.some(isProfile) ||
    edgeLoops(s.entities, s.mirrorAxis, center).length > 0 ||
    !!s.generators?.some(
      (g) =>
        g.kind === "offset" &&
        !g.guide &&
        s.entities.some(
          (e) =>
            g.sources.includes(e.id) &&
            (e.kind !== "path" || e.segments.length > 1) &&
            !e.projection,
        ),
    )
  );
}
