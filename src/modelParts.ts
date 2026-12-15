import { recordChanges, type ChangeHistory, type Revision } from "./history";
import { initialProject, uid, type GridformBody, type ModelPart, type PartStock, type Project } from "./model";

export function mainBody({ parts, partNotes, ...body }: Project): GridformBody {
  return body;
}

export function allBodies(project: Project): ModelPart[] {
  return [{ id: "", name: "Main body", body: mainBody(project) }, ...project.parts ?? []];
}

export function newPart(name: string, source: GridformBody): ModelPart {
  return { id: uid(), name, body: structuredClone(mainBody(source)) };
}

export function stockBody(stock: PartStock): GridformBody {
  return { ...initialProject(), stock };
}

// Every revision is a complete project. Part selection itself is only view state.
export function recordBodyChanges(history: ChangeHistory<Project>, partId: string, changes: Revision<Project>[]) {
  if (!partId) return recordChanges(history, changes);
  const root = history.entries[history.index].value;
  const target = root.parts?.find(p => p.id === partId);
  if (!target) throw Error("Part unavailable.");
  return recordChanges(history, changes.map(({ label, value }) => ({
    label: target.name + " · " + label,
    value: { ...root, parts: root.parts!.map(p => p === target ? { ...p, body: value } : p) },
  })));
}
