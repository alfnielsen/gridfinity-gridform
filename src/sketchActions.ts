import {
  relationRefs,
  uid,
  type Boundary,
  type Entity,
  type Pt,
  type Relation,
} from "./model";
import {
  analyzeSketch,
  ConstraintConflict,
  solveSketch,
} from "./sketchConstraints";
import { angle, minus, sketchGeometry } from "./sketchGeometry";

export function withoutShapes(
  entities: Entity[],
  relations: Relation[],
  ids: string[],
) {
  const removed = new Set(ids);
  return {
    entities: entities.filter((e) => !removed.has(e.id)),
    relations: relations.filter(
      (rule) =>
        !relationRefs(rule).some(
          (ref) => "entity" in ref && removed.has(ref.entity),
        ),
    ),
  };
}

const anchor = (e: Entity) => ({
  entity: e.id,
  handle: e.kind === "path" ? "node0" : "center",
});
const edge = (e: Entity, curve = 0) => ({ entity: e.id, curve });

export const groupLabels = {
  spaceX: "Equal spacing along X",
  spaceY: "Equal spacing along Y",
  horizontal: "Align anchors horizontally",
  vertical: "Align anchors vertically",
  coincident: "Join anchors",
  equal: "Equal size",
  concentric: "Concentric",
  parallel: "Parallel",
  perpendicular: "Perpendicular to first",
  collinear: "Collinear",
  fix: "Fix shapes",
  unfix: "Unfix shapes",
};
export type GroupAction = keyof typeof groupLabels;

export function groupActions(group: Entity[], rules: Relation[]) {
  const options: GroupAction[] = [];
  if (group.length < 2) return options;
  const fixed = new Set(
    rules.flatMap((r) =>
      r.kind === "fix" && "shape" in r ? [r.a.entity] : [],
    ),
  );
  if (group.some((e) => fixed.has(e.id))) options.push("unfix");
  for (const e of group) if (e.projection) fixed.add(e.id);
  if (group.every((e) => fixed.has(e.id))) return options;
  if (group.length >= 3) {
    if (group.some((e) => Math.abs(e.x - group[0].x) > 1e-5))
      options.push("spaceX");
    if (group.some((e) => Math.abs(e.y - group[0].y) > 1e-5))
      options.push("spaceY");
  }
  options.push("horizontal", "vertical", "coincident");
  const segments = group.map((e) =>
    e.kind === "path" && e.segments.length === 1 ? e.segments[0] : undefined,
  );
  const lines = segments.every((s) => s?.kind === "line");
  const circular = group.every(
    (e, i) => e.kind === "circle" || segments[i]?.kind === "arc",
  );
  if (
    lines ||
    circular ||
    group.every((e) => e.kind === "rect") ||
    group.every((e) => e.kind === "ellipse")
  )
    options.push("equal");
  if (
    group.every(
      (e, i) =>
        e.kind === "circle" ||
        e.kind === "ellipse" ||
        segments[i]?.kind === "arc",
    )
  )
    options.push("concentric");
  if (lines) options.push("parallel", "perpendicular", "collinear");
  options.push("fix");
  return options;
}

// Use the first pick as the common reference. Never infer a particular
// segment from a multi-segment path or silently duplicate a reverse pair.
export function groupRules(
  group: Entity[],
  rules: Relation[],
  kind: GroupAction,
) {
  if (!groupActions(group, rules).includes(kind))
    throw Error("Choose compatible shapes.");
  if (kind === "unfix")
    return rules.filter(
      (r) =>
        !(
          r.kind === "fix" &&
          "shape" in r &&
          group.some((e) => r.a.entity === e.id)
        ),
    );
  if (kind === "spaceX" || kind === "spaceY") {
    const axis = kind === "spaceX" ? "x" : "y";
    const points = [...group].sort((a, b) => a[axis] - b[axis]).map(anchor);
    const duplicate = rules.some((r) => {
      if (r.kind !== kind || r.rest.length + 1 !== points.length) return false;
      const refs = [r.a, ...r.rest];
      return [refs, [...refs].reverse()].some((order) =>
        order.every((ref, i) => ref.entity === points[i].entity),
      );
    });
    if (duplicate) return rules;
    const [a, ...rest] = points;
    return [...rules, { id: uid(), kind, a, rest } satisfies Relation];
  }
  const next = [...rules];
  if (kind === "fix") {
    for (const shape of group)
      if (
        !shape.projection &&
        !rules.some(
          (r) => r.kind === "fix" && "shape" in r && r.a.entity === shape.id,
        )
      )
        next.push({ id: uid(), kind, a: { entity: shape.id }, shape });
    return next;
  }
  const first = group[0];
  const same = (a: object, b: object) =>
    JSON.stringify(a) === JSON.stringify(b);
  function add(rule: Relation & { b: object }) {
    if (
      !next.some(
        (r) =>
          r.kind === rule.kind &&
          "b" in r &&
          ((same(r.a, rule.a) && same(r.b, rule.b)) ||
            (same(r.a, rule.b) && same(r.b, rule.a))),
      )
    )
      next.push(rule);
  }
  for (const e of group.slice(1)) {
    if (kind === "horizontal" || kind === "vertical" || kind === "coincident")
      add({ id: uid(), kind, a: anchor(first), b: anchor(e) });
    else {
      add({ id: uid(), kind, a: edge(first), b: edge(e) });
      if (kind === "equal" && first.kind === "rect")
        add({ id: uid(), kind, a: edge(first, 1), b: edge(e, 1) });
    }
  }
  return next;
}

// Measure scalar candidates at full precision. Existing equations take
// priority, followed by intrinsic sizes and angles, then box coordinates.
// Arc endpoints and midpoints cover rotations even at a semicircle.
export function missingDimensions(
  entities: Entity[],
  rules: Relation[],
  boundary: Boundary[],
  boxCenter: Pt = [0, 0],
) {
  const sizes: Relation[] = [],
    positions: Relation[] = [],
    arcPoints: Relation[] = [];
  for (const e of entities) {
    if (e.projection) continue;
    if (
      rules.some((r) => r.kind === "fix" && "shape" in r && r.a.entity === e.id)
    )
      continue;
    const { handles, curves } = sketchGeometry(e);
    const span = (a: string, b: string, value: number) =>
      sizes.push({
        id: uid(),
        kind: "distance",
        a: { entity: e.id, handle: a },
        b: { entity: e.id, handle: b },
        value,
      });
    const direction = (i: number) => {
      const c = curves[i];
      if (c.kind === "line")
        sizes.push({
          id: uid(),
          kind: "lineAngle",
          a: edge(e, i),
          value: angle(minus(c.b, c.a)),
        });
    };
    if (e.kind === "rect") {
      span("corner0", "corner1", e.width);
      span("corner1", "corner2", e.height);
    } else if (e.kind === "ellipse") {
      span("rim2", "rim0", e.width);
      span("rim3", "rim1", e.height);
    } else if (e.kind === "polygon") {
      span("center", "vertex0", e.radius);
      direction(0);
    } else if (e.kind === "text") span("center", "height", e.size);
    else if (e.kind === "circle")
      sizes.push({ id: uid(), kind: "radius", a: edge(e), value: e.radius });
    else if (e.kind === "path")
      e.segments.forEach((s, i) => {
        if (s.kind === "line") {
          span("node" + i, "node" + (i + 1), s.length);
          if (s.constraint === "angle") direction(i);
        } else
          sizes.push({
            id: uid(),
            kind: "radius",
            a: edge(e, i),
            value: s.radius,
          });
      });
    const hasArcs =
      e.kind === "path" && e.segments.some((s) => s.kind === "arc");
    for (const { id, point } of handles) {
      const main = id === anchor(e).handle;
      if (!main && !hasArcs) continue;
      const a = { entity: e.id, handle: id };
      (main ? positions : arcPoints).push(
        { id: uid(), kind: "xPosition", a, value: point[0] - boxCenter[0] },
        { id: uid(), kind: "yPosition", a, value: point[1] - boxCenter[1] },
      );
    }
  }
  const candidates = [...sizes, ...positions, ...arcPoints];
  const { redundant, dof } = analyzeSketch(
    entities,
    [...rules, ...candidates],
    boundary,
    boxCenter,
  );
  if (dof)
    throw Error("Some points still have freedom. Check for zero-length edges.");
  return candidates.filter((r) => !redundant.has(r.id));
}

function relatedIds(rule: Relation) {
  return relationRefs(rule).flatMap((ref) =>
    "entity" in ref ? [ref.entity] : [],
  );
}

// A rejected edit starts from a valid sketch. Restrict retries to its
// connected component, then discard constraints while failure persists.
// This finds one conflicting set and never changes the committed rules.
export function conflictSet(
  entities: Entity[],
  rules: Relation[],
  previous: Relation[],
  boundary: Boundary[],
  boxCenter: Pt = [0, 0],
  preferred?: string | string[],
) {
  const changed = rules.filter((r) => !previous.includes(r));
  const ids = new Set(changed.flatMap(relatedIds));
  let size;
  do {
    size = ids.size;
    for (const r of rules) {
      const refs = relatedIds(r);
      if (refs.some((id) => ids.has(id))) refs.forEach((id) => ids.add(id));
    }
  } while (size !== ids.size);
  const local = entities.filter((e) => ids.has(e.id));
  let suspects = rules.filter((r) => ids.has(r.a.entity));
  // Probe whole blocks first to avoid one large solve per unrelated
  // dimension in long chains. Split a block only if it contains a cause.
  function narrow(block: Relation[]) {
    const omit = new Set(block);
    const trial = suspects.filter((r) => !omit.has(r));
    try {
      solveSketch(local, trial, boundary, preferred, boxCenter);
    } catch (error) {
      if (error instanceof ConstraintConflict) {
        suspects = trial;
        return;
      }
    }
    if (block.length > 1) {
      const middle = Math.floor(block.length / 2);
      narrow(block.slice(0, middle));
      narrow(block.slice(middle));
    }
  }
  narrow(suspects);
  return suspects;
}
