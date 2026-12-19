import { stepsFor, type Project, type ModelMesh } from "./model";
import { previewKey } from "./templateInfo";

// Build one unique body at a time. The preview worker keeps only its latest
// request, and each exact CAD build needs its own kernel.
export function layoutMeshes() {
  const cache = new Map<string, Promise<ModelMesh>>();
  let worker: Worker | undefined;
  let disposed = false;
  let queue = Promise.resolve();
  function build(project: Project) {
    return new Promise<ModelMesh>((resolve, reject) => {
      if (disposed) return reject(Error("Layout closed"));
      const exact = !!project.stock || stepsFor(project).length > 0;
      worker = exact
        ? new Worker(new URL("./kernel.worker.ts", import.meta.url), { type: "module" })
        : new Worker(new URL("./preview.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = ({ data }) => {
        worker?.terminate();
        if (data.mesh) resolve(data.mesh);
        else reject(Error(data.error || "Could not build this module."));
      };
      worker.onerror = e => {
        worker?.terminate();
        reject(Error(e.message || "Could not load the modeling engine."));
      };
      worker.postMessage({ project, action: "inspect", id: 1 });
    });
  }
  return {
    load(project: Project) {
      const key = previewKey(project);
      let result = cache.get(key);
      if (!result) {
        result = queue.then(() => build(project));
        cache.set(key, result);
        queue = result.then(() => {}, () => { cache.delete(key); });
      }
      return result;
    },
    dispose() {
      disposed = true;
      worker?.terminate();
      cache.clear();
    },
  };
}
