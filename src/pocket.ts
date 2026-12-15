import {
  basicFaceExtrusion, drawRectangle, Plane, Vector,
  type Drawing, type Shape3D,
} from "replicad";
import { pocketTravel, rad, type PocketSettings } from "./model";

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
  let tool = profile.sketchOnPlane(start).extrude(reach * travel.Length, {
    extrusionDirection: travel,
  }) as Shape3D;
  if (floorAngle)
    tool = tool.intersect(slab(new Plane(center, null, normal), span)) as Shape3D;

  if (!clearAbove || cutAngle === 90) return tool;

  // Project the actual trimmed floor back to the entry plane. In particular,
  // a sloping floor has a different footprint from a translated sketch.
  const floors = tool.faces.filter(face =>
    face.geomType === "PLANE" &&
    Math.abs(face.center.sub(center).dot(normal)) < 1e-5 &&
    face.normalAt().dot(normal.normalized()) < -0.999999,
  );
  if (!floors.length) throw Error("Could not locate the pocket floor for clearance.");
  const cap = slab(plane.translateTo(plane.toWorldCoords(box.center).add(plane.zDir.multiply(entry))), -span);
  for (const floor of floors) {
    const clearance = basicFaceExtrusion(floor, plane.zDir.multiply(reach + 1));
    tool = tool.fuse(clearance.intersect(cap) as Shape3D);
  }
  return tool.simplify();
}
