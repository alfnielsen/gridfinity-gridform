import {
  uid,
  isStandalone,
  type CurveRef,
  type Entity,
  type PointRef,
  type Pt,
  type Relation,
  type Segment,
} from "./model";
import {
  arcThrough,
  dot2,
  length,
  minus,
  nearestOnSegment,
  radialProjection,
  plus,
  scale,
  sketchGeometry,
} from "./sketchGeometry";
import { tangentSide } from "./sketchConstraints";

export type DrawingPick = {
  point: Pt;
  attach?: PointRef | CurveRef;
  onCurve?: "circle" | "arc";
  axis?: "horizontal" | "vertical";
  tangent?: CurveRef;
  arc?: Segment;
  close?: boolean;
};

type Path = Extract<Entity, { kind: "path" }>;
type Drawing = {
  tool: string;
  entities: Entity[];
  point: Pt;
  tolerance: number;
  start?: Pt;
  through?: Pt;
  path?: Path;
  startAttach?: DrawingPick["attach"];
};

// Limit angular snaps by both the screen distance and the length of the
// segment, so that a short diagonal isn't mistaken for a horizontal.
export function inferPick({
  tool,
  entities,
  point,
  tolerance,
  start,
  through,
  path,
  startAttach,
}: Drawing): DrawingPick {
  const plain = { point };
  if (
    tolerance <= 0 ||
    !["line", "arc", "rect", "text", "polygon", "circle"].includes(tool)
  )
    return plain;
  if (tool === "arc" && start && !through) return plain;
  if (tool === "polygon" && start) return plain;

  if (tool === "circle" && start) {
    // Only suggest a tangent close to the cursor, at a real contact
    // point on the edge. Never reach around to the far side of the circle.
    let best = tolerance,
      result: DrawingPick = plain;
    for (const e of entities) {
      sketchGeometry(e).curves.forEach((c, curve) => {
        let touch: Pt;
        if (c.kind === "line") {
          touch = nearestOnSegment(start, c.a, c.b);
          if (Math.abs(dot2(minus(touch, start), minus(c.b, c.a))) > 1e-7)
            return;
        } else if (e.kind === "circle") {
          const v = minus(start, c.center),
            distance = length(v);
          if (distance <= e.radius) return;
          touch = plus(c.center, scale(v, e.radius / distance));
        } else return;
        const error = length(minus(touch, point));
        if (error < best && length(minus(touch, start)) > 0.01) {
          best = error;
          result = { point: touch, tangent: { entity: e.id, curve } };
        }
      });
    }
    return result;
  }

  // Prefer a nearby vertex or midpoint over a sliding curve attachment.
  // Skip the path's temporary closing edge: extending it changes that edge.
  let nearest = tolerance,
    curveDistance = tolerance;
  let hit: DrawingPick | undefined, curveHit: DrawingPick | undefined;
  const consider = (pick: DrawingPick) => {
    const error = length(minus(pick.point, point));
    if (
      error >= tolerance ||
      (start && length(minus(pick.point, start)) <= 0.001)
    )
      return;
    if (pick.onCurve) {
      if (error >= curveDistance) return;
      curveDistance = error;
      curveHit = pick;
    } else if (error < nearest) {
      nearest = error;
      hit = pick;
    }
  };
  if (path && path.segments.length >= 2) {
    const origin: Pt = [path.x, path.y];
    consider({ point: origin, close: true });
  }
  for (const e of entities) {
    if (e.id === path?.id) continue;
    const g = sketchGeometry(e);
    for (const h of g.handles) {
      if (h.id.startsWith("mid")) continue;
      consider({
        point: h.point,
        attach: { entity: e.id, handle: h.id },
      });
    }
    g.curves.forEach((c, curve) => {
      if (!hit && (tool === "line" || tool === "arc") && c.kind !== "line") {
        const circle =
          c.kind === "arc"
            ? c
            : e.kind === "circle"
              ? { center: c.center, radius: e.radius, start: 0, sweep: 360 }
              : null;
        const p = circle && radialProjection(point, circle);
        if (p)
          consider({
            point: p,
            attach: { entity: e.id, curve },
            onCurve: c.kind === "arc" ? "arc" : "circle",
          });
      }
      if (c.kind === "ellipse") return;
      const mid = c.kind === "line" ? scale(plus(c.a, c.b), 0.5) : c.mid;
      consider({ point: mid, attach: { entity: e.id, curve } });
    });
  }
  if (hit) return hit;
  if (curveHit) return curveHit;
  if (!start) return plain;
  const delta = minus(point, start),
    distance = length(delta);
  const limit = Math.min(tolerance, distance * 0.055);
  // Snapping to either end of an independent edge can also start a tangent.
  const source =
    path ??
    (startAttach && "handle" in startAttach
      ? entities.find((e) => e.id === startAttach.entity && isStandalone(e))
      : undefined);
  const previous =
    source?.kind === "path"
      ? { entity: source.id, curve: source.segments.length - 1 }
      : undefined;
  const last =
    source && previous && sketchGeometry(source).curves[previous.curve];

  if (tool === "line") {
    if (last?.kind === "arc") {
      const n = scale(minus(start, last.center), 1 / last.radius);
      const error = dot2(delta, n);
      if (Math.abs(error) < limit)
        return { point: minus(point, scale(n, error)), tangent: previous };
    }
    // Rotate about the start to the nearest true circle tangent. A
    // tangency beyond the end of the new line would be invalid.
    let best = limit,
      tangent: DrawingPick | undefined;
    for (const e of entities) {
      if (e.kind !== "circle") continue;
      const v = minus([e.x, e.y], start),
        d = length(v);
      if (d < e.radius) continue;
      const along = Math.sqrt(Math.max(0, d * d - e.radius * e.radius));
      if (along > distance) continue;
      for (const sign of [-1, 1]) {
        const direction = scale(
          plus(scale(v, along), scale([-v[1], v[0]], sign * e.radius)),
          1 / (d * d),
        );
        const end = plus(start, scale(direction, distance)),
          error = length(minus(end, point));
        if (error < best) {
          best = error;
          tangent = { point: end, tangent: { entity: e.id, curve: 0 } };
        }
      }
    }
    if (tangent) return tangent;
    if (Math.abs(delta[1]) < limit)
      return { point: [point[0], start[1]], axis: "horizontal" };
    if (Math.abs(delta[0]) < limit)
      return { point: [start[0], point[1]], axis: "vertical" };
  }
  if (tool === "arc" && through && last?.kind === "line") {
    // A tangent arc's center lies on the normal through the joint and
    // on the chord bisector. Keep the end point and choose the drawn sweep.
    const d =
      !path &&
      startAttach &&
      "handle" in startAttach &&
      startAttach.handle === "node0"
        ? minus(last.a, last.b)
        : minus(last.b, last.a);
    const n = scale([-d[1], d[0]], 1 / length(d));
    const divisor = 2 * dot2(delta, n);
    if (Math.abs(divisor) < 1e-6) return plain;
    const offset = dot2(delta, delta) / divisor;
    const center = plus(start, scale(n, offset));
    const v = minus(through, center);
    if (length(v) < 1e-6 || Math.abs(length(v) - Math.abs(offset)) > limit)
      return plain;
    const mid = plus(center, scale(v, Math.abs(offset) / length(v)));
    const arc = arcThrough(start, mid, point);
    if (arc?.kind === "arc" && arc.sweep * offset > 0)
      return { point, tangent: previous, arc };
  }
  return plain;
}

export function attachment(
  pick: DrawingPick | undefined,
  a: PointRef,
): Relation[] {
  const b = pick?.attach;
  if (!b) return [];
  return [
    "curve" in b
      ? { id: uid(), kind: pick.onCurve ? "pointOnCurve" : "midpoint", a, b }
      : { id: uid(), kind: "coincident", a, b },
  ];
}

export function inferredEdge(
  pick: DrawingPick,
  e: Entity,
  entities: Entity[],
): Relation[] {
  const curve = e.kind === "path" ? e.segments.length - 1 : 0;
  if (pick.axis)
    return [
      {
        id: uid(),
        kind: pick.axis,
        a: { entity: e.id, handle: "node" + curve },
        b: { entity: e.id, handle: "node" + (curve + 1) },
      },
    ];
  if (!pick.tangent) return [];
  const a = pick.tangent,
    b = { entity: e.id, curve };
  return [
    {
      id: uid(),
      kind: "tangent",
      a,
      b,
      side: tangentSide([...entities.filter((x) => x.id !== e.id), e], a, b),
    },
  ];
}

export function inferenceLabel(pick: DrawingPick) {
  if (pick.close) return "Close path";
  if (pick.tangent) return "Tangent";
  if (pick.axis) return pick.axis === "horizontal" ? "Horizontal" : "Vertical";
  if (pick.onCurve) return "Point on " + pick.onCurve;
  if (pick.attach) return "curve" in pick.attach ? "Midpoint" : "Coincident";
  return "";
}
