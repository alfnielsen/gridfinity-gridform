import { unpackMesh, type Triangles } from "./meshData";
import { BufferGeometry, EdgesGeometry, Float32BufferAttribute, Matrix4, Vector3 } from "three";
import type { ImportedStock, ModelMesh, PartStock, Vec } from "./model";

export function importedStock(format: ImportedStock["format"], geometryData: string): ImportedStock {
  return { kind: "imported", format, source: { geometryData }, position: [0,0,0], rotation: [0,0,0], scale: 1 };
}

export function meshStock(stock?: PartStock) {
  return stock?.kind === "imported" && stock.format !== "step" ? stock : undefined;
}

export function placedMesh(stock: ImportedStock): Triangles {
  const mesh = unpackMesh(stock.source.geometryData);
  const vertices = Array.from(mesh.vertices);
  const triangles = Array.from(mesh.triangles);
  const [x,y,z] = stock.rotation.map(a => a * Math.PI / 180);
  const matrix = new Matrix4().makeRotationZ(z)
    .multiply(new Matrix4().makeRotationY(y)).multiply(new Matrix4().makeRotationX(x))
    .scale(new Vector3().setScalar(stock.scale)).setPosition(...stock.position);
  const point = new Vector3();
  for (let i = 0; i < vertices.length; i += 3)
    point.fromArray(vertices, i).applyMatrix4(matrix).toArray(vertices, i);
  if (vertices.some(n => !Number.isFinite(Math.fround(n)))) throw Error("Invalid mesh placement.");
  return { vertices, triangles };
}

export function displayMesh(stock: ImportedStock): ModelMesh {
  const { vertices, triangles } = placedMesh(stock);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const edges = new EdgesGeometry(geometry, 25);
  const lines = Array.from(edges.getAttribute("position").array);
  const normals = Array.from(geometry.getAttribute("normal").array);
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  let volume = 0;
  for (let i = 0; i < triangles.length; i += 3) {
    a.fromArray(vertices, 3 * triangles[i]);
    b.fromArray(vertices, 3 * triangles[i+1]);
    c.fromArray(vertices, 3 * triangles[i+2]);
    volume += a.dot(b.cross(c)) / 6;
  }
  return {
    vertices, triangles, normals, lines, color: stock.color, faceGroups: [], edgeGroups: [], edges: {}, faces: {},
    bounds: [box.min.toArray() as Vec, box.max.toArray() as Vec], volume: Math.abs(volume),
  };
}
