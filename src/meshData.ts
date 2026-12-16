export type Triangles = { vertices: number[]; triangles: number[] };

function checkMesh({ vertices, triangles }: { vertices: number[] | Float32Array; triangles: number[] | Uint32Array }) {
  if (!vertices.length || vertices.length % 3 || !triangles.length || triangles.length % 3 ||
      vertices.some(v => !Number.isFinite(Math.fround(v))) ||
      triangles.some(i => !Number.isInteger(i) || i < 0 || i >= vertices.length / 3))
    throw Error("Invalid mesh. Check the vertices and triangle indices.");
}

// One uint32 vertex count, float32 XYZ positions, then uint32 triangle indices.
// Placement edits retain the same source object across history entries.
export function packMesh(mesh: Triangles) {
  checkMesh(mesh);
  const bytes = new Uint8Array(4 * (1 + mesh.vertices.length + mesh.triangles.length));
  new Uint32Array(bytes.buffer)[0] = mesh.vertices.length / 3;
  new Float32Array(bytes.buffer, 4).set(mesh.vertices);
  new Uint32Array(bytes.buffer, 4 + mesh.vertices.length * 4).set(mesh.triangles);
  let data = "";
  for (let i = 0; i < bytes.length; i += 32768)
    data += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(data);
}

export function unpackMesh(geometryData: string) {
  const data = atob(geometryData);
  const bytes = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) bytes[i] = data.charCodeAt(i);
  const count = new Uint32Array(bytes.buffer)[0] * 3;
  const vertices = new Float32Array(bytes.buffer, 4, count);
  const triangles = new Uint32Array(bytes.buffer, 4 + 4 * count);
  checkMesh({ vertices, triangles });
  return { vertices, triangles };
}
