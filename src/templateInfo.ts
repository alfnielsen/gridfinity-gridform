import type { GridformModelFile, Project } from "./model";
import { mainBody } from "./modelParts";

// Saved copies can reuse the template image until the main body changes.
// Fingerprint the validated body so card matching never needs a geometry download.
export function previewKey(project: Project) {
  const json = JSON.stringify(mainBody(project));
  let hash = 2166136261;
  for (let i = 0; i < json.length; i++) hash = Math.imul(hash ^ json.charCodeAt(i), 16777619);
  return json.length + "-" + (hash >>> 0);
}

export function dimensions(project?: Project) {
  if (!project) return "Saved model";
  const { cols, rows, units } = project.presets[project.mode];
  const cells = cols + " × " + rows;
  if (project.mode === "grid") return cells + (cols * rows === 1 ? " cell" : " cells");
  return cells + " · " + units + "U";
}

export function templateInfo({ name, tags = [], timestamp, project }: GridformModelFile) {
  return {
    name, tags, timestamp, mode: project.mode, size: dimensions(project),
    extraCount: project.parts?.length ?? 0, previewKey: previewKey(project),
  };
}

export type TemplateInfo = ReturnType<typeof templateInfo>;
