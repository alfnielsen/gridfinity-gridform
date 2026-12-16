import { packMesh, type Triangles } from "./meshData";
import type { ManifoldToplevel } from "manifold-3d";
import { iterTopo, measureVolume } from "replicad";
import { buildModel, meshOptions } from "./geometry";
import { importedStock, meshStock, placedMesh } from "./importedMesh";
import type { GridformBody } from "./model";

export type Combine = "subtract" | "join";

function checkResult(before: number, after: number, action: Combine) {
  if (!Number.isFinite(after) || after < 1e-6) throw Error("The operation leaves no material.");
  if ((action === "subtract" ? before - after : after - before) < 1e-6)
    throw Error("No change to the main body. Check the placement of the imported part.");
}

// Bake a new independent result. Never modify the source timelines.
export function combineSolids(main: GridformBody, tool: GridformBody, action: Combine) {
  const base = buildModel(main), part = buildModel(tool);
  const result = (action === "subtract" ? base.cut(part) : base.fuse(part)).simplify();
  checkResult(measureVolume(base), measureVolume(result), action);
  if (action === "join" && Array.from(iterTopo(result.wrapped, "solid")).length !== 1)
    throw Error("Move the part so it touches the main body before joining.");
  return importedStock("step", result.serialize());
}

export function combineMeshes(api: ManifoldToplevel, main: GridformBody, tool: GridformBody, action: Combine) {
  function manifold(body: GridformBody) {
    const stock = meshStock(body.stock);
    const mesh: Triangles = stock ? placedMesh(stock) : buildModel(body).mesh(meshOptions);
    const input = new api.Mesh64({
      numProp: 3, vertProperties: new Float64Array(mesh.vertices), triVerts: new Uint32Array(mesh.triangles),
    });
    try {
      // STL and OpenCascade use separate vertices on either side of shared edges.
      const solid = new api.Manifold(input.merge(1e-6));
      if (solid.status() === "NoError" && solid.volume() > 0) return solid;
    } catch { /* Report a useful mesh error below. */ }
    throw Error("Joining and subtracting require a closed, consistently oriented mesh.");
  }
  const base = manifold(main), part = manifold(tool);
  const result = action === "subtract" ? base.subtract(part) : base.add(part);
  checkResult(base.volume(), result.volume(), action);
  if (action === "join" && result.decompose().length !== 1)
    throw Error("Move the part so it touches the main body before joining.");
  const output = result.getMesh64();
  return importedStock("stl", packMesh({
    vertices: Array.from(output.vertProperties), triangles: Array.from(output.triVerts),
  }));
}
