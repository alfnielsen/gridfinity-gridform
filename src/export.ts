import type { ModelMesh, Vec } from "./model";
import { cross } from "./model";
export function binarySTL(mesh: Pick<ModelMesh, "triangles" | "vertices">) {
  const count = mesh.triangles.length / 3,
    buffer = new ArrayBuffer(84 + count * 50),
    view = new DataView(buffer);
  new Uint8Array(buffer).set(
    new TextEncoder().encode("Gridform | Gridfinity | millimetres"),
  );
  view.setUint32(80, count, true);
  for (let i = 0; i < count; i++) {
    const points = mesh.triangles
      .slice(i * 3, i * 3 + 3)
      .map((n) => mesh.vertices.slice(n * 3, n * 3 + 3) as Vec);
    const [a, b, c] = points,
      normal = cross(
        b.map((v, j) => v - a[j]) as Vec,
        c.map((v, j) => v - a[j]) as Vec,
      );
    const length = Math.hypot(...normal) || 1;
    const values = [...normal.map((v) => v / length), ...a, ...b, ...c];
    values.forEach((v, j) => view.setFloat32(84 + i * 50 + j * 4, v, true));
  }
  return buffer;
}
