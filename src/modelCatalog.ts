import { validateModel } from "./importModel";
import type { Mode } from "./model";
import { previewKey, type TemplateInfo } from "./templateInfo";
import { newModel, openModel, recoverModel, type LibraryEntry, type Model } from "./projectStorage";
import { starterCollections } from "./templateCollections";

export type Card = {
  id: string;
  section: string;
  name: string;
  tags: string[];
  mode?: Mode;
  size: string;
  cols?: number;
  rows?: number;
  extraCount: number;
  timestamp?: string;
  preview?: string;
  thumbnailKey?: string;
  parts?: string;
  collection?: string;
  load: () => Model | Promise<Model>;
};

const files = import.meta.glob("./models/*/*.json", { import: "default" });
const metadata = import.meta.glob<TemplateInfo>("./models/*/*.json", { eager: true, query: "?card", import: "default" });
const parts = import.meta.glob<string>("./models/*/*.zip", { eager: true, query: "?url&no-inline", import: "default" });
const previews = import.meta.glob<string>("./models/*/*.webp", { eager: true, import: "default" });

async function loadTemplate(path: string) {
  return validateModel(await files[path]());
}

export const templates = Object.entries(metadata).sort(([a], [b]) => a.localeCompare(b)).map(([path, info]) => {
  const collection = path.split("/")[2];
  return {
    ...info, id: path, section: starterCollections.some(([id]) => id === collection) ? collection : "collections",
    collection,
    parts: parts[path.replace(/\.json$/, ".zip")],
    preview: previews[path.replace(/\.json$/, ".webp")],
    load: async () => {
      const { name, project, timestamp, tags } = await loadTemplate(path);
      return newModel(name, project, timestamp, tags);
    },
  } satisfies Card;
});

function originalParts(model: Pick<Model, "timestamp" | "tags">) {
  if (!model.timestamp || !model.tags.includes("extra-parts")) return;
  return templates.find(card => card.timestamp === model.timestamp && card.extraCount);
}

// Older template copies stored only the main body. An explicit empty list
// means the user removed the last accessory and must stay empty.
export async function withOriginalParts(model: Model): Promise<Model> {
  const template = originalParts(model);
  if (!template || model.history.entries[model.history.index].value.parts !== undefined) return model;
  const { project: source } = await loadTemplate(template.id);
  const parts = source.parts;
  const entries = model.history.entries.map(entry => entry.value.parts !== undefined ? entry : {
    ...entry, value: { ...entry.value, parts, partNotes: source.partNotes },
  });
  return { ...model, history: { ...model.history, entries } };
}

export function savedCard(model: LibraryEntry, section = "saved"): Card {
  // Only reuse a template render while it still represents the saved design.
  const key = model.thumbnailKey ?? (model.project && previewKey(model.project));
  const source = templates.find(card => card.timestamp === model.timestamp && card.previewKey === key);
  return {
    ...model, section, preview: source?.preview, thumbnailKey: section === "archive" ? undefined : model.thumbnailKey,
    size: model.dimensions?.size ?? "Saved model", cols: model.dimensions?.cols, rows: model.dimensions?.rows,
    extraCount: model.project?.parts?.length ?? originalParts(model)?.extraCount ?? 0,
    load: () => section === "archive" ? recoverModel(model.id) : openModel(model.id),
  };
}
