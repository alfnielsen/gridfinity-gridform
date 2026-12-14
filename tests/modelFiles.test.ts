import { expect, test } from "bun:test";
import { initialProject, type Sketch } from "../src/model";
import { newGridFeature, gridFeatureNames, type GridKind } from "../src/gridFeatures";
import { boxFeatureChange, boxKinds } from "../src/boxFeatures";
import { modelFile } from "../src/modelFile";
import { parseModel } from "../src/importModel";
import { recordChanges, restoreRevision } from "../src/history";
import {
  deleteModel, loadWorkspace, newModel, openModel, savedModels, saveModel, uniqueName,
} from "../src/projectStorage";

test("JSON preserves presets, suppressed features, sketch images and parameter bindings", () => {
  const project = initialProject();
  project.mode = "box";
  project.presets.grid.gridFeatures = (Object.keys(gridFeatureNames) as GridKind[]).map(newGridFeature);
  const box = project.presets.box;
  for (const kind of boxKinds("box"))
    Object.assign(box, boxFeatureChange(box, "box", kind, "add"));
  Object.assign(box, boxFeatureChange(box, "box", "label", "toggle"));
  const sketch: Sketch = {
    id: "s", kind: "sketch", outline: [],
    face: { index: 0, normal: [0, 0, 1], origin: [0, 0, 21] },
    entities: [{ id: "circle", kind: "circle", x: 2, y: 1, radius: 3 }],
    relations: [{ id: "radius", kind: "radius", a: { entity: "circle", curve: 0 }, value: 3 }],
    referenceImage: {
      source: { name: "photo.png", dataUrl: "data:image/png;base64,AA==", aspect: 1 },
      x: 0, y: 0, width: 10, opacity: 0.4, flipX: true,
    },
  };
  project.steps = [sketch, { id: "c", kind: "cut", sketch: "s", depth: 2 }];
  project.moduleSteps = { box: [sketch] };
  project.parameters = { grid: [{ name: "width", expression: "3", target: { id: "base", label: "Columns" } }] };
  const json = JSON.stringify(modelFile("Værktøj", project));
  expect(parseModel(json)).toEqual(JSON.parse(json));
});

test("rejects malformed, unsupported and invalid nested files before opening", () => {
  const file = modelFile("Test", initialProject());
  const invalid = (value: unknown) => expect(() => parseModel(JSON.stringify(value))).toThrow();
  expect(() => parseModel("{")).toThrow();
  invalid({ ...file, version: 2 });
  invalid({ ...file, format: "other" });
  invalid({ ...file, name: "   " });
  invalid({ ...file, project: { ...file.project, mode: "unknown" } });
  invalid({ ...file, project: { ...file.project, moduleSteps: { box: [{ kind: "sketch" }] } } });
  file.project.presets.custom.rows = 0;
  invalid(file);
});

// Bun has no IndexedDB. Exercise the localStorage fallback with an isolated store.
test("model library migrates a single project, isolates undo, and deletes only the selected model", async () => {
  const data = new Map<string, string>();
  const storage = {
    get length() { return data.size; },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  try {
    const original = initialProject();
    original.presets.grid.cols = 5;
    data.set("gridform.project.v1", JSON.stringify(original));
    const a = await loadWorkspace();
    expect(a.history.entries[0].value).toEqual(original);
    a.history = recordChanges(a.history, [{ label: "Change", value: { ...original, mode: "box" } }]);
    a.history = restoreRevision(a.history, 0);
    await saveModel(a);
    const b = newModel(a.name, initialProject());
    expect(b.name).toBe("My model (2)");
    await saveModel(b);
    expect((await loadWorkspace()).id).toBe(b.id);
    expect((await openModel(a.id)).history).toEqual(a.history);
    expect(savedModels()).toHaveLength(2);
    a.name = uniqueName("Renamed", a.id);
    await saveModel(a);
    expect((await loadWorkspace()).name).toBe("Renamed");
    await deleteModel(a.id);
    expect((await loadWorkspace()).id).toBe(b.id);
    expect(savedModels()).toEqual([{ name: b.name, id: b.id }]);
    await deleteModel(b.id);
    expect(savedModels()).toEqual([]);
    expect((await loadWorkspace()).blank).toBe(true);
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
