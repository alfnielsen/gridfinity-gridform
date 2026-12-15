import {
  basicFaceExtrusion, Blueprint, Blueprints, CompoundBlueprint, Drawing,
  drawRectangle, Plane, Vector,
  type Curve2D, type Shape3D,
} from "replicad";
import { pocketTravel, rad, type PocketSettings } from "./model";

// A curved wall can face both up and down. Split where its sketch tangent
// is parallel to the travel direction so each projected patch is single-valued.
function splitSilhouette(profile: Drawing, direction: number): Drawing {
  const x = Math.cos(rad(direction)), y = Math.sin(rad(direction));
  function split(curve: Curve2D) {
    if (curve.geomType === "LINE") return [curve];
    const side = (t: number) => {
      const [dx, dy] = curve.tangentAt(t);
      return dy * x - dx * y;
    };
    // Bracket tangent reversals, then split the original analytic curve at
    // the roots. tangentAt uses fractions but splitAt uses curve parameters.
    const roots: number[] = [];
    const intervals = 16;
    let previous = side(0);
    for (let i = 1; i <= intervals; i++) {
      let lo = (i - 1) / intervals, hi = i / intervals;
      const next = side(hi);
      if ((previous < 0) !== (next < 0)) {
        for (let j = 0; j < 40; j++) {
          const mid = (lo + hi) / 2;
          if ((side(mid) < 0) === (previous < 0)) lo = mid;
          else hi = mid;
        }
        roots.push(curve.firstParameter + hi * (curve.lastParameter - curve.firstParameter));
      }
      previous = next;
    }
    return roots.length ? curve.splitAt(roots) : [curve];
  }

  // Drawing.blueprint only handles a single contour. Keep Replicad's grouping
  // of disjoint profiles and interior wires when rebuilding the split curves.
  const contour = (bp: Blueprint) => new Blueprint(bp.curves.flatMap(split));
  const region = (bp: Blueprint | CompoundBlueprint) => bp instanceof Blueprint
    ? contour(bp) : new CompoundBlueprint(bp.blueprints.map(contour));
  const shape = profile["innerShape"];
  if (!shape) throw Error("Choose a sketch with a closed profile.");
  return new Drawing(shape instanceof Blueprints
    ? new Blueprints(shape.blueprints.map(region)) : region(shape));
}

export function angledPocketTool(
  profile: Drawing,
  plane: Plane,
  entry: number,
  depth: number,
  settings: PocketSettings,
): Shape3D {
  const { cutAngle = 90, floorAngle = 0, floorDirection = 0, clearAbove } = settings;
  const travel = new Vector(pocketTravel(plane.zDir.toTuple(), settings));
  const box = profile.boundingBox;
  const center = plane.toWorldCoords(box.center).add(travel.multiply(depth));
  const radius = Math.hypot(box.width, box.height) / 2;

  // Tilt a single cutting plane about the center of the displaced sketch.
  // Intersect each ray p + t*travel with it. Bound t for the entire profile
  // so even the deepest edge is fully swept before trimming the prism.
  const downhill = plane.rotate2DAxes(floorDirection).xDir;
  const slope = Math.tan(rad(floorAngle));
  const normal = plane.zDir.add(downhill.multiply(slope));
  const approach = -travel.dot(normal);
  if (approach <= 1e-6)
    throw Error("The cut must meet the floor. Reduce the floor angle or change its direction.");
  const extra = floorAngle ? radius * Math.abs(slope) / approach + 1 : 0;
  const reach = depth + extra + entry;
  const span = 2 * (radius + travel.Length * reach + 1);
  const slab = (base: Plane, height: number) =>
    drawRectangle(span, span).sketchOnPlane(base).extrude(height) as Shape3D;

  // Start outside a curved support without shifting the opening at t = 0.
  const start = plane.translate(travel.multiply(-entry));
  const clear = clearAbove && cutAngle !== 90;
  if (clear) profile = splitSilhouette(profile, settings.cutDirection ?? 0);
  let tool = profile.sketchOnPlane(start).extrude(reach * travel.Length, {
    extrusionDirection: travel,
  }) as Shape3D;
  if (floorAngle)
    tool = tool.intersect(slab(new Plane(center, null, normal), span)) as Shape3D;

  if (!clear) return tool;

  // Sweep every downward-facing patch up to the entry plane. Including the
  // trailing wall keeps the opening continuous even for a long, narrow cut.
  const bottom = tool.faces.filter(face => face.normalAt().dot(plane.zDir) < -1e-7);
  if (!bottom.length) throw Error("Could not locate the pocket floor for clearance.");
  const top = plane.toWorldCoords(box.center).add(plane.zDir.multiply(entry));
  const cap = slab(plane.translateTo(top), -span);
  const up = plane.zDir.multiply(reach + 1);
  const columns = bottom.map(face => basicFaceExtrusion(face, up).intersect(cap) as Shape3D);
  return columns.reduce((a, b) => a.fuse(b)).simplify();
}
