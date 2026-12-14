import type { GridformModelFile } from "./gridform-model";
import type { Project } from "./model";

export function modelFile(name: string, project: Project): GridformModelFile {
  return { format: "gridform-model", version: 1, name, project };
}

export function downloadModel(name: string, project: Project) {
  const json = JSON.stringify(modelFile(name, project), null, 2);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  a.download = name.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_") + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
