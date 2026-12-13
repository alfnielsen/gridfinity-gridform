import {
  rad,
  uid,
  type Boundary,
  type Entity,
  type Pt,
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
import { evaluateExpression } from "./sketchParameters";

export const generatorNames = {
  offset: "Offset",
  linear: "Linear pattern",
  circular: "Circular pattern",
};

export function newGenerator(
  kind: SketchGenerator["kind"],
  sources: Entity[],
): SketchGenerator {
  const base = { id: uid(), sources: sources.map((e) => e.id) };
  if (kind === "offset")
    return {
      ...base,
      kind,
      distance: "2",
      guide: sources.some(
        (e) => !!e.projection || (e.kind === "path" && e.segments.length === 1),
      ),
    };
  if (kind === "linear")
    return {
      ...base,
      kind,
      count: "3",
      spacing: "15",
      angle: "0",
      rows: "1",
      rowSpacing: "15",
    };
  return {
    ...base,
    kind,
    count: "6",
    sweep: "360",
    centerX: "0",
    centerY: "0",
    rotate: false,
  };
}

function line(a: Pt, b: Pt): Segment {
  const v = minus(b, a);
  if (length(v) < 1e-6) throw Error("The edge has no length.");
  return {
    kind: "line",
    constraint: "angle",
    length: length(v),
    angle: angle(v),
  };
}

// Rebuild a guide in the face's current coordinate system. Preserve the
// endpoint order when the kernel reverses an edge during a rebuild.
export function projectEdge(edge: Boundary, previous?: Entity): Entity {
  const base = {
    id: previous?.id ?? uid(),
    construction: true,
    projection: { edge: edge.index, type: edge.type },
  };
  let a = edge.points[0],
    b = edge.points.at(-1)!;
  const arc = edge.arc;
  if (arc && Math.abs(arc.sweep) >= 359.99999) {
    if (previous && previous.kind !== "circle")
      throw Error("The projected arc changed into a circle.");
    return {
      ...base,
      kind: "circle",
      x: arc.center[0],
      y: arc.center[1],
      radius: arc.radius,
    };
  }
  if (previous && previous.kind !== "path")
    throw Error("The projected circle is no longer closed.");
  if (!arc && edge.type !== "LINE")
    throw Error("Choose a straight edge, circular arc or circle on this face.");
  const old = previous && sketchGeometry(previous).curves[0];
  const reverse =
    old && old.kind !== "ellipse" && dot2(minus(old.b, old.a), minus(b, a)) < 0;
  if (reverse) [a, b] = [b, a];
  const segment: Segment = arc
    ? {
        kind: "arc",
        radius: arc.radius,
        angle: reverse ? arc.start + arc.sweep : arc.start,
        sweep: reverse ? -arc.sweep : arc.sweep,
      }
    : line(a, b);
  return { ...base, kind: "path", x: a[0], y: a[1], segments: [segment] };
}

function polyline(points: Pt[], id: string, construction?: boolean): Entity {
  return {
    id,
    kind: "path",
    construction,
    x: points[0][0],
    y: points[0][1],
    segments: points.slice(1).map((p, i) => line(points[i], p)),
  };
}

function offsetLoop(points: Pt[], distance: number) {
  const next = (i: number) => (i + 1) % points.length;
  const cross = (a: Pt, b: Pt) => a[0] * b[1] - a[1] * b[0];
  const area = points.reduce((s, p, i) => s + cross(p, points[next(i)]), 0);
  if (Math.abs(area) < 1e-7)
    throw Error("Choose a closed outline with nonzero area.");
  const normals = points.map((p, i) => {
    const d = minus(points[next(i)], p);
    if (length(d) < 1e-6) throw Error("Remove zero-length edges first.");
    return scale([d[1], -d[0]], Math.sign(area) / length(d));
  });
  const result = points.map((p, i) => {
    const n = normals[i],
      prev = normals[(i + points.length - 1) % points.length];
    const k = 1 + dot2(n, prev);
    if (k < 1e-8) throw Error("Cannot offset a folded edge.");
    return plus(p, scale(plus(n, prev), distance / k));
  });
  for (let i = 0; i < points.length; i++) {
    const a = result[i],
      b = result[next(i)],
      v = minus(b, a);
    if (dot2(v, minus(points[next(i)], points[i])) <= 1e-7)
      throw Error("Offset collapses an edge. Reduce the distance.");
    for (let j = i + 2; j < points.length; j++) {
      if (next(j) === i) continue;
      const c = result[j],
        d = result[next(j)],
        w = minus(d, c);
      const side = (p: Pt) => cross(v, minus(p, a)),
        other = (p: Pt) => cross(w, minus(p, c));
      if (
        side(c) * side(d) <= 0 &&
        other(a) * other(b) <= 0 &&
        [0, 1].every(
          (k) =>
            Math.max(a[k], b[k]) >= Math.min(c[k], d[k]) &&
            Math.max(c[k], d[k]) >= Math.min(a[k], b[k]),
        )
      )
        throw Error("Offset creates a crossing. Reduce the distance.");
    }
  }
  return result;
}

function offset(e: Entity, d: number, id: string, guide: boolean): Entity {
  const size = (n: number) => {
    if (n < 0.001)
      throw Error("Offset collapses the shape. Reduce the distance.");
    return n;
  };
  const base = { id, projection: undefined, construction: guide };
  if (e.kind === "circle") return { ...e, ...base, radius: size(e.radius + d) };
  if (e.kind === "rect")
    return {
      ...e,
      ...base,
      width: size(e.width + 2 * d),
      height: size(e.height + 2 * d),
    };
  if (e.kind === "polygon")
    return {
      ...e,
      ...base,
      radius: size(e.radius + d / Math.cos(Math.PI / e.sides)),
    };
  if (e.kind === "path") {
    const { curves } = sketchGeometry(e);
    const c = curves[0];
    if (curves.length === 1 && c.kind !== "ellipse") {
      if (c.kind === "line") {
        const v = minus(c.b, c.a),
          [x, y] = plus(c.a, scale([-v[1], v[0]], d / length(v)));
        return { ...e, ...base, x, y, construction: true };
      }
      const radius = size(c.radius + d);
      const [x, y] = plus(
        c.center,
        scale(minus(c.a, c.center), radius / c.radius),
      );
      return {
        ...base,
        kind: "path",
        x,
        y,
        construction: true,
        segments: [{ kind: "arc", radius, angle: c.start, sweep: c.sweep }],
      };
    }
    if (curves.every((c) => c.kind === "line"))
      return polyline(
        offsetLoop(
          curves.map((c) => c.a),
          d,
        ),
        id,
        guide,
      );
  }
  throw Error(
    "Offset supports rectangles, circles, polygons, straight outlines, single lines and circular arcs.",
  );
}

function rotateCopy(
  e: Entity,
  id: string,
  pivot: Pt,
  degrees: number,
  rotate: boolean,
): Entity {
  const a = rad(degrees),
    cos = Math.cos(a),
    sin = Math.sin(a);
  function turn(p: Pt) {
    const [x, y] = minus(p, pivot);
    return plus(pivot, [cos * x - sin * y, sin * x + cos * y]);
  }
  const [x, y] = turn([e.x, e.y]);
  const base = { ...e, id, x, y, projection: undefined };
  if (!rotate || e.kind === "circle") return base;
  if (e.kind === "polygon") return { ...e, id, x, y, angle: e.angle + degrees };
  if (e.kind === "rect")
    return polyline(
      sketchGeometry(e)
        .handles.slice(1)
        .map((h) => turn(h.point)),
      id,
      e.construction,
    );
  if (e.kind === "path") {
    const { curves } = sketchGeometry(e);
    return {
      ...e,
      id,
      x,
      y,
      projection: undefined,
      segments: e.segments.map((s, i) => {
        const c = curves[i];
        return c.kind === "line"
          ? line(turn(c.a), turn(c.b))
          : { ...s, angle: s.angle + degrees };
      }),
    };
  }
  throw Error("Keep text and ellipses upright by turning off Rotate shapes.");
}

export function generate(
  g: SketchGenerator,
  entities: Entity[],
  values: Map<string, number>,
  center: Pt,
): Entity[] {
  const seeds = g.sources.map((id) => {
    const seed = entities.find((e) => e.id === id);
    if (!seed)
      throw Error(
        "Remove the linked " +
          generatorNames[g.kind].toLowerCase() +
          " before deleting its source.",
      );
    return seed;
  });
  if (!seeds.length) throw Error("Select at least one source shape.");
  function read(text: string, label: string) {
    try {
      return evaluateExpression(text, (name) => {
        const n = values.get(name);
        if (n === undefined) throw Error("Unknown parameter “" + name + "”.");
        return n;
      });
    } catch (error) {
      throw Error(label + " — " + (error as Error).message);
    }
  }
  const numberOf = (text: string, label: string, min: number) => {
    const n = read(text, label);
    if (!Number.isInteger(n) || n < min)
      throw Error(label + " must be a whole number of at least " + min + ".");
    return n;
  };
  if (g.kind === "offset") {
    const d = read(g.distance, "Offset");
    if (Math.abs(d) < 0.001) throw Error("Enter a nonzero offset distance.");
    return seeds.map((e) =>
      offset(e, d, g.id + "-" + e.id, g.guide || !!e.projection),
    );
  }
  const count = numberOf(g.count, "Count", 2),
    rows = g.kind === "linear" ? numberOf(g.rows, "Rows", 1) : 1;
  if (count * rows * seeds.length > 500)
    throw Error("Reduce the pattern to at most 500 shapes including sources.");
  const copies: Entity[] = [];
  if (g.kind === "linear") {
    const pitch = read(g.spacing, "Spacing"),
      step = rows > 1 ? read(g.rowSpacing, "Row spacing") : 0;
    const a = rad(read(g.angle, "Direction"));
    if (Math.abs(pitch) < 0.001 || (rows > 1 && Math.abs(step) < 0.001))
      throw Error("Pattern spacing must be nonzero.");
    for (let row = 0; row < rows; row++)
      for (let i = 0; i < count; i++) {
        if (!row && !i) continue;
        for (const e of seeds)
          copies.push({
            ...e,
            id: g.id + "-" + row + "-" + i + "-" + e.id,
            projection: undefined,
            x: e.x + pitch * i * Math.cos(a) - row * step * Math.sin(a),
            y: e.y + pitch * i * Math.sin(a) + row * step * Math.cos(a),
          });
      }
  } else {
    const sweep = read(g.sweep, "Sweep");
    if (Math.abs(sweep) > 360 || Math.abs(sweep) < 0.001)
      throw Error("Use a nonzero sweep up to 360° in either direction.");
    const pivot = plus(center, [
      read(g.centerX, "Center X"),
      read(g.centerY, "Center Y"),
    ]);
    const step = sweep / (Math.abs(sweep) === 360 ? count : count - 1);
    for (let i = 1; i < count; i++)
      for (const e of seeds) {
        if (
          length(minus([e.x, e.y], pivot)) < 1e-7 &&
          (!g.rotate || e.kind === "circle")
        )
          throw Error("Move the pattern center away from the source anchor.");
        copies.push(
          rotateCopy(e, g.id + "-" + i + "-" + e.id, pivot, i * step, g.rotate),
        );
      }
  }
  return copies;
}

// Copies are regenerated after solving, so they contribute no free variables.
// A profile offset replaces its source in the solid while keeping it editable.
export function expandSketch(
  entities: Entity[],
  generators: SketchGenerator[],
  values: Map<string, number>,
  center: Pt,
) {
  const replaced = new Set<string>();
  const groups = generators.map((g) => {
    const copies = generate(g, entities, values, center);
    if (g.kind === "offset")
      copies.forEach((c, i) => {
        if (!c.construction) replaced.add(g.sources[i]);
      });
    return { generator: g, copies };
  });
  const originals = entities.map((e) =>
    replaced.has(e.id) ? { ...e, construction: true } : e,
  );
  return {
    originals,
    groups,
    all: originals.concat(groups.flatMap((g) => g.copies)),
  };
}
