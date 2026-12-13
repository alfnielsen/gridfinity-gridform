import {
  addPartition,
  duplicateWall,
  boxFeatureChange,
  boxFeatureList,
  boxId,
  boxSettingsSnapshot,
} from "./boxFeatures";
import {
  copyGridFeature,
  gridFeatureList,
  noOffset,
  setGridFeature,
} from "./gridFeatures";
import { stepsFor, uid, type Project, type Params, type Step } from "./model";

export type FeatureAction =
  | { type: "rename"; name: string }
  | { type: "move"; target: string }
  | { type: "duplicate" | "toggle" | "delete" };

type Entry = { id: string; step?: Step };
type Change = { delta?: Partial<Params>; steps?: Step[]; copyId?: string };

function moved<T>(list: T[], from: number, to: number) {
  const result = list.slice();
  result.splice(from, 1);
  result.splice(to, 0, list[from]);
  return result;
}

export function usesSketch(entries: Entry[], id: string) {
  return entries.some(
    ({ step }) =>
      step &&
      (("sketch" in step && step.sketch === id) ||
        (step.kind === "pattern" && step.source === id)),
  );
}

// Preset geometry is built before sketch operations. The order of operations
// within the latter group must keep every source ahead of its consumers.
export function canMove(entries: Entry[], from: number, to: number) {
  const a = entries[from],
    b = entries[to];
  if (
    !a ||
    !b ||
    a.id === "base" ||
    b.id === "base" ||
    from === to ||
    !!a.step !== !!b.step
  )
    return false;
  if (!a.step) return true;
  if (from < to) return !usesSketch(entries.slice(from + 1, to + 1), a.id);
  const step = a.step;
  if (from > to && step.kind === "pattern")
    return !entries.slice(to, from).some((entry) => entry.id === step.source);
  if (from > to && "sketch" in step)
    return !entries.slice(to, from).some((entry) => entry.id === step.sketch);
  return true;
}

function copyName(title: string, names: (string | undefined)[]) {
  const root = title.replace(/ copy(?: \d+)?$/, "").slice(0, 40);
  let name = root + " copy";
  for (let i = 2; names.includes(name); i++) name = root + " copy " + i;
  return name;
}

export function featureChange(
  doc: Project,
  id: string,
  title: string,
  action: FeatureAction,
): Change | undefined {
  const { mode } = doc,
    steps = stepsFor(doc);
  const p = doc.presets[mode];
  const name =
    action.type === "rename"
      ? action.name.trim().slice(0, 48) || undefined
      : undefined;
  if (id === "base")
    return action.type === "rename" ? { delta: { baseName: name } } : undefined;

  const index = steps.findIndex((s) => s.id === id);
  if (index >= 0) {
    const source = steps[index];
    const entries = steps.map((step) => ({ id: step.id, step }));
    const result = steps.slice();
    switch (action.type) {
      case "move": {
        const to = steps.findIndex((s) => s.id === action.target);
        if (!canMove(entries, index, to)) return;
        return { steps: moved(steps, index, to) };
      }
      case "rename":
        result[index] = { ...source, name };
        break;
      case "delete":
        if (usesSketch(entries, id)) return;
        result.splice(index, 1);
        break;
      case "toggle":
        result[index] = { ...source, suppressed: !source.suppressed };
        break;
      case "duplicate": {
        const copyId = uid();
        // Keep the original supporting geometry immediately before the copy.
        // Replaying the same cut or fillet twice would invalidate the model.
        result.splice(index + 1, 0, {
          ...structuredClone(source),
          id: copyId,
          name: copyName(
            title,
            steps.map((s) => s.name),
          ),
          suppressed: source.kind !== "sketch" || source.suppressed,
        });
        return { steps: result, copyId };
      }
    }
    return { steps: result };
  }

  if (mode === "grid") {
    const list = gridFeatureList(p);
    const from = list.findIndex((f) => f.id === id);
    const source = list[from];
    if (!source) return;
    let gridFeatures = list.slice();
    let copyId: string | undefined;
    switch (action.type) {
      case "move": {
        const to = list.findIndex((f) => f.id === action.target);
        if (to < 0 || to === from) return;
        gridFeatures = moved(list, from, to);
        break;
      }
      case "rename":
        gridFeatures[from] = { ...source, name };
        break;
      case "delete":
        gridFeatures.splice(from, 1);
        break;
      case "toggle":
        gridFeatures = setGridFeature(list, {
          ...source,
          suppressed: !source.suppressed,
        });
        break;
      case "duplicate": {
        const copy = copyGridFeature(list, structuredClone(source));
        copy.name = copyName(
          title,
          list.map((f) => f.name),
        );
        copyId = copy.id;
        gridFeatures = setGridFeature(list, copy);
        break;
      }
    }
    return { delta: { ...noOffset, gridFeatures }, copyId };
  }

  const list = boxFeatureList(p, mode);
  const from = list.findIndex((f) => boxId(f) === id);
  const source = list[from];
  if (!source) return;
  const boxFeatures = list.slice();
  switch (action.type) {
    case "move": {
      const to = list.findIndex((f) => boxId(f) === action.target);
      if (to < 0 || to === from) return;
      return { delta: { boxFeatures: moved(list, from, to) } };
    }
    case "rename":
      boxFeatures[from] = { ...source, name };
      return { delta: { boxFeatures } };
    case "duplicate": {
      const name = copyName(
        title,
        list.map((f) => f.name),
      );
      if (source.partition) {
        const delta = addPartition(p, mode, source.partition, name);
        return { delta, copyId: delta.boxFeatures!.at(-1)!.id };
      }
      const copyId = uid();
      const wall = duplicateWall(p, mode, source, copyId, name);
      if (wall) return { delta: wall, copyId };
      const saved = structuredClone(
        source.saved ?? boxSettingsSnapshot(p, mode, source.kind),
      );
      boxFeatures.push({
        id: copyId,
        kind: source.kind,
        name,
        saved,
      });
      return { delta: { boxFeatures }, copyId };
    }
    default:
      return { delta: boxFeatureChange(p, mode, id, action.type) };
  }
}
