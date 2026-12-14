import {
  type Boundary,
  type CurveRef,
  type DistanceMode,
  type EdgeTarget,
  type Entity,
  type PointRef,
  type Pt,
  type Relation,
  rad,
  relationRefs,
  type SymmetryAxis,
} from "./model";
import {
  angle,
  dot2,
  dragHandle,
  length,
  minus,
  nearestOnBoundary,
  plus,
  scale,
  sketchGeometry,
  type Curve,
} from "./sketchGeometry";

type Geometry = ReturnType<typeof sketchGeometry>;
function geometryOf(entities: Entity[]) {
  return new Map(entities.map((e) => [e.id, sketchGeometry(e)]));
}
function getPoint(geom: Map<string, Geometry>, ref: PointRef) {
  const pt = geom.get(ref.entity)?.handles.find((h) => h.id === ref.handle);
  if (!pt)
    throw Error(
      "A constrained point no longer exists. Remove its relation first.",
    );
  return pt.point;
}
function getCurve(geom: Map<string, Geometry>, ref: CurveRef) {
  const curve = geom.get(ref.entity)?.curves[ref.curve];
  if (!curve)
    throw Error(
      "A constrained edge no longer exists. Remove its relation first.",
    );
  return curve;
}
function projectToLine(p: Pt, line: Curve) {
  if (line.kind !== "line" || length(minus(line.b, line.a)) < 1e-8)
    throw Error("Choose a straight sketch edge with nonzero length.");
  const n = normal(line);
  return minus(p, scale(n, dot2(n, minus(p, line.a))));
}
function supportingEdge(
  boundary: Boundary[],
  ref: Extract<EdgeTarget, { edge: number }>,
) {
  const edge = boundary.find(
    (e) => e.index === ref.edge && e.type === ref.type,
  );
  if (!edge)
    throw Error(
      "The dimension’s supporting edge changed. Select the edge again.",
    );
  return edge;
}
function dimensionPoints(
  geom: Map<string, Geometry>,
  r: Extract<Relation, { kind: "distance" }>,
  boundary: Boundary[],
): [Pt, Pt] {
  const a = getPoint(geom, r.a),
    b = r.b;
  if ("curve" in b) return [a, projectToLine(a, getCurve(geom, b))];
  if ("handle" in b) return [a, getPoint(geom, b)];
  return [a, nearestOnBoundary(a, supportingEdge(boundary, b))];
}
export function dimensionEnds(
  entities: Entity[],
  r: Extract<Relation, { kind: "distance" | "gap" | "circleGap" }>,
  boundary: Boundary[],
): [Pt, Pt] {
  const geom = geometryOf(entities);
  if (r.kind === "circleGap") {
    const { rim, foot } = circleLine(geom, boundary, r.a, r.b, r.side);
    return [rim, foot];
  }
  if (r.kind === "gap") {
    const a = getCurve(geom, r.a),
      b = getCurve(geom, r.b);
    if (b.kind !== "line") throw Error("Choose two straight edges.");
    const mid = scale(plus(b.a, b.b), 0.5);
    return [projectToLine(mid, a), mid];
  }
  return dimensionPoints(geom, r, boundary);
}
// Projected spans are signed so the solver can keep the points in order.
// The editor displays and stores their magnitude.
export function dimensionSpan(a: Pt, b: Pt, mode: DistanceMode = "direct") {
  if (mode === "horizontal") return b[0] - a[0];
  if (mode === "vertical") return b[1] - a[1];
  return length(minus(b, a));
}
type RoundCurve = Exclude<Curve, { kind: "line" }>;
const radii = (c: RoundCurve): Pt =>
  c.kind === "arc" ? [c.radius, c.radius] : [c.rx, c.ry];
function normal(line: { a: Pt; b: Pt }): Pt {
  const d = minus(line.b, line.a);
  return scale([-d[1], d[0]], 1 / (length(d) || 1));
}
function referenceLine(
  geom: Map<string, Geometry>,
  boundary: Boundary[],
  ref: EdgeTarget,
) {
  if ("curve" in ref) {
    const c = getCurve(geom, ref);
    if (c.kind !== "line") throw Error("Choose a straight sketch edge.");
    return c;
  }
  const edge = supportingEdge(boundary, ref);
  if (edge.type !== "LINE" || edge.points.length < 2)
    throw Error("Choose a straight face edge.");
  // A rebuilt face may enumerate the same edge in the opposite direction.
  const a = edge.points[0],
    b = edge.points.at(-1)!;
  const [dx, dy] = minus(b, a);
  const forward = Math.abs(dx) > 1e-6 * Math.abs(dy) ? dx : dy;
  return forward < 0 ? { a: b, b: a } : { a, b };
}

// Prefer an endpoint already attached to this line. When both ends are
// attached, the pick determines where the right-angle marker belongs.
export function perpendicularEndpoint(
  entities: Entity[],
  boundary: Boundary[],
  relations: Relation[],
  a: CurveRef,
  b: EdgeTarget,
  at?: Pt,
): 0 | 1 {
  const geom = geometryOf(entities);
  const arc = getCurve(geom, a);
  if (arc.kind !== "arc") throw Error("Choose a circular arc.");
  const line = referenceLine(geom, boundary, b);
  const attached = (handle: string) =>
    "curve" in b &&
    ((a.entity === b.entity && "ends" in line && line.ends.includes(handle)) ||
      relations.some(
        (r) =>
          r.kind === "pointOnLine" &&
          r.a.entity === a.entity &&
          r.a.handle === handle &&
          r.b.entity === b.entity &&
          r.b.curve === b.curve,
      ));
  const [start, end] = arc.ends.map(attached);
  if (start !== end) return start ? 0 : 1;
  const distance = (p: Pt) => Math.abs(dot2(normal(line), minus(p, line.a)));
  const delta = distance(arc.a) - distance(arc.b);
  if (Math.abs(delta) > 1e-5) return delta < 0 ? 0 : 1;
  return at && length(minus(at, arc.b)) < length(minus(at, arc.a)) ? 1 : 0;
}

function circleLine(
  geom: Map<string, Geometry>,
  boundary: Boundary[],
  a: CurveRef,
  b: EdgeTarget,
  side?: number,
) {
  const c = getCurve(geom, a);
  if (c.kind === "line")
    throw Error("Choose a circle or arc and a straight edge.");
  const line = referenceLine(geom, boundary, b);
  if (length(minus(line.b, line.a)) < 1e-8)
    throw Error("Choose a straight edge with nonzero length.");
  const n = normal(line),
    r = radius(c);
  const offset = (p: Pt) => dot2(n, minus(p, line.a));
  // The closest point on an arc can be an endpoint when the radial
  // projection lies on the missing part of the supporting circle.
  const measure = (direction: number) => {
    let rim = minus(c.center, scale(n, direction * r));
    if (c.kind === "arc" && arcContact(c, rim) > 0)
      rim = direction * (offset(c.a) - offset(c.b)) <= 0 ? c.a : c.b;
    const distance = offset(rim);
    return {
      side: direction,
      gap: direction * distance,
      rim,
      foot: minus(rim, scale(n, distance)),
    };
  };
  if (side !== undefined) return measure(side);
  const direction = offset(c.center) < 0 ? -1 : 1;
  const nearest = measure(direction);
  if (c.kind !== "arc" || nearest.gap > 0) return nearest;
  // A short arc can lie entirely across the line from its center.
  const opposite = measure(-direction);
  if (opposite.gap > 0) return opposite;
  if (Math.abs(offset(c.center)) < 1e-8 && direction * offset(c.mid) > 0)
    return opposite;
  return nearest;
}

export function circleGap(
  entities: Entity[],
  boundary: Boundary[],
  a: CurveRef,
  b: EdgeTarget,
) {
  const { side, gap } = circleLine(geometryOf(entities), boundary, a, b);
  // A crossing line has zero clearance. Constraining it brings the rim
  // to contact on the original side instead of measuring the penetration.
  return { a, b, side, value: gap > 1e-8 ? gap : 0 };
}

function beyondSegment(line: { a: Pt; b: Pt }, p: Pt) {
  const direction = minus(line.b, line.a),
    len = length(direction) || 1,
    t = dot2(minus(p, line.a), direction) / len;
  return t - Math.max(0, Math.min(len, t));
}
function arcContact(c: RoundCurve, p: Pt) {
  if (c.kind !== "arc") return 0;
  const a = angle(minus(p, c.center)),
    t = (((Math.sign(c.sweep) * (a - c.start)) % 360) + 360) % 360;
  return t <= Math.abs(c.sweep) + 1e-6
    ? 0
    : Math.min(length(minus(p, c.a)), length(minus(p, c.b)));
}
function lineAngle(geom: Map<string, Geometry>, ref: CurveRef) {
  const c = getCurve(geom, ref);
  if (c.kind !== "line" || length(minus(c.b, c.a)) < 1e-8)
    throw Error("Choose two straight edges with nonzero length.");
  return angle(minus(c.b, c.a));
}
export function tangentSide(entities: Entity[], a: CurveRef, b: CurveRef) {
  if (a.entity === b.entity && a.curve === b.curve)
    throw Error("Choose two different curves.");
  const geom = geometryOf(entities),
    c = getCurve(geom, a),
    d = getCurve(geom, b);
  if (c.kind === "line" && d.kind === "line")
    throw Error(
      "A tangent needs a curved edge. Choose a circle, ellipse or arc.",
    );
  if (c.kind === "line" && d.kind !== "line")
    return dot2(normal(c), minus(d.center, c.a)) < 0 ? -1 : 1;
  if (d.kind === "line" && c.kind !== "line")
    return dot2(normal(d), minus(c.center, d.a)) < 0 ? -1 : 1;
  if (c.kind === "line" || d.kind === "line")
    throw Error("Choose a curved edge.");
  const [r] = radii(c),
    [s] = radii(d);
  if (
    entities.some(
      (e) => (e.id === a.entity || e.id === b.entity) && e.kind === "ellipse",
    )
  )
    throw Error("For an ellipse, select a straight edge as its tangent.");
  const dist = length(minus(c.center, d.center));
  return Math.abs(dist - r - s) <= Math.abs(dist - Math.abs(r - s)) ? 1 : -1;
}
function lineTangentResidual(
  line: { a: Pt; b: Pt },
  curve: RoundCurve,
  side: number,
) {
  const n = normal(line);
  const [rx, ry] = radii(curve),
    extent = Math.hypot(n[0] * rx, n[1] * ry) || 1e-8;
  const touch = minus(
    curve.center,
    scale([rx * rx * n[0], ry * ry * n[1]], side / extent),
  );
  return [
    dot2(n, minus(curve.center, line.a)) - side * extent,
    beyondSegment(line, touch),
    arcContact(curve, touch),
  ];
}
function tangentResidual(
  c: Curve,
  d: Curve,
  side: number,
  sameEntity: boolean,
): number[] {
  if (d.kind === "line" && c.kind !== "line")
    return tangentResidual(d, c, side, sameEntity);
  if (c.kind === "line" && d.kind !== "line") {
    // At a shared path vertex use the tangent direction directly. A distance
    // equation alone has a vanishing gradient as the line approaches the arc.
    if (sameEntity && d.kind === "arc") {
      const shared = d.ends.find((id) => c.ends.includes(id));
      if (shared) {
        const p = shared === d.ends[0] ? d.a : d.b,
          radial = minus(p, d.center),
          direction = scale(
            minus(c.b, c.a),
            1 / (length(minus(c.b, c.a)) || 1),
          );
        return [dot2(direction, radial)];
      }
    }
    return lineTangentResidual(c, d, side);
  }
  if (c.kind === "line" || d.kind === "line")
    throw Error("Choose a curved edge for tangency.");
  const [r, ry] = radii(c),
    [s, sy] = radii(d);
  if (Math.abs(r - ry) > 0.00001 || Math.abs(s - sy) > 0.00001)
    throw Error("Ellipse-to-curve tangency requires a straight edge.");
  const diff = minus(d.center, c.center),
    dist = length(diff),
    t = scale(dist ? diff : [1, 0], 1 / (dist || 1));
  const touch = plus(c.center, scale(t, side === 1 || r >= s ? r : -r));
  return [
    dist - (side === 1 ? r + s : Math.abs(r - s)),
    arcContact(c, touch),
    arcContact(d, touch),
  ];
}

function wrapAngle(degrees: number) {
  // Keep the finite-difference probe on one branch at a half turn.
  return degrees - 360 * Math.round((degrees - 0.001) / 360);
}

export function measureAngle(entities: Entity[], a: CurveRef, b?: CurveRef) {
  const geom = geometryOf(entities);
  const first = lineAngle(geom, a);
  return b ? wrapAngle(lineAngle(geom, b) - first) : first;
}

// At a common vertex, dimension the interior angle between the two outgoing
// rays, regardless of which way the segments were drawn. Keep that choice
// through subsequent solves, even while a drag temporarily separates them.
export function angleDimension(entities: Entity[], a: CurveRef, b: CurveRef) {
  const geom = geometryOf(entities);
  const c = getCurve(geom, a),
    d = getCurve(geom, b);
  if (c.kind !== "line" || d.kind !== "line")
    throw Error("Choose two straight edges.");
  const same = (p: Pt, q: Pt) => length(minus(p, q)) < 1e-5;
  const reverseA = same(c.b, d.a) || same(c.b, d.b);
  const reverseB = same(d.b, c.a) || same(d.b, c.b);
  const degrees = wrapAngle(
    lineAngle(geom, b) - lineAngle(geom, a) + (reverseA === reverseB ? 0 : 180),
  );
  return {
    value: Math.abs(degrees),
    side: degrees < 0 ? -1 : 1,
    reverseA,
    reverseB,
  };
}

function radius(c: Curve) {
  if (c.kind === "arc") return c.radius;
  if (c.kind === "ellipse" && c.rx === c.ry) return c.rx;
  throw Error("Choose a circle or circular arc.");
}

function equalResidual(c: Curve, d: Curve) {
  if (c.kind === "line" && d.kind === "line")
    return [length(minus(c.a, c.b)) - length(minus(d.a, d.b))];
  if (c.kind === "ellipse" && d.kind === "ellipse")
    return [c.rx - d.rx, c.ry - d.ry];
  if (c.kind !== "line" && d.kind !== "line") return [radius(c) - radius(d)];
  throw Error("Choose two lines, two circles or arcs, or two ellipses.");
}

// An arc's supporting circle also contains the missing part of the arc.
// Outside the sweep, constrain to the nearest end instead.
function pointOnCurve(p: Pt, c: Curve) {
  if (c.kind === "line") throw Error("Choose a circle, arc or ellipse.");
  const [rx, ry] = radii(c),
    [x, y] = minus(p, c.center);
  if (c.kind === "arc" && arcContact(c, p) > 0) {
    const a = minus(p, c.a),
      b = minus(p, c.b);
    return length(a) < length(b) ? a : b;
  }
  return [(Math.hypot(x / rx, y / ry) - 1) * Math.min(rx, ry), 0];
}

function reflection(
  geom: Map<string, Geometry>,
  axis: SymmetryAxis,
  boxCenter: Pt,
) {
  let origin = boxCenter,
    n: Pt;
  if ("axis" in axis) n = axis.axis === "vertical" ? [1, 0] : [0, 1];
  else {
    const line = getCurve(geom, axis);
    if (line.kind !== "line" || length(minus(line.b, line.a)) < 1e-8)
      throw Error(
        "Choose a straight edge or module centerline as the symmetry axis.",
      );
    origin = line.a;
    n = normal(line);
  }
  return (p: Pt) => minus(p, scale(n, 2 * dot2(minus(p, origin), n)));
}

type Symmetric = Extract<Relation, { kind: "symmetric" }>;
export function symmetryReversed(
  entities: Entity[],
  r: Symmetric,
  boxCenter: Pt,
) {
  if ("handle" in r.a || "handle" in r.b) return false;
  const geom = geometryOf(entities),
    reflect = reflection(geom, r.axis, boxCenter);
  const a = getCurve(geom, r.a),
    b = getCurve(geom, r.b);
  if (a.kind === "arc" && b.kind === "arc")
    return Math.sign(a.sweep) === Math.sign(b.sweep);
  return (
    a.kind === "line" &&
    b.kind === "line" &&
    dot2(minus(reflect(a.b), reflect(a.a)), minus(b.b, b.a)) < 0
  );
}

function symmetricResidual(
  geom: Map<string, Geometry>,
  r: Symmetric,
  boxCenter: Pt,
) {
  const reflect = reflection(geom, r.axis, boxCenter);
  const match = (p: Pt, q: Pt) => minus(reflect(p), q);
  if ("handle" in r.a && "handle" in r.b)
    return match(getPoint(geom, r.a), getPoint(geom, r.b));
  if ("curve" in r.a && "curve" in r.b) {
    const a = getCurve(geom, r.a),
      b = getCurve(geom, r.b);
    if (a.kind === "line" && b.kind === "line")
      return [
        ...match(a.a, r.reverse ? b.b : b.a),
        ...match(a.b, r.reverse ? b.a : b.b),
      ];
    if (a.kind === "arc" && b.kind === "arc")
      return [
        ...match(a.center, b.center),
        a.radius - b.radius,
        wrapAngle(
          angle(minus(reflect(a.a), reflect(a.center))) -
            b.start -
            (r.reverse ? b.sweep : 0),
        ),
        a.sweep - (r.reverse ? b.sweep : -b.sweep),
      ];
    if (a.kind === "ellipse" && b.kind === "ellipse")
      return [...match(a.center, b.center), a.rx - b.rx, a.ry - b.ry];
  }
  throw Error("Choose two points or two edges of the same type.");
}

type LineRelation = Extract<
  Relation,
  { kind: "parallel" | "perpendicular" | "collinear" | "gap" }
>;
type SolverRelation =
  | Exclude<Relation, LineRelation>
  | {
      kind: "arcPerpendicular";
      id: string;
      a: CurveRef;
      b: EdgeTarget;
      endpoint: 0 | 1;
      degrees: number;
    }
  | {
      kind: "relativeAngle";
      id: string;
      a: CurveRef;
      b: CurveRef;
      degrees: number;
      offset?: number;
    };

function residuals(
  entities: Entity[],
  relations: SolverRelation[],
  boundary: Boundary[],
  closed: string[],
  boxCenter: Pt,
  rowIds?: string[],
) {
  const geom = geometryOf(entities),
    out: number[] = [];
  for (const id of closed) {
    const nodes = geom.get(id)!.handles.filter((h) => h.id.startsWith("node"));
    out.push(...minus(nodes[0].point, nodes.at(-1)!.point));
  }
  if (rowIds) while (rowIds.length < out.length) rowIds.push("");
  for (const r of relations) {
    if (r.kind === "spaceX" || r.kind === "spaceY") {
      const axis = r.kind === "spaceX" ? 0 : 1;
      const start = getPoint(geom, r.a)[axis];
      const end = getPoint(geom, r.rest.at(-1)!)[axis];
      const step = (end - start) / r.rest.length;
      for (let i = 0; i < r.rest.length - 1; i++)
        out.push(getPoint(geom, r.rest[i])[axis] - start - (i + 1) * step);
    } else if (r.kind === "xPosition" || r.kind === "yPosition") {
      const axis = r.kind === "xPosition" ? 0 : 1;
      out.push(getPoint(geom, r.a)[axis] - boxCenter[axis] - r.value);
    } else if (r.kind === "distance") {
      const [a, b] = dimensionPoints(geom, r, boundary);
      // At zero length the norm has no unique derivative. The two
      // coordinates instead express coincidence, including at a face edge.
      if (r.value === 0 && (!r.mode || r.mode === "direct"))
        out.push(...minus(a, b));
      else out.push(dimensionSpan(a, b, r.mode) - r.value);
    } else if (r.kind === "fix") {
      if ("position" in r) out.push(...minus(getPoint(geom, r.a), r.position));
    } else if (r.kind === "radius" || r.kind === "diameter") {
      out.push(
        radius(getCurve(geom, r.a)) - r.value / (r.kind === "diameter" ? 2 : 1),
      );
    } else if (r.kind === "midpoint") {
      const c = getCurve(geom, r.b);
      if (c.kind === "ellipse") throw Error("Choose a straight edge or arc.");
      const mid = c.kind === "arc" ? c.mid : scale(plus(c.a, c.b), 0.5);
      out.push(...minus(getPoint(geom, r.a), mid));
    } else if (r.kind === "pointOnCurve") {
      out.push(...pointOnCurve(getPoint(geom, r.a), getCurve(geom, r.b)));
    } else if (r.kind === "concentric") {
      const a = getCurve(geom, r.a),
        b = getCurve(geom, r.b);
      if (a.kind === "line" || b.kind === "line")
        throw Error("Choose two circles, arcs or ellipses.");
      out.push(...minus(a.center, b.center));
    } else if (r.kind === "equal") {
      out.push(...equalResidual(getCurve(geom, r.a), getCurve(geom, r.b)));
    } else if (r.kind === "symmetric") {
      out.push(...symmetricResidual(geom, r, boxCenter));
    } else if (r.kind === "pointOnLine") {
      const line = getCurve(geom, r.b);
      if (line.kind !== "line" || length(minus(line.b, line.a)) < 1e-8)
        throw Error("Choose a straight sketch edge with nonzero length.");
      out.push(dot2(normal(line), minus(getPoint(geom, r.a), line.a)));
    } else if (r.kind === "centerline") {
      const axis = r.b.axis === "horizontal" ? 1 : 0;
      out.push(getPoint(geom, r.a)[axis] - boxCenter[axis]);
    } else if (r.kind === "arcPerpendicular") {
      const arc = getCurve(geom, r.a);
      if (arc.kind !== "arc") throw Error("Choose a circular arc.");
      const line = referenceLine(geom, boundary, r.b);
      const p = r.endpoint ? arc.b : arc.a;
      // The tangent meets the line at 90° when the radius lies along it.
      // Use angles so a tangent starting position has a nonzero derivative.
      out.push(
        dot2(normal(line), minus(p, line.a)),
        wrapAngle(
          arc.start +
            r.endpoint * arc.sweep -
            angle(minus(line.b, line.a)) -
            r.degrees,
        ),
      );
    } else if (r.kind === "lineAngle") {
      out.push(wrapAngle(lineAngle(geom, r.a) - r.value));
    } else if (r.kind === "angle" || r.kind === "relativeAngle") {
      const target =
        r.kind === "angle"
          ? r.side * r.value + (!!r.reverseA === !!r.reverseB ? 0 : 180)
          : r.degrees;
      out.push(wrapAngle(lineAngle(geom, r.b) - lineAngle(geom, r.a) - target));
      if (r.kind === "relativeAngle" && r.offset !== undefined) {
        const a = getCurve(geom, r.a),
          b = getCurve(geom, r.b);
        if (a.kind === "line" && b.kind === "line")
          out.push(dot2(normal(a), minus(b.a, a.a)) - r.offset);
      }
    } else if (r.kind === "circleGap" || r.kind === "tangent") {
      if (r.kind === "circleGap" && r.value !== 0) {
        const { gap } = circleLine(geom, boundary, r.a, r.b, r.side);
        out.push(gap - r.value);
      } else if ("edge" in r.b) {
        const curve = getCurve(geom, r.a);
        if (curve.kind === "line") throw Error("Choose a circle or arc.");
        out.push(
          ...lineTangentResidual(
            referenceLine(geom, boundary, r.b),
            curve,
            r.side,
          ),
        );
      } else {
        out.push(
          ...tangentResidual(
            getCurve(geom, r.a),
            getCurve(geom, r.b),
            r.side,
            r.a.entity === r.b.entity,
          ),
        );
      }
    } else if (
      r.kind === "coincident" ||
      r.kind === "horizontal" ||
      r.kind === "vertical"
    ) {
      const [dx, dy] = minus(getPoint(geom, r.b), getPoint(geom, r.a));
      if (r.kind !== "horizontal") out.push(dx);
      if (r.kind !== "vertical") out.push(dy);
    }
    if (rowIds) while (rowIds.length < out.length) rowIds.push(r.id);
  }
  return out;
}

type Parameter = {
  object: Record<string, unknown>;
  key: string;
  weight: number;
  low: number;
  high: number;
};
function parameters(e: Entity, translateOnly: boolean) {
  const vars: Parameter[] = [];
  function add(
    obj: object,
    key: string,
    weight = 1,
    low = -Infinity,
    high = Infinity,
  ) {
    vars.push({
      object: obj as Record<string, unknown>,
      key,
      weight,
      low,
      high,
    });
  }
  add(e, "x");
  add(e, "y");
  if (translateOnly) return vars;
  for (const key of ["width", "height", "radius", "size"])
    if (key in e) add(e, key, 0.5, 0.005);
  if (e.kind === "polygon")
    add(e, "angle", 180 / (Math.PI * Math.max(1, e.radius)));
  if (e.kind === "path")
    for (const s of e.segments) {
      if (s.kind === "line") {
        add(s, "length", 0.6, 0.001);
        if (s.constraint === "angle")
          add(s, "angle", 1 / Math.max(0.02, rad(s.length)));
      } else {
        add(s, "radius", 0.6, 0.001);
        add(s, "angle", 1 / Math.max(0.02, rad(s.radius)));
        add(
          s,
          "sweep",
          1 / Math.max(0.02, rad(s.radius)),
          s.sweep < 0 ? -359.99 : 0.01,
          s.sweep < 0 ? -0.01 : 359.99,
        );
      }
    }
  return vars;
}
// Solve the small dense system in constraint space. A dimension contributes
// one row; coincident points contribute two. Damping allows redundant rows.
function linearSolve(rows: number[][], rhs: number[]) {
  const a = rows.map((row, i) => [...row, rhs[i]]),
    n = a.length;
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let j = i + 1; j < n; j++)
      if (Math.abs(a[j][i]) > Math.abs(a[pivot][i])) pivot = j;
    [a[i], a[pivot]] = [a[pivot], a[i]];
    const div = a[i][i];
    if (Math.abs(div) < 1e-15) return null;
    for (let k = i; k <= n; k++) a[i][k] /= div;
    for (let j = 0; j < n; j++)
      if (j !== i) {
        const f = a[j][i];
        for (let k = i; k <= n; k++) a[j][k] -= f * a[i][k];
      }
  }
  return a.map((row) => row[n]);
}

// A vertical segment has a stationary vertical span as its angle changes.
// Rotate axis-constrained edges before the numeric solve to preserve length
// and avoid collapsing the segment at this singular starting position.
function alignEdges(
  entities: Entity[],
  relations: Relation[],
  locked: Set<string>,
) {
  let next = entities;
  for (const r of relations) {
    if (
      (r.kind !== "horizontal" && r.kind !== "vertical") ||
      locked.has(r.a.entity) ||
      r.a.entity !== r.b.entity
    )
      continue;
    const entity = next.find((e) => e.id === r.a.entity);
    if (!entity || (entity.kind !== "path" && entity.kind !== "polygon"))
      continue;
    const curve = sketchGeometry(entity).curves.find(
      (c) =>
        c.kind === "line" &&
        c.ends.includes(r.a.handle) &&
        c.ends.includes(r.b.handle),
    );
    if (!curve || curve.kind !== "line") continue;
    const v = minus(curve.b, curve.a),
      distance = length(v);
    if (Math.abs(v[r.kind === "horizontal" ? 1 : 0]) < 1e-7) continue;
    const direction: Pt =
      r.kind === "horizontal"
        ? [v[0] < -1e-8 ? -1 : 1, 0]
        : [0, v[1] < -1e-8 ? -1 : 1];
    let updated: Entity;
    if (entity.kind === "polygon")
      updated = {
        ...entity,
        angle: entity.angle + angle(direction) - angle(v),
      };
    else {
      const explicit = entity.segments[Number(curve.ends[0].slice(4))];
      if (
        explicit?.kind === "line" &&
        explicit.constraint !== "angle" &&
        explicit.constraint !== r.kind
      )
        throw Error(
          "Change the line direction to By angle before applying this constraint.",
        );
      const endIsAnchor =
        curve.ends[1] === "node0" ||
        length(minus(curve.b, [entity.x, entity.y])) < 1e-7;
      updated = endIsAnchor
        ? dragHandle(
            entity,
            curve.ends[0],
            minus(curve.b, scale(direction, distance)),
          )
        : dragHandle(
            entity,
            curve.ends[1],
            plus(curve.a, scale(direction, distance)),
          );
    }
    next = next.map((e) => (e.id === entity.id ? updated : e));
  }
  return next;
}
export class ConstraintConflict extends Error {
  constructor() {
    super(
      "These constraints cannot be satisfied together. Change a dimension or remove a conflicting constraint.",
    );
  }
}

function sketchSystem(
  entities: Entity[],
  relations: Relation[],
  boundary: Boundary[],
  boxCenter: Pt,
) {
  // A fixed vector retains its original geometry on edits and rebuilds.
  // Exclude it from both the direction pre-pass and the numeric variables.
  const locked = new Map<string, Entity>();
  for (const e of entities) if (e.projection) locked.set(e.id, e);
  for (const r of relations) {
    if (r.kind === "fix" && "shape" in r) locked.set(r.a.entity, r.shape);
    if (
      "b" in r &&
      "curve" in r.b &&
      "curve" in r.a &&
      r.a.entity === r.b.entity &&
      r.a.curve === r.b.curve
    )
      throw Error("Choose two different straight edges or curves.");
  }
  if (locked.size) entities = entities.map((e) => locked.get(e.id) ?? e);
  const involved = new Set(
    relations.flatMap((r) =>
      relationRefs(r).flatMap((ref) => ("entity" in ref ? [ref.entity] : [])),
    ),
  );
  const closed = entities
    .filter((e) => {
      if (e.kind !== "path") return false;
      const nodes = sketchGeometry(e).handles.filter((h) =>
        h.id.startsWith("node"),
      );
      return (
        nodes.length > 2 &&
        length(minus(nodes[0].point, nodes.at(-1)!.point)) < 1e-7
      );
    })
    .map((e) => e.id);
  // Choose the side once per solve, including when a zero span is edited.
  // Keeping it fixed gives the numerical derivative a direction at zero.
  const initialGeometry = geometryOf(entities);
  const isEllipse = (id: string) =>
    entities.find((e) => e.id === id)?.kind === "ellipse";
  const equations = relations.map((r): SolverRelation => {
    if ((r.kind === "radius" || r.kind === "diameter") && isEllipse(r.a.entity))
      throw Error("Choose a circle or circular arc.");
    if (r.kind === "equal" || r.kind === "symmetric") {
      if (
        "curve" in r.a &&
        "curve" in r.b &&
        isEllipse(r.a.entity) !== isEllipse(r.b.entity)
      )
        throw Error("Choose two ellipses, or two compatible edges.");
      if (
        r.kind === "symmetric" &&
        "curve" in r.a &&
        isEllipse(r.a.entity) &&
        "curve" in r.axis
      )
        throw Error("Use a module centerline for symmetry between ellipses.");
    }
    if (
      r.kind === "parallel" ||
      r.kind === "perpendicular" ||
      r.kind === "collinear" ||
      r.kind === "gap"
    ) {
      if (r.kind === "perpendicular") {
        const reversed =
          "curve" in r.b && getCurve(initialGeometry, r.b).kind === "arc";
        const a = reversed && "curve" in r.b ? r.b : r.a;
        const b = reversed ? r.a : r.b;
        const arc = getCurve(initialGeometry, a);
        if (arc.kind === "arc") {
          const line = referenceLine(initialGeometry, boundary, b);
          if (length(minus(line.b, line.a)) < 1e-8)
            throw Error("Choose a straight edge with nonzero length.");
          const endpoint =
            r.endpoint ??
            perpendicularEndpoint(entities, boundary, relations, a, b);
          const initial =
            arc.start + endpoint * arc.sweep - angle(minus(line.b, line.a));
          return {
            kind: "arcPerpendicular",
            id: r.id,
            a,
            b,
            endpoint,
            degrees: 180 * Math.round(initial / 180),
          };
        }
      }
      if (!("curve" in r.b))
        throw Error("Choose an arc and a straight face edge.");
      const initial =
        lineAngle(initialGeometry, r.b) - lineAngle(initialGeometry, r.a);
      // Pick the nearest valid orientation once so a 90° turn has a stable derivative.
      const offset = r.kind === "perpendicular" ? 90 : 0;
      const degrees = offset + 180 * Math.round((initial - offset) / 180);
      let spacing = r.kind === "collinear" ? 0 : undefined;
      if (r.kind === "gap") {
        const a = getCurve(initialGeometry, r.a),
          b = getCurve(initialGeometry, r.b);
        if (a.kind === "line" && b.kind === "line")
          spacing = dot2(normal(a), minus(b.a, a.a)) < 0 ? -r.value : r.value;
      }
      return {
        kind: "relativeAngle",
        id: r.id,
        a: r.a,
        b: r.b,
        degrees,
        offset: spacing,
      };
    }
    if (r.kind !== "distance" || !r.mode || r.mode === "direct") return r;
    const [a, b] = dimensionPoints(initialGeometry, r, boundary);
    return dimensionSpan(a, b, r.mode) < 0 ? { ...r, value: -r.value } : r;
  });
  const evaluate = (es: Entity[], rowIds?: string[]) =>
    residuals(es, equations, boundary, closed, boxCenter, rowIds);
  // When both ends already lie on the line, try the exact semicircle
  // through them before letting the numeric solver slide either endpoint.
  function fitSemicircles() {
    let fitted = entities;
    for (const r of equations) {
      if (r.kind !== "arcPerpendicular" || locked.has(r.a.entity)) continue;
      const arc = getCurve(initialGeometry, r.a);
      if (arc.kind !== "arc") continue;
      const line = referenceLine(initialGeometry, boundary, r.b);
      const onLine = (p: Pt) =>
        Math.abs(dot2(normal(line), minus(p, line.a))) < 1e-5;
      if (!onLine(arc.a) || !onLine(arc.b)) continue;
      const chord = minus(arc.a, arc.b);
      if (length(chord) < 0.002) continue;
      if (fitted === entities) fitted = structuredClone(entities);
      const path = fitted.find((e) => e.id === r.a.entity);
      if (path?.kind === "path")
        path.segments[r.a.curve] = {
          kind: "arc",
          angle: angle(chord),
          radius: length(chord) / 2,
          sweep: 180 * Math.sign(arc.sweep),
        };
    }
    return fitted;
  }
  return {
    evaluate,
    locked,
    closed,
    involved,
    initial: entities,
    fitSemicircles,
  };
}

// A trim can remove a constraint's contact point even when both referenced
// curves survive. Check it without moving any geometry to recover the contact.
export function relationSatisfied(
  entities: Entity[], relation: Relation, boundary: Boundary[], boxCenter: Pt,
) {
  try {
    const { evaluate } = sketchSystem(entities, [relation], boundary, boxCenter);
    return evaluate(entities).every(n => Math.abs(n) < 1e-5);
  } catch {
    return false;
  }
}

// Process implicit closure first, then relations in sketch order. Each pivot
// identifies a row that removes a degree of freedom. Keep the basis reduced
// so we can also tell which pivot variables depend on free variables.
function freedom(rows: number[][], owners: string[], rowIds: string[]) {
  const tolerance = 1e-6;
  const basis = new Map<number, number[]>();
  const redundant = new Set(rowIds.filter(Boolean));
  function eliminate(row: number[], pivot: number, source: number[]) {
    const factor = row[pivot];
    if (!factor) return;
    for (let j = 0; j < row.length; j++) row[j] -= factor * source[j];
    row[pivot] = 0;
  }
  rows.forEach((row, i) => {
    const size = Math.max(0, ...row.map(Math.abs));
    if (size <= tolerance) return;
    for (let j = 0; j < row.length; j++) row[j] /= size;
    for (const [pivot, source] of basis) eliminate(row, pivot, source);
    let pivot = 0;
    for (let j = 1; j < row.length; j++)
      if (Math.abs(row[j]) > Math.abs(row[pivot])) pivot = j;
    const divisor = row[pivot];
    if (Math.abs(divisor) <= tolerance) return;
    for (let j = 0; j < row.length; j++) row[j] /= divisor;
    for (const previous of basis.values()) eliminate(previous, pivot, row);
    basis.set(pivot, row);
    redundant.delete(rowIds[i]);
  });
  const columns = owners.map((_, i) => i).filter((i) => !basis.has(i));
  const movable = new Set(columns.map((j) => owners[j]));
  for (const [pivot, row] of basis)
    if (columns.some((j) => Math.abs(row[j]) > tolerance))
      movable.add(owners[pivot]);
  return { dof: columns.length, movable, redundant };
}

// Local degrees of freedom are the nullity of the constraint Jacobian.
// Use centered differences, without the solver's damping or temporary
// drag preferences, on a private copy of the committed sketch.
export function analyzeSketch(
  entities: Entity[],
  relations: Relation[],
  boundary: Boundary[],
  boxCenter: Pt = [0, 0],
) {
  const { evaluate, locked, closed, involved } = sketchSystem(
    entities,
    relations,
    boundary,
    boxCenter,
  );
  const work = entities.map((e) => structuredClone(e));
  const owners: string[] = [];
  const variables: Parameter[] = [];
  const free = new Set<string>();
  let unconstrained = 0;
  for (const e of work) {
    if (locked.has(e.id)) continue;
    const vars = parameters(e, false);
    if (!involved.has(e.id) && !closed.includes(e.id)) {
      unconstrained += vars.length;
      free.add(e.id);
    } else {
      variables.push(...vars);
      owners.push(...vars.map(() => e.id));
    }
  }
  const rowIds: string[] = [];
  const rows = evaluate(work, rowIds).map(() => [] as number[]);
  const step = 1e-5;
  for (const v of variables) {
    const value = Number(v.object[v.key]);
    v.object[v.key] = value + step * v.weight;
    const high = evaluate(work);
    v.object[v.key] = value - step * v.weight;
    const low = evaluate(work);
    v.object[v.key] = value;
    rows.forEach((row, i) => row.push((high[i] - low[i]) / (2 * step)));
  }
  const { dof, movable, redundant } = freedom(rows, owners, rowIds);
  for (const id of free) movable.add(id);
  return { dof: dof + unconstrained, movable, redundant };
}

export function sketchFreedom(...args: Parameters<typeof analyzeSketch>) {
  const { dof, movable } = analyzeSketch(...args);
  return { dof, movable };
}

export function solveSketch(
  entities: Entity[],
  relations: Relation[],
  boundary: Boundary[],
  preferFixed?: string | string[],
  boxCenter: Pt = [0, 0],
): Entity[] {
  if (!relations.length) return entities;
  const { evaluate, locked, involved, initial, fitSemicircles } = sketchSystem(
    entities,
    relations,
    boundary,
    boxCenter,
  );
  entities = initial;
  const good = (errors: number[]) => errors.every((n) => Math.abs(n) < 0.00001);
  if (good(evaluate(entities))) return entities;
  const fitted = fitSemicircles();
  if (fitted !== entities && good(evaluate(fitted))) return fitted;
  entities = alignEdges(entities, relations, new Set(locked.keys()));
  if (good(evaluate(entities))) return entities;
  // Try rigid translations first so moving a circle beside a line preserves
  // its radius. Enable shape parameters when the relation requires resizing.
  const fixed = new Set(
    typeof preferFixed === "string" ? [preferFixed] : preferFixed,
  );
  const passes = fixed.size
    ? [
        [true, true],
        [false, true],
        [true, false],
        [false, false],
      ]
    : [
        [true, false],
        [false, false],
      ];
  for (const [translateOnly, hold] of passes) {
    const work = entities.map((e) => structuredClone(e));
    const vars = work
      .filter(
        (e) =>
          involved.has(e.id) && !locked.has(e.id) && !(hold && fixed.has(e.id)),
      )
      .flatMap((e) => parameters(e, translateOnly));
    if (!vars.length) continue;
    let r = evaluate(work);
    for (let iteration = 0; iteration < 45; iteration++) {
      const values = vars.map((v) => Number(v.object[v.key]));
      const columns = vars.map((v, j) => {
        const h = 1e-5 * v.weight;
        v.object[v.key] = values[j] + h;
        const delta = evaluate(work).map((n, i) => ((n - r[i]) / h) * v.weight);
        v.object[v.key] = values[j];
        return delta;
      });
      const gram = r.map((_, i) =>
        r.map((_, j) =>
          columns.reduce((s, c) => s + c[i] * c[j], i === j ? 1e-7 : 0),
        ),
      );
      const step = linearSolve(
        gram,
        r.map((n) => -n),
      );
      if (!step) break;
      const delta = columns.map(
        (col, j) =>
          vars[j].weight * col.reduce((s, c, i) => s + c * step[i], 0),
      );
      const norm = r.reduce((s, n) => s + n * n, 0);
      let improved = false;
      for (let factor = 1; factor >= 1 / 64; factor /= 2) {
        vars.forEach((v, j) => {
          v.object[v.key] = Math.max(
            v.low,
            Math.min(v.high, values[j] + delta[j] * factor),
          );
        });
        const next = evaluate(work);
        if (good(next)) return work;
        if (next.reduce((s, n) => s + n * n, 0) < norm - 1e-13) {
          r = next;
          improved = true;
          break;
        }
      }
      if (!improved) break;
    }
  }
  throw new ConstraintConflict();
}
