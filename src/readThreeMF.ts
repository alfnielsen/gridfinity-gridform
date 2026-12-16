import { packMesh, type Triangles } from "./meshData";
import { unzipSync, strFromU8 } from "fflate";
import { SaxesParser } from "saxes";
import { Matrix4, Vector3 } from "three";
import { importedStock } from "./importedMesh";
import type { ImportedStock } from "./model";

type Ref = { path: string; id: string; matrix: Matrix4 };
type Object3MF = Triangles & { name?: string; components: Ref[]; pid?: string; index: number };
type Attributes = Record<string, string>;
const units = new Map(Object.entries({
  micron: .001, millimeter: 1, centimeter: 10, meter: 1000, inch: 25.4, foot: 304.8,
}));

function parse(xml: Uint8Array, visit: (tag: string, attrs: Attributes) => void) {
  const parser = new SaxesParser();
  parser.on("doctype", () => { throw Error("Unexpected document type in 3MF."); });
  parser.on("opentag", ({ name, attributes }) => visit(name.split(":").pop()!, attributes));
  parser.write(strFromU8(xml)).close();
}

// Package paths are resolved only inside the archive, including production
// extension components in separate /3D/Objects/*.model files.
function resolve(path: string, target: string) {
  const parts = target.startsWith("/") ? [] : path.split("/").slice(0, -1);
  for (const part of target.split("/")) {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  return parts.join("/").toLowerCase();
}

function readModel(path: string, xml: Uint8Array) {
  const objects = new Map<string, Object3MF>();
  const build: Ref[] = [];
  const colors = new Map<string, string[]>();
  let unit = 1, current: Object3MF | undefined, palette: string[] = [];
  function reference(attrs: Attributes): Ref {
    const matrix = new Matrix4();
    if (attrs.transform) {
      const t = attrs.transform.trim().split(/\s+/).map(Number);
      if (t.length !== 12 || !t.every(Number.isFinite)) throw Error("Invalid 3MF placement.");
      matrix.fromArray([t[0],t[1],t[2],0, t[3],t[4],t[5],0, t[6],t[7],t[8],0,
        t[9]*unit,t[10]*unit,t[11]*unit,1]);
      if (!matrix.determinant()) throw Error("Invalid 3MF scale.");
    }
    const target = Object.entries(attrs).find(([key]) => key.endsWith(":path"))?.[1];
    return { path: target ? resolve(path, target) : path, id: attrs.objectid, matrix };
  }
  parse(xml, (tag, a) => {
    switch (tag) {
      case "model":
        unit = units.get(a.unit ?? "millimeter") ?? 0;
        if (!unit) throw Error("Unknown 3MF length unit.");
        break;
      case "object":
        current = { name: a.name, components: [], vertices: [], triangles: [], pid: a.pid, index: Number(a.pindex ?? 0) };
        if (!a.id || objects.has(a.id)) throw Error("Invalid 3MF object ID.");
        objects.set(a.id, current);
        break;
      case "vertex": current?.vertices.push(Number(a.x)*unit, Number(a.y)*unit, Number(a.z)*unit); break;
      case "triangle": current?.triangles.push(Number(a.v1), Number(a.v2), Number(a.v3)); break;
      case "component": current?.components.push(reference(a)); break;
      case "item": build.push(reference(a)); break;
      case "basematerials": case "colorgroup": colors.set(a.id, palette = []); break;
      case "base": case "color": palette.push(a.displaycolor ?? a.color); break;
    }
  });
  return { objects, build, colors };
}

export function readThreeMF(buffer: ArrayBuffer) {
  let total = 0;
  const files = unzipSync(new Uint8Array(buffer), { filter: file => {
    if (!/\.model$|^_rels\/\.rels$/i.test(file.name)) return false;
    total += file.originalSize;
    if (total > 256 * 1024 * 1024) throw Error("3MF model data exceeds 256 MB.");
    return true;
  }});
  const archive = new Map(Object.entries(files).map(([name, data]) => [resolve("", name), data]));
  let root = "3d/3dmodel.model";
  const rels = archive.get("_rels/.rels");
  if (rels) parse(rels, (tag, a) => {
    if (tag === "Relationship" && a.Type?.endsWith("/3dmodel")) root = resolve("", a.Target);
  });
  const models = new Map<string, ReturnType<typeof readModel>>();
  function model(path: string) {
    const xml = archive.get(path);
    if (!xml) throw Error("Missing 3MF model " + path + ".");
    if (!models.has(path)) models.set(path, readModel(path, xml));
    return models.get(path)!;
  }
  const results: { name?: string; stock: ImportedStock }[] = [];
  let triangles = 0, verticesRead = 0, visits = 0;
  function expand(ref: Ref, parent: Matrix4, depth: number) {
    if (depth > 64 || ++visits > 10000) throw Error("3MF component tree is too large or circular.");
    const { objects, colors } = model(ref.path);
    const object = objects.get(ref.id);
    if (!object) throw Error("Missing 3MF component.");
    const matrix = parent.clone().multiply(ref.matrix);
    if (object.components.length) {
      for (const child of object.components) expand(child, matrix, depth + 1);
      return;
    }
    triangles += object.triangles.length / 3;
    verticesRead += object.vertices.length / 3;
    if (results.length >= 512 || triangles > 2_000_000 || verticesRead > 6_000_000) throw Error("Too many parts or triangles in this 3MF.");
    const vertices = object.vertices.slice(), indices = object.triangles.slice();
    const point = new Vector3();
    for (let i = 0; i < vertices.length; i += 3)
      point.fromArray(vertices, i).applyMatrix4(matrix).toArray(vertices, i);
    if (matrix.determinant() < 0)
      for (let i = 0; i < indices.length; i += 3) [indices[i], indices[i+1]] = [indices[i+1], indices[i]];
    const stock = importedStock("3mf", packMesh({ vertices, triangles: indices }));
    const color = colors.get(object.pid ?? "")?.[object.index];
    if (color && /^#[\da-f]{6}([\da-f]{2})?$/i.test(color)) stock.color = color.slice(0, 7);
    results.push({ name: object.name, stock });
  }
  for (const item of model(root).build) expand(item, new Matrix4(), 0);
  if (!results.length) throw Error("No build items found in this 3MF.");
  return results;
}
