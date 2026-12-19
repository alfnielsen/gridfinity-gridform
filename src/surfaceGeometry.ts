import * as T from "three";
import type { SurfaceMesh } from "./model";

export function surfaceGeometry(mesh: SurfaceMesh) {
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(mesh.vertices, 3));
  g.setAttribute("normal", new T.Float32BufferAttribute(mesh.normals, 3));
  g.setIndex(mesh.triangles);
  return g;
}
