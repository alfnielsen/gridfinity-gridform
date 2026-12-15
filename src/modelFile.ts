import type { GridformModelFile } from "./gridform-model";
import type { Project } from "./model";
import { normalizeTags } from "./modelTags";

export function modelFile(name: string, project: Project, timestamp = new Date().toISOString(), tags?: string[]): GridformModelFile {
  return { format: "gridform-model", version: 1, name, tags: normalizeTags(tags), timestamp, project };
}

export function isNewModel(timestamp: string | undefined, now = new Date()) {
  if (!timestamp) return false;
  const added = Date.parse(timestamp);
  // Clamp to the last day of the target month, e.g. April 30 → February 28.
  const cutoff = new Date(now);
  cutoff.setUTCMonth(now.getUTCMonth() - 1, 0);
  cutoff.setUTCDate(Math.min(now.getUTCDate(), cutoff.getUTCDate()));
  return added >= cutoff.getTime() && added <= now.getTime();
}

export function downloadModel(name: string, project: Project, timestamp?: string, tags?: string[]) {
  const json = JSON.stringify(modelFile(name, project, timestamp, tags), null, 2);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  a.download = name.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_") + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
