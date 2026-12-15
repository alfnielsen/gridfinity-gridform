import { dot, type EdgeRef, type Finish, type ModelMesh, type Vec } from "./model";

export type Chain = "off" | "tangent" | "loop";

export function finishEdges(finish: Finish) {
  return [finish.edge, ...(finish.additionalEdges ?? [])];
}

// Both the picker and the kernel resolve stored references against the solid
// immediately before the finish. An upstream change may have renumbered edges.
export function findFinishEdge<T>(
  ref: EdgeRef,
  surfaceZ: number,
  edges: T[],
  describe: (edge: T) => Pick<EdgeRef, "type" | "midpoint">,
) {
  const [x, y, z] = ref.midpoint;
  const moved = z + surfaceZ - (ref.surfaceZ ?? surfaceZ);
  function matches(edge: T, height: number) {
    const { type, midpoint: p } = describe(edge);
    return type === ref.type && Math.hypot(p[0] - x, p[1] - y, p[2] - height) < 0.001;
  }
  const indexed = edges[ref.index];
  if (indexed && matches(indexed, moved)) return indexed;
  return edges.find(e => matches(e, moved)) ??
    (moved === z ? undefined : edges.find(e => matches(e, z)));
}

export function toggleEdges(selected: EdgeRef[], group: EdgeRef[]) {
  const current = new Set(selected.map(e => e.index));
  const missing = group.filter(e => !current.has(e.index));
  if (missing.length) return [...selected, ...missing];
  const remove = new Set(group.map(e => e.index));
  return selected.filter(e => !remove.has(e.index));
}

// Edge IDs are local to one mesh. Persist only the corresponding EdgeRefs.
export function edgeChain(
  mesh: ModelMesh, seed: number, chain: Chain, faceId: number | undefined, towardCamera: Vec,
): number[] {
  if (chain === "tangent") {
    const ids = new Set([seed]);
    for (const id of ids)
      for (const neighbor of mesh.tangentEdges?.[id] ?? []) ids.add(neighbor);
    return [...ids];
  }
  if (chain === "loop") {
    // At a silhouette the pointer may be just outside the model.
    let best = -Infinity, loop = [seed];
    for (const [key, wires] of Object.entries(mesh.faceLoops ?? {})) {
      const wire = wires.find(ids => ids.includes(seed));
      if (!wire) continue;
      if (+key === faceId) return wire;
      const score = dot(mesh.faces[+key].normal, towardCamera);
      if (score > best) {
        best = score;
        loop = wire;
      }
    }
    return loop;
  }
  return [seed];
}
