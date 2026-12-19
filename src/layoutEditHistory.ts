import type { ChangeHistory, Revision } from "./history";
import { editPlacement, type Instance, type Layout } from "./layoutPlacement";
import type { Project, ModelMesh } from "./model";

// Store the layout on the history entry, never in the editable model or
// its exports. Geometry edits inherit the most recent move on this branch.
type EditorRevision = Revision<Project> & { placements?: Instance[] };

export function recordMove(history: ChangeHistory<Project>, placements: Instance[]) {
  const entries = history.entries.slice(0, history.index + 1);
  const move: EditorRevision = { label: "Move module", value: entries[history.index].value, placements };
  return { entries: [...entries, move], index: entries.length };
}

export function previewPlacement(
  history: ChangeHistory<Project>, layout: Layout, item: Instance, doc: Project, bounds: ModelMesh["bounds"],
) {
  let items = layout.items;
  for (let i = history.index; i >= 0; i--) {
    const entry: EditorRevision = history.entries[i];
    if (entry.placements) {
      items = entry.placements;
      break;
    }
  }
  const root = items.find(m => m.id === item.id)!;
  if (doc === root.project) return { items, moved: [] };
  return editPlacement({ ...layout, items }, root, doc, bounds);
}
