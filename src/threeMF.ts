import { strToU8, zipSync } from "fflate";
import { bodyColor, transparentColor, type ModelMesh } from "./model";

type PrintPart = Pick<ModelMesh, "vertices" | "triangles"> & { name: string; color?: string };
const xml = '<?xml version="1.0" encoding="UTF-8"?>';
const core = "http://schemas.microsoft.com/3dmanufacturing/2013/01";

function attribute(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function meshXML(part: PrintPart) {
  // OpenCascade emits vertices per face. Shared edges in a 3MF mesh must
  // reference the same vertex indices on both faces.
  const indices = new Map<string, number>();
  const remap: number[] = [];
  const vertices: string[] = [];
  for (let i = 0; i < part.vertices.length; i += 3) {
    const xyz = part.vertices.slice(i, i + 3).map(n => Math.round(n * 1e7) / 1e7);
    const key = xyz.join(",");
    let index = indices.get(key);
    if (index === undefined) {
      index = vertices.length;
      indices.set(key, index);
      vertices.push(`<vertex x="${xyz[0]}" y="${xyz[1]}" z="${xyz[2]}"/>`);
    }
    remap.push(index);
  }
  const triangles: string[] = [];
  for (let i = 0; i < part.triangles.length; i += 3) {
    const a = remap[part.triangles[i]], b = remap[part.triangles[i + 1]], c = remap[part.triangles[i + 2]];
    if (a !== b && b !== c && a !== c)
      triangles.push(`<triangle v1="${a}" v2="${b}" v3="${c}"/>`);
  }
  return `<mesh><vertices>${vertices.join("")}</vertices><triangles>${triangles.join("")}</triangles></mesh>`;
}

export function threeMF(name: string, parts: PrintPart[]) {
  if (!parts.length) throw Error("The model has no printable bodies.");
  const colors = parts.some(part => part.color)
    ? [...new Set(parts.map(part => part.color ?? bodyColor))]
    : [];
  const materialId = parts.length + 2;
  const materials = colors.length
    ? `<basematerials id="${materialId}">${colors.map(color =>
        `<base name="${color === transparentColor ? "Transparent" : attribute(color)}" displaycolor="${attribute(color.toUpperCase())}"/>`
      ).join("")}</basematerials>`
    : "";
  const objects = parts.map((part, i) => {
    const material = colors.length
      ? ` pid="${materialId}" pindex="${colors.indexOf(part.color ?? bodyColor)}"`
      : "";
    return `<object id="${i + 1}" type="model" name="${attribute(part.name)}"${material}>${meshXML(part)}</object>`;
  });
  if (parts.length > 1) {
    const components = parts.map((_, i) => `<component objectid="${i + 1}"/>`);
    objects.push(`<object id="${parts.length + 1}" type="model" name="${attribute(name)}"><components>${components.join("")}</components></object>`);
  }
  return zipSync({
    "[Content_Types].xml": strToU8(xml + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'),
    "_rels/.rels": strToU8(xml + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rel0" Type="${core}/3dmodel" Target="/3D/3dmodel.model"/></Relationships>`),
    "3D/3dmodel.model": strToU8(xml + `<model unit="millimeter" xml:lang="en-US" xmlns="${core}/core"><resources>${materials}${objects.join("")}</resources><build><item objectid="${objects.length}"/></build></model>`),
  }, { level: 4 });
}
