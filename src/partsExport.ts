import { meshStock, displayMesh, placedMesh } from "./importedMesh";
import { strToU8, zipSync } from "fflate";
import { measureVolume } from "replicad";
import { buildInserts, buildModel, meshOptions, withInsert } from "./geometry";
import { binarySTL, insertOnBed } from "./export";
import type { ModelMesh, Project, Vec } from "./model";
import { allBodies } from "./modelParts";
import { evaluateTable } from "./modelParameters";

function buildParts(project: Project) {
  return allBodies(project).map(({ id, name, body }) => {
    try {
      const rows = body.parameters?.[body.mode];
      const doc = rows?.length ? evaluateTable(body, rows).doc : body;
      const stock = meshStock(doc.stock);
      return stock ? { id, name, doc, stock } : { id, name, doc, shape: buildModel(doc) };
    } catch (e) {
      throw Error(name + " · " + (e instanceof Error ? e.message : "Could not build this part."));
    }
  });
}

// Lay out one instance of each design for inspection. Keep the original origins for export.
export function partsOverview(project: Project): ModelMesh {
  const meshes = buildParts(project).map(({ id, name, doc, shape: box, stock }) => {
    if (stock) {
      const mesh = displayMesh(stock);
      const [lo, hi] = mesh.bounds;
      const size = hi.map((n, i) => n - lo[i]) as Vec;
      return { id, name, lo, size, mesh, lines: mesh.lines, volume: mesh.volume, color: stock.color };
    }
    const shape = withInsert(doc, box);
    const mesh = shape.mesh(meshOptions);
    const lo: Vec = [Infinity, Infinity, Infinity], hi: Vec = [-Infinity, -Infinity, -Infinity];
    mesh.vertices.forEach((v, i) => {
      lo[i % 3] = Math.min(lo[i % 3], v);
      hi[i % 3] = Math.max(hi[i % 3], v);
    });
    const size = hi.map((v, i) => v - lo[i]) as Vec;
    return { id, name, mesh, lo, size, lines: shape.meshEdges(meshOptions).lines, volume: measureVolume(shape), color: undefined };
  });
  const gap = 14;
  const width = meshes.reduce((w, m) => w + m.size[0] + gap, -gap);
  const depth = Math.max(...meshes.map(m => m.size[1]));
  const height = Math.max(...meshes.map(m => m.size[2]));
  const result: ModelMesh = {
    vertices: [], normals: [], triangles: [], lines: [], faceGroups: [], edgeGroups: [], edges: {}, faces: {},
    bounds: [[-width / 2, -depth / 2, 0], [width / 2, depth / 2, height]], volume: 0,
  };
  let x = -width / 2;
  result.layout = meshes.map(({ id, name, mesh, lo, size, lines, volume, color }) => {
    const start = result.triangles.length;
    const offset = result.vertices.length / 3;
    const shift = [x - lo[0], -size[1] / 2 - lo[1], -lo[2]];
    mesh.vertices.forEach((v, i) => result.vertices.push(v + shift[i % 3]));
    lines.forEach((v, i) => result.lines.push(v + shift[i % 3]));
    mesh.normals.forEach(n => result.normals.push(n));
    mesh.triangles.forEach(t => result.triangles.push(t + offset));
    result.volume += volume;
    x += size[0] + gap;
    return { id, name, size, color, start, end: result.triangles.length };
  });
  return result;
}

export function exportParts(project: Project) {
  const files: Record<string, Uint8Array> = {};
  buildParts(project).forEach(({ name, shape, doc, stock }, i) => {
    const safeName = name.replace(/[^\p{L}\p{N} _.-]/gu, "_").slice(0, 100);
    const stem = (i + 1) + "-" + safeName;
    files[stem + ".stl"] = new Uint8Array(binarySTL(stock ? placedMesh(stock) : shape.mesh(meshOptions)));
    const inserts = buildInserts(doc);
    inserts.forEach(({ shape }, index) => {
      const suffix = inserts.length === 1 ? "" : "-" + (index + 1);
      const plate = insertOnBed(shape, doc)(shape);
      files[stem + "-label" + suffix + ".stl"] = new Uint8Array(binarySTL(plate.mesh(meshOptions)));
    });
  });
  if (project.partNotes) files["Original fitting notes.txt"] = strToU8(project.partNotes);
  return zipSync(files, { level: 4 }).buffer;
}
