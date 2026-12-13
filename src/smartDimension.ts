import {
  type Boundary,
  type CurveRef,
  type Entity,
  type Pt,
  type Relation,
  type SketchTarget,
  uid,
} from "./model";
import { angleDimension, circleGap, dimensionEnds } from "./sketchConstraints";
import { length, minus, sketchGeometry } from "./sketchGeometry";

function geometry(entities: Entity[], ref: CurveRef) {
  const shape = entities.find((e) => e.id === ref.entity);
  const c = shape && sketchGeometry(shape).curves[ref.curve];
  if (!shape || !c) throw Error("Pick an existing sketch edge.");
  return { shape, c };
}

export function circularSize(entities: Entity[], ref: CurveRef) {
  const shape = entities.find((e) => e.id === ref.entity);
  if (shape?.kind === "circle") return "diameter";
  if (shape?.kind === "path" && shape.segments[ref.curve]?.kind === "arc")
    return "radius";
}

// Normalize either pick order so edits prefer to move the circle or arc.
export function circleLinePair(
  entities: Entity[],
  first: SketchTarget,
  second: SketchTarget,
) {
  const circular = (t: SketchTarget): t is CurveRef =>
    "curve" in t && !!circularSize(entities, t);
  const a = circular(first) ? first : circular(second) ? second : null;
  const b = a === first ? second : first;
  if (!a || !("edge" in b || "curve" in b)) return null;
  if ("edge" in b ? b.type !== "LINE" : geometry(entities, b).c.kind !== "line")
    return null;
  return { a, b };
}

export function smartDimension(
  entities: Entity[],
  boundary: Boundary[],
  first: SketchTarget,
  second?: SketchTarget,
  at?: Pt,
): Relation | null {
  const id = uid();
  if ("axis" in first || (second && "axis" in second)) return null;
  if (!second) {
    if (!("curve" in first)) return null;
    const { shape, c } = geometry(entities, first);
    if (c.kind === "line") return null;
    if (c.kind === "arc")
      return { id, kind: "radius", a: first, value: c.radius };
    if (shape.kind === "circle")
      return { id, kind: "diameter", a: first, value: 2 * c.rx };
    const vertical =
      at &&
      Math.abs((at[1] - c.center[1]) / c.ry) >
        Math.abs((at[0] - c.center[0]) / c.rx);
    const rim = (i: number) => ({ entity: first.entity, handle: "rim" + i });
    return {
      kind: "distance",
      id,
      a: rim(vertical ? 3 : 2),
      b: rim(vertical ? 1 : 0),
      value: 2 * (vertical ? c.ry : c.rx),
    };
  }
  const pair = circleLinePair(entities, first, second);
  if (pair)
    return {
      id,
      kind: "circleGap",
      ...circleGap(entities, boundary, pair.a, pair.b),
    };
  if ("curve" in first && "curve" in second) {
    const { c } = geometry(entities, first);
    if (c.kind !== "line") throw Error("Choose a straight edge.");
    if (first.entity === second.entity && first.curve === second.curve) {
      const [a, b] = c.ends.map((handle) => ({ entity: first.entity, handle }));
      return { id, kind: "distance", a, b, value: length(minus(c.b, c.a)) };
    }
    const angle = angleDimension(entities, first, second);
    if (Math.min(angle.value, 180 - angle.value) > 1e-5)
      return { id, kind: "angle", a: first, b: second, ...angle };
    const gap: Relation = { id, kind: "gap", a: first, b: second, value: 0 };
    gap.value = length(minus(...dimensionEnds(entities, gap, boundary)));
    return gap;
  }
  const a = "handle" in first ? first : "handle" in second ? second : null;
  if (!a) throw Error("Pair a sketch point with the selected edge.");
  const r: Relation = {
    kind: "distance",
    id,
    a,
    b: a === first ? second : first,
    value: 0,
  };
  r.value = length(minus(...dimensionEnds(entities, r, boundary)));
  return r;
}
