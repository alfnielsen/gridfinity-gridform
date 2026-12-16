import { packMesh } from "./meshData";
import { cast, importSTEP, iterTopo } from "replicad";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { importedStock } from "./importedMesh";
import { readThreeMF } from "./readThreeMF";

function readSTL(buffer: ArrayBuffer) {
  // Check the facet count before letting the loader allocate its buffers.
  const binary = buffer.byteLength >= 84 && 84 + 50 * new DataView(buffer).getUint32(80, true) === buffer.byteLength;
  if (!binary) {
    // Normalize ASCII headers so the loader never mistakes arbitrary bytes for a facet count.
    const ascii = new TextDecoder().decode(buffer).trimStart();
    if (!ascii.startsWith("solid") || !ascii.includes("endsolid") || ascii.includes("\0") || ascii.length < 84)
      throw Error("Invalid or truncated STL file.");
    buffer = new TextEncoder().encode(ascii).buffer;
  }
  const geometry = new STLLoader().parse(buffer);
  const position = geometry.getAttribute("position");
  const groups = geometry.groups.length ? geometry.groups : [{ start: 0, count: position.count }];
  return groups.map(({ start, count }, i) => {
    const vertices = Array.from(position.array.subarray(start * 3, (start + count) * 3));
    const triangles = Array.from({ length: count }, (_, i) => i);
    const name = groups.length > 1 ? geometry.userData.groupNames?.[i] : undefined;
    return { name, stock: importedStock("stl", packMesh({ vertices, triangles })) };
  });
}

export async function readParts(file: File) {
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (extension === "stl") return readSTL(await file.arrayBuffer());
  if (extension === "3mf") return readThreeMF(await file.arrayBuffer());
  if (extension !== "step" && extension !== "stp") throw Error("Choose a STEP, STL or 3MF file.");
  try {
    const assembly = await importSTEP(file);
    const solids = Array.from(iterTopo(assembly.wrapped, "solid"), item => ({
      stock: importedStock("step", cast(item).serialize()),
    }));
    if (solids.length) return solids;
  } catch {
    throw Error("Could not read the STEP file. Check that it contains solid geometry.");
  }
  throw Error("This STEP file contains no solids.");
}
