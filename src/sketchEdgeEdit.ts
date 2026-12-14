import {
  rad,
  relationRefs,
  uid,
  type Boundary,
  type CurveRef,
  type Entity,
  type PointRef,
  type Pt,
  type Relation,
  type Segment,
  type SketchGenerator,
} from "./model";
import {
  angle,
  dot2,
  length,
  minus,
  plus,
  scale,
  sketchGeometry,
} from "./sketchGeometry";
import { relationSatisfied } from "./sketchConstraints";

// Distances along a stroke are in millimeters, including on circular edges.
// Keep the tolerance consistent with the sketch solver and profile builder.
const eps = 1e-5;
const near = (p: Pt, q: Pt) =>
  Math.abs(p[0] - q[0]) <= eps && Math.abs(p[1] - q[1]) <= eps;
const cross = (a: Pt, b: Pt) => a[0] * b[1] - a[1] * b[0];
const normal = ([x, y]: Pt): Pt => [-y, x];
type Straight = { kind: "line"; direction: Pt };
type Round = {
  kind: "circle" | "arc";
  center: Pt;
  radius: number;
  start: number;
  sign: number;
};
type Stroke = CurveRef & { a: Pt; b: Pt; span: number } & (Straight | Round);

function strokes(e: Entity): Stroke[] {
  const entity = e.id;
  if (e.kind === "circle") {
    const a: Pt = [e.x + e.radius, e.y];
    return [
      {
        entity,
        curve: 0,
        kind: "circle",
        center: [e.x, e.y],
        radius: e.radius,
        a,
        b: a,
        start: 0,
        sign: 1,
        span: 2 * Math.PI * e.radius,
      },
    ];
  }
  return sketchGeometry(e).curves.flatMap<Stroke>((c, curve) => {
    if (c.kind === "ellipse") return [];
    const base = { entity, curve, a: c.a, b: c.b };
    if (c.kind === "line") {
      const v = minus(c.b, c.a),
        span = length(v);
      return span <= eps
        ? []
        : [{ ...base, kind: "line", span, direction: scale(v, 1 / span) }];
    }
    return [
      {
        ...base,
        kind: "arc",
        center: c.center,
        radius: c.radius,
        start: c.start,
        sign: Math.sign(c.sweep),
        span: c.radius * Math.abs(rad(c.sweep)),
      },
    ];
  });
}

function at(c: Stroke, s: number): Pt {
  if (c.kind === "line") return plus(c.a, scale(c.direction, s));
  const a = rad(c.start) + (c.sign * s) / c.radius;
  return plus(c.center, [c.radius * Math.cos(a), c.radius * Math.sin(a)]);
}

function onSupport(c: Stroke, p: Pt) {
  if (c.kind === "line") return dot2(minus(p, c.a), c.direction);
  const degrees =
    (((c.sign * (angle(minus(p, c.center)) - c.start)) % 360) + 360) % 360;
  return rad(degrees) * c.radius;
}

function closest(c: Stroke, p: Pt) {
  const s = onSupport(c, p);
  if (c.kind === "line") return Math.max(0, Math.min(c.span, s));
  if (s <= c.span) return s;
  return length(minus(p, c.a)) < length(minus(p, c.b)) ? 0 : c.span;
}

// The caller clips the intersections to one (Extend) or both (Trim) strokes.
function intersections(a: Stroke, b: Stroke): Pt[] {
  if (a.kind === "line" && b.kind === "line") {
    const det = cross(a.direction, b.direction);
    if (Math.abs(det) < 1e-12) return [];
    return [at(a, cross(minus(b.a, a.a), b.direction) / det)];
  }
  if (b.kind === "line") return intersections(b, a);
  let base: Pt, direction: Pt;
  if (a.kind === "line") {
    base = at(a, dot2(minus(b.center, a.a), a.direction));
    direction = a.direction;
  } else {
    const v = minus(b.center, a.center),
      d = length(v);
    if (
      d <= eps ||
      d > a.radius + b.radius + eps ||
      d < Math.abs(a.radius - b.radius) - eps
    )
      return [];
    const axis = scale(v, 1 / d);
    base = plus(
      a.center,
      scale(axis, (a.radius ** 2 - b.radius ** 2 + d * d) / (2 * d)),
    );
    direction = normal(axis);
  }
  const h = length(minus(base, b.center));
  if (h > b.radius + eps) return [];
  if (Math.abs(h - b.radius) <= eps) return [base];
  const delta = scale(direction, Math.sqrt((b.radius - h) * (b.radius + h)));
  return [plus(base, delta), minus(base, delta)];
}

type Path = Extract<Entity, { kind: "path" }>;
function section(c: Stroke, from: number, to: number, id: string): Path {
  const [x, y] = at(c, from);
  const segment: Segment =
    c.kind === "line"
      ? {
          kind: "line",
          length: to - from,
          angle: angle(c.direction),
          constraint: "angle",
        }
      : {
          kind: "arc",
          radius: c.radius,
          angle: angle(minus([x, y], c.center)),
          sweep: (c.sign * ((to - from) / c.radius) * 180) / Math.PI,
        };
  return { id, x, y, kind: "path", standalone: true, segments: [segment] };
}

type EdgeEdit = {
  target: Stroke;
  preview: Path;
  // Retained intervals may extend past either original endpoint.
  keep: [number, number][];
};
export type EdgePick = EdgeEdit | { reason: string } | null;

function extend(target: Stroke, position: number, all: Stroke[]): EdgePick {
  const start = position < target.span / 2;
  const span = target.span;
  let distance = Infinity;
  for (const other of all) {
    if (other === target) continue;
    const candidates = intersections(target, other);
    // Collinear lines and arcs on the same circle can meet at an endpoint.
    if (other.kind !== "circle") candidates.push(other.a, other.b);
    for (const p of candidates) {
      if (!near(at(other, closest(other, p)), p)) continue;
      const s = onSupport(target, p);
      if (!near(at(target, s), p)) continue;
      let gap: number;
      if (target.kind === "line") {
        gap = start ? -s : s - span;
      } else {
        // Only the missing interval of the supporting circle is reachable.
        // Following it backwards extends the start without reversing the arc.
        const turn = 2 * Math.PI * target.radius;
        if (s <= span + eps || s >= turn - eps) continue;
        gap = start ? turn - s : s - span;
      }
      if (gap > eps && gap < distance) distance = gap;
    }
  }
  if (!Number.isFinite(distance))
    return { reason: "No intersection beyond this end." };
  const from = start ? -distance : 0;
  const to = start ? span : span + distance;
  return {
    target,
    preview: section(target, start ? from : span, start ? 0 : to, "preview"),
    keep: [[from, to]],
  };
}

export function edgePicker(
  tool: "trim" | "extend",
  entities: Entity[],
  relations: Relation[],
  generators: SketchGenerator[] = [],
) {
  const all = entities.flatMap(strokes);
  const action = tool === "trim" ? "trimming" : "extending";
  const protectedIds = new Map<string, string>();
  for (const e of entities)
    if (e.projection)
      protectedIds.set(
        e.id,
        "Unlink the projected edge before " + action + " it.",
      );
  for (const g of generators)
    for (const id of g.sources)
      protectedIds.set(
        id,
        "Detach the linked geometry before " + action + " its source.",
      );
  for (const r of relations)
    if (r.kind === "fix" && "shape" in r)
      protectedIds.set(
        r.a.entity,
        "Unfix this shape before " + action + " it.",
      );

  return (point: Pt, tolerance: number): EdgePick => {
    let target: Stroke | undefined,
      position = 0,
      best = tolerance;
    for (const c of all) {
      const s = closest(c, point),
        distance = length(minus(at(c, s), point));
      if (distance < best) {
        target = c;
        position = s;
        best = distance;
      }
    }
    if (!target) return null;
    const reason = protectedIds.get(target.entity);
    if (reason) return { reason };
    if (tool === "extend") {
      const source = entities.find((e) => e.id === target.entity)!;
      if (source.kind !== "path" || source.segments.length !== 1)
        return { reason: "Choose an individual line or arc to extend." };
      return extend(target, position, all);
    }
    return trim(target, position, all);
  };
}

function trim(target: Stroke, position: number, all: Stroke[]): EdgePick {
  const cuts: number[] = [];
  for (const other of all) {
    if (other === target) continue;
    const candidates = intersections(target, other);
    // Include snapped joints, even for collinear or concentric edges.
    if (other.kind !== "circle") candidates.push(other.a, other.b);
    if (target.kind !== "circle") candidates.push(target.a, target.b);
    for (const p of candidates) {
      const s = closest(target, p);
      if (!near(at(target, s), p) || !near(at(other, closest(other, p)), p))
        continue;
      cuts.push(
        s <= eps
          ? 0
          : target.span - s <= eps
            ? target.kind === "circle"
              ? 0
              : target.span
            : s,
      );
    }
  }
  cuts.sort((a, b) => a - b);
  const stops = cuts.filter((s, i) => i === 0 || s - cuts[i - 1] > eps);
  const span = target.span;
  if (target.kind === "circle") {
    if (stops.length < 2)
      return { reason: "A circle needs two distinct intersections to trim." };
    const next = stops.findIndex((s) => s > position);
    const from = next <= 0 ? stops.at(-1)! : stops[next - 1];
    const to = next <= 0 ? stops[0] + span : stops[next];
    return {
      target,
      preview: section(target, from, to, "preview"),
      keep: [[to, from + span]],
    };
  }
  if (!stops.some((s) => s > 0 && s < span) && stops.length < 2)
    return { reason: "This edge needs an intersection to trim." };
  const from = stops.filter((s) => s <= position && s < span).at(-1) ?? 0;
  const to = stops.find((s) => s > position) ?? span;
  const keep: [number, number][] = [];
  if (from > 0) keep.push([0, from]);
  if (to < span) keep.push([to, span]);
  return { target, preview: section(target, from, to, "preview"), keep };
}

// A trimmed circle becomes an open arc. Split paths into individual strokes
// so the old implicit closing edge cannot reappear across the cut.
export function applyEdgeEdit(
  entities: Entity[],
  relations: Relation[],
  { target, keep }: EdgeEdit,
  boundary: Boundary[] = [],
  boxCenter: Pt = [0, 0],
) {
  const source = entities.find((e) => e.id === target.entity)!;
  const original = sketchGeometry(source);
  const extending = keep.some(([a, b]) => a < 0 || b > target.span);
  const parts: { path: Path; curve: number; start: boolean; end: boolean }[] =
    [];
  for (const c of strokes(source)) {
    const selected = c.curve === target.curve;
    for (const [from, to] of selected ? keep : [[0, c.span]]) {
      const path = section(c, from, to, parts.length ? uid() : source.id);
      if (source.construction) path.construction = true;
      const seg = source.kind === "path" && source.segments[c.curve];
      if (seg && seg.kind === "line" && path.segments[0].kind === "line")
        path.segments[0].constraint = seg.constraint;
      parts.push({
        path,
        curve: c.curve,
        start: from !== 0,
        end: to !== c.span || c.kind === "circle",
      });
    }
  }
  const next = entities.flatMap((e) =>
    e === source ? parts.map((p) => p.path) : [e],
  );
  const nodes = parts.flatMap(({ path, start, end }) =>
    sketchGeometry(path).handles.map((h) => ({
      ref: { entity: path.id, handle: h.id },
      point: h.point,
      moved: h.id === "node0" ? start : h.id === "node1" && end,
    })),
  );
  const rules: Relation[] = [];
  let dropped = 0;
  // Resolve references by the surviving geometry, never just by the old id.
  for (const r of relations) {
    if (!relationRefs(r).some((x) => "entity" in x && x.entity === source.id)) {
      rules.push(r);
      continue;
    }
    // Extension keeps every handle and curve id. Only release constraints
    // that would pull the extended endpoint back or move other geometry.
    if (extending) {
      if (relationSatisfied(next, r, boundary, boxCenter)) rules.push(r);
      else if (r.kind === "fix")
        throw Error("Unfix the point before moving it.");
      else dropped++;
      continue;
    }
    const edge = original.curves[target.curve];
    if (
      (r.kind === "horizontal" || r.kind === "vertical") &&
      edge.kind === "line" &&
      r.a.entity === source.id &&
      r.b.entity === source.id &&
      edge.ends.includes(r.a.handle) &&
      edge.ends.includes(r.b.handle)
    ) {
      const remains = parts.filter((p) => p.curve === target.curve);
      remains.forEach(({ path }, i) =>
        rules.push({
          ...r,
          id: i ? uid() : r.id,
          a: { entity: path.id, handle: "node0" },
          b: { entity: path.id, handle: "node1" },
        }),
      );
      if (!remains.length) dropped++;
      continue;
    }
    const copy = structuredClone(r);
    const refs = relationRefs(copy);
    let valid = true;
    for (const ref of refs) {
      if (!("entity" in ref) || ref.entity !== source.id) continue;
      if ("handle" in ref) {
        const old = original.handles.find((h) => h.id === ref.handle);
        const node = old && nodes.find((n) => near(n.point, old.point));
        if (!node) {
          valid = false;
          break;
        }
        Object.assign(ref, node.ref);
      } else if ("curve" in ref) {
        let candidates = parts.filter((p) => p.curve === ref.curve);
        // The solver allows points on the infinite line. A contact that was
        // on the finite stroke should follow the piece under that point.
        if (r.kind === "pointOnLine" && ref.curve === target.curve) {
          const owner = entities.find((e) => e.id === r.a.entity);
          const point =
            owner &&
            sketchGeometry(owner).handles.find((h) => h.id === r.a.handle)
              ?.point;
          if (point && near(at(target, closest(target, point)), point)) {
            const s = closest(target, point);
            candidates = candidates.filter(
              (_, i) => s >= keep[i][0] - eps && s <= keep[i][1] + eps,
            );
          }
        }
        // A split may leave a contact on either side of the removed span.
        if (!candidates.length) {
          valid = false;
          break;
        }
        ref.curve = 0;
        ref.entity = candidates[0].path.id;
        if (
          candidates.length > 1 &&
          !relationSatisfied(next, copy, boundary, boxCenter)
        )
          ref.entity = candidates[1].path.id;
      } else valid = false;
    }
    if (valid && relationSatisfied(next, copy, boundary, boxCenter))
      rules.push(copy);
    else if (r.kind === "fix")
      throw Error("Unfix the point before trimming it away.");
    else dropped++;
  }

  function join(a: PointRef, b: PointRef) {
    const same = (p: PointRef, q: PointRef) =>
      p.entity === q.entity && p.handle === q.handle;
    for (let i = rules.length - 1; i >= 0; i--) {
      const r = rules[i];
      if (
        r.kind === "coincident" &&
        ((same(a, r.a) && same(b, r.b)) || (same(b, r.a) && same(a, r.b)))
      )
        return;
      // The cutter was subsequently shortened to this same intersection.
      if (
        (r.kind === "pointOnLine" || r.kind === "pointOnCurve") &&
        same(b, r.a) &&
        r.b.entity === a.entity
      )
        rules.splice(i, 1);
    }
    rules.push({ id: uid(), kind: "coincident", a, b });
  }
  const ends = nodes.filter((n) => n.ref.handle.startsWith("node"));
  const cutters = entities.filter((e) => e !== source).flatMap(strokes);
  for (const [i, n] of ends.entries()) {
    const neighbor = ends.slice(0, i).find((m) => near(m.point, n.point));
    if (neighbor) join(n.ref, neighbor.ref);
    if (!n.moved) continue;
    // Prefer a shared vertex to a sliding contact on a crossing stroke.
    let contact: Stroke | undefined;
    let vertex: PointRef | undefined;
    for (const c of cutters) {
      if (!near(at(c, closest(c, n.point)), n.point)) continue;
      contact ??= c;
      if (c.kind === "circle" || (!near(n.point, c.a) && !near(n.point, c.b)))
        continue;
      const e = entities.find((e) => e.id === c.entity)!;
      const curve = sketchGeometry(e).curves[c.curve];
      if (curve.kind !== "ellipse") {
        vertex = {
          entity: c.entity,
          handle: curve.ends[near(n.point, c.a) ? 0 : 1],
        };
        break;
      }
    }
    if (vertex) join(n.ref, vertex);
    else if (contact)
      rules.push({
        id: uid(),
        kind: contact.kind === "line" ? "pointOnLine" : "pointOnCurve",
        a: n.ref,
        b: { entity: contact.entity, curve: contact.curve },
      });
  }
  return { entities: next, relations: rules, dropped };
}
