import { Box3, Quaternion, Vector3 } from "three";
import { featureHighlight } from "./featureHighlight";
import {
  cross,
  isProfile,
  planeX,
  rad,
  type ModelMesh,
  type Project,
  type Pt,
  type Sketch,
} from "./model";
import { sketchGeometry } from "./sketchGeometry";

export function sketchPreviewLines(mesh: ModelMesh, sketch: Sketch) {
  if (sketch.suppressed) return null;
  const { face, entities } = mesh.resolvedSketches?.[sketch.id] ?? sketch;
  // Use the kernel's exact placement for closed profiles, including text,
  // mirrors and patterns. Open paths and guides don't contribute to that solid.
  const profile = mesh.features?.profiles[sketch.id];
  const lines = profile?.slice() ?? [];
  const included = new Set(mesh.features?.profileEdges?.[sketch.id]);
  const u = planeX(face.normal);
  const v = cross(face.normal, u);
  const world = ([x, y]: Pt) =>
    face.origin.map((o, i) => o + x * u[i] + y * v[i]);
  for (const entity of entities) {
    if (profile?.length && (isProfile(entity) || included.has(entity.id))) continue;
    for (const curve of sketchGeometry(entity).curves) {
      if (curve.kind === "line") {
        lines.push(...world(curve.a), ...world(curve.b));
        continue;
      }
      const arc = curve.kind === "arc";
      const start = arc ? curve.start : 0;
      const sweep = arc ? curve.sweep : 360;
      const rx = arc ? curve.radius : curve.rx;
      const ry = arc ? curve.radius : curve.ry;
      const count = Math.max(1, Math.ceil(Math.abs(sweep) / 4));
      const point = (angle: number) =>
        world([
          curve.center[0] + rx * Math.cos(rad(angle)),
          curve.center[1] + ry * Math.sin(rad(angle)),
        ]);
      let a = point(start);
      for (let i = 1; i <= count; i++) {
        const b = point(start + (sweep * i) / count);
        lines.push(...a, ...b);
        a = b;
      }
    }
  }
  return lines;
}

export type FeatureView = {
  id: string;
  isolated: boolean;
  region: NonNullable<ReturnType<typeof featureRegion>>;
};

// Use only the faces and profile segments that survived the current build.
// An empty or suppressed feature has nothing to frame.
export function featureRegion(doc: Project, mesh: ModelMesh, id: string) {
  if (id === "base") return null;
  const { positions, lines } = featureHighlight(doc, mesh, id);
  const bounds = new Box3();
  const vertex = new Vector3();
  for (const points of [positions, lines]) {
    for (let i = 0; i < points.length; i += 3)
      bounds.expandByPoint(vertex.fromArray(points, i));
  }
  if (bounds.isEmpty() || bounds.min.distanceToSquared(bounds.max) < 1e-8)
    return null;
  return { positions, lines, bounds };
}

// Fit in camera space so a long diagonal or a thin wall uses the available
// screen area without changing the user's orbit. Reserve room for controls.
export function featureFrame(
  region: FeatureView["region"],
  rotation: Quaternion,
) {
  const local = rotation.clone().invert();
  const box = new Box3();
  const vertex = new Vector3();
  for (const points of [region.positions, region.lines]) {
    for (let i = 0; i < points.length; i += 3) {
      box.expandByPoint(vertex.fromArray(points, i).applyQuaternion(local));
    }
  }
  const size = box.getSize(new Vector3());
  return {
    center: box.getCenter(new Vector3()).applyQuaternion(rotation),
    heightFor: (aspect: number) => Math.max(1, size.x / aspect, size.y) * 1.38,
  };
}
