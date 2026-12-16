import type { ImportedStock, ModelPart, Project } from "./model";
import type { Combine } from "./combineParts";
import { newPart, stockBody } from "./modelParts";

export const importTypes = ".json,application/json,.step,.stp,.stl,.3mf";
export const partFile = (file: File) => /\.(step|stp|stl|3mf)$/i.test(file.name);
export const fileStem = (file: File) => file.name.replace(/\.[^.]*$/, "").trim() || "Imported part";

export type PartSource = { name?: string; stock: ImportedStock };
export function importParts(items: PartSource[], fallback: string, parts: ModelPart[]) {
  const names = new Set(["main body", ...parts.map(p => p.name.toLowerCase())]);
  return items.map(item => {
    const base = item.name?.trim() || fallback;
    let name = base;
    for (let i = 2; names.has(name.toLowerCase()); i++) name = base + " " + i;
    names.add(name.toLowerCase());
    return newPart(name, stockBody(item.stock));
  });
}

export type PartTask = { action: "import"; file: File } | { action: Combine; main: Project; project: Project };
export function processParts(task: PartTask, existing: ModelPart[] = []) {
  const name = task.action === "import" ? fileStem(task.file) : task.action === "join" ? "Joined body" : "Cut body";
  return new Promise<ModelPart[]>((resolve, reject) => {
    const worker = new Worker(new URL("./kernel.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => {
      worker.terminate();
      if (data.error) reject(Error(data.error));
      else resolve(importParts(data.parts, name, existing));
    };
    worker.onerror = () => {
      worker.terminate();
      reject(Error("Could not process this geometry. Check the file and try again."));
    };
    worker.postMessage(task);
  });
}
