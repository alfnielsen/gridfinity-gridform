import { expect, test } from "bun:test";
import { collectionGroups, matchesCollection, templateChunk } from "../src/templateCollections";
import { previewKey, templateInfo } from "../src/templateInfo";
import { initialProject, type Sketch } from "../src/model";
import { newGridFeature, gridFeatureNames, type GridKind } from "../src/gridFeatures";
import { boxFeatureChange, boxKinds } from "../src/boxFeatures";
import { isNewModel, modelFile } from "../src/modelFile";
import { matchesModel } from "../src/modelTags";
import { parseModel } from "../src/importModel";
import { recordChanges, restoreRevision } from "../src/history";
import {
  copyModel, defaultModelName, deleteModel, importModel, libraryModels, loadWorkspace, newModel, openModel,
  archivedModels, recentModels, savedModels, saveModel, recoverModel, uniqueName,
} from "../src/projectStorage";

test("JSON preserves presets, suppressed features, sketch images and parameter bindings", () => {
  const project = initialProject();
  project.mode = "box";
  project.presets.grid.gridFeatures = (Object.keys(gridFeatureNames) as GridKind[]).map(newGridFeature);
  const box = project.presets.box;
  for (const kind of boxKinds("box"))
    Object.assign(box, boxFeatureChange(box, "box", kind, "add"));
  Object.assign(box, { labelStyle: "removable", labelAngle: 52.5, labelHeight: 10, labelClearance: 0.25, hideLabelInsert: true });
  Object.assign(box, { labelSlotWidth: 18.5, additionalLabels: [{ text: "M4" }, { text: "M5", slotWidth: 17 }] });
  Object.assign(box, boxFeatureChange(box, "box", "label", "toggle"));
  expect(box.labelSlotWidth).toBeUndefined();
  expect(box.additionalLabels).toBeUndefined();
  expect(box.labelStyle).toBeUndefined();
  expect(box.labelAngle).toBeUndefined();
  expect(box.labelHeight).toBeUndefined();
  expect(box.boxFeatures?.find(f => f.kind === "label")?.saved).toMatchObject({
    labelStyle: "removable", labelAngle: 52.5, labelHeight: 10, labelClearance: 0.25, hideLabelInsert: true,
    labelSlotWidth: 18.5, additionalLabels: [{ text: "M4" }, { text: "M5", slotWidth: 17 }],
  });
  box.bottomRecess!.material = "transparent";
  box.bottomRecess!.ceilingOverlap = 0.75;
  box.walls = {
    front: { kind: "cutout", width: 30, depth: 12, angle: 15, topRadius: 2, bottomRadius: 4 },
    left: { kind: "open", cornerRadius: 6 },
    right: { kind: "open" },
  };
  Object.assign(box, boxFeatureChange(box, "box", "front", "toggle"));
  project.presets.custom.walls = { right: { kind: "cutout", width: 22, offset: -8, bottomOffset: 2, topRadius: 3, bottomRadius: 0 } };
  const sketch: Sketch = {
    id: "s", kind: "sketch", outline: [],
    face: { index: 0, normal: [0, 0, 1], origin: [0, 0, 21] },
    entities: [
      { id: "circle", kind: "circle", x: 2, y: 1, radius: 3 },
      { id: "open", kind: "path", x: 0, y: 0, standalone: true,
        segments: [{ kind: "arc", angle: 90, sweep: -180, radius: 2 }] },
    ],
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

test("magnet sizes survive suppression and JSON independently for Box and Cut-out", () => {
  const project = initialProject();
  const { box, custom } = project.presets;
  Object.assign(box, { magnets: true, magnetCount: 3, magnetPitch: 23.5, magnetDiameter: 6.2, magnetDepth: 3.1 });
  Object.assign(custom, { magnets: true, magnetCount: 7, magnetPitch: 20, magnetDiameter: 5, magnetDepth: 2 });
  Object.assign(box, boxFeatureChange(box, "box", "magnets", "toggle"));
  expect(box.magnetDiameter).toBeUndefined();
  expect(box.magnetCount).toBeUndefined();
  expect(box.magnetPitch).toBeUndefined();
  const saved = parseModel(JSON.stringify(modelFile("Magnets", project))).project.presets;
  expect(saved.custom).toMatchObject({ magnetCount: 7, magnetPitch: 20, magnetDiameter: 5, magnetDepth: 2 });
  Object.assign(saved.box, boxFeatureChange(saved.box, "box", "magnets", "toggle"));
  expect(saved.box).toMatchObject({ magnets: true, magnetCount: 3, magnetPitch: 23.5, magnetDiameter: 6.2, magnetDepth: 3.1 });
  for (const count of [0, 2.5, 10]) {
    custom.magnetCount = count;
    expect(() => parseModel(JSON.stringify(modelFile("Invalid", project)))).toThrow();
  }
});

test("screw settings survive JSON and suppression and reset on delete", () => {
  const project = initialProject();
  const { box, custom } = project.presets;
  const sizes = { screws: true, screwCount: 7, screwDiameter: 3.8, screwDepth: 5.2, screwPitch: 24 };
  Object.assign(box, sizes);
  Object.assign(custom, { ...sizes, screwCount: 2, screwPitch: 18 });
  Object.assign(box, boxFeatureChange(box, "box", "screws", "toggle"));
  const saved = parseModel(JSON.stringify(modelFile("Screws", project))).project.presets;
  expect(saved.custom).toMatchObject({ ...sizes, screwCount: 2, screwPitch: 18 });
  expect(saved.box.screwCount).toBeUndefined();
  expect(saved.box.screwDiameter).toBeUndefined();
  Object.assign(saved.box, boxFeatureChange(saved.box, "box", "screws", "toggle"));
  expect(saved.box).toMatchObject(sizes);
  Object.assign(saved.box, boxFeatureChange(saved.box, "box", "screws", "delete"));
  expect(saved.box.screwCount).toBeUndefined();
  expect([saved.box.screwDiameter, saved.box.screwDepth, saved.box.screwPitch]).toEqual([undefined, undefined, undefined]);
  for (const invalid of [
    { screwCount: 0 }, { screwCount: 2.5 }, { screwCount: 10 },
    { screwDiameter: -1 }, { screwDepth: 6.1 }, { screwPitch: 35 },
  ]) {
    Object.assign(custom, sizes, invalid);
    expect(() => parseModel(JSON.stringify(modelFile("Invalid", project)))).toThrow();
  }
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
async function withStorage(run: (data: Map<string, string>) => Promise<void>) {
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
    await run(data);
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
}

test("model library migrates a single project, isolates undo, and deletes only the selected model", () =>
  withStorage(async data => {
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
    expect(savedModels()).toEqual([{ name: b.name, id: b.id, thumbnailKey: previewKey(b.history.entries[0].value) }]);
    await deleteModel(b.id);
    expect(savedModels()).toEqual([]);
    expect((await loadWorkspace()).blank).toBe(true);
  }));

test("recovering an archived model creates an independent copy without changing either original", () =>
  withStorage(async data => {
    const local = newModel("Rack");
    await saveModel(local);
    expect(archivedModels()).toEqual([]);
    const key = "gridform.preview.model.v1." + local.id;
    const file = modelFile("Rack", initialProject(), "2026-01-02T00:00:00Z", ["tools"]);
    file.project.presets.grid.cols = 7;
    const source = JSON.stringify(file);
    data.set(key, source);
    expect(savedModels()).toEqual([{ name: "Rack", id: local.id, thumbnailKey: previewKey(local.history.entries[0].value) }]);
    expect(archivedModels()[0]).toMatchObject({ name: "Rack", dimensions: { cols: 7 } });
    const copy = await recoverModel(local.id);
    expect(copy).toMatchObject({ name: "Rack (2)", tags: ["tools"], timestamp: file.timestamp });
    expect(copy.id).not.toBe(local.id);
    expect(copy.history.entries[0].value.presets.grid.cols).toBe(7);
    copy.history.entries[0].value.presets.grid.cols = 8;
    await saveModel(copy);
    await deleteModel(copy.id);
    expect(data.get(key)).toBe(source);
    expect((await openModel(local.id)).history).toEqual(local.history);
    data.set(key, JSON.stringify({ ...file, version: 2 }));
    await expect(recoverModel(local.id)).rejects.toThrow("original is unchanged");
    expect(savedModels()).toHaveLength(1);
  }));

test("recovering a history-only model imports just the selected revision", () =>
  withStorage(async data => {
    const source = newModel("Photo");
    const project = initialProject();
    project.mode = "custom";
    source.history = recordChanges(source.history, [{ label: "Switch", value: project }]);
    data.set("gridform.preview.model.v1.photo", JSON.stringify({ name: source.name }));
    data.set("gridform.preview.history.pending.v1.photo", JSON.stringify(source.history));
    const copy = await recoverModel("photo");
    expect(copy.history.entries).toHaveLength(1);
    expect(copy.history.entries[0].value.mode).toBe("custom");
    expect(savedModels()).toHaveLength(0);
  }));

test("numbered names are independent per type and skip names already in use", () =>
  withStorage(async () => {
    const grid = newModel();
    expect(grid.name).toBe("Base Grid 1");
    await saveModel(grid);
    expect((await openModel(grid.id)).autoName).toBe(true);
    expect(defaultModelName("grid", grid.id)).toBe("Base Grid 1");
    expect(newModel().name).toBe("Base Grid 2");
    const copy = copyModel(defaultModelName("grid"), grid.history);
    await saveModel(copy);
    expect((await openModel(copy.id)).autoName).toBe(true);
    expect(defaultModelName("grid")).toBe("Base Grid 3");
    const box = newModel(undefined, { ...initialProject(), mode: "box" });
    expect(box.name).toBe("Box 1");
    await saveModel(box);
    expect(defaultModelName("box")).toBe("Box 2");
    expect(defaultModelName("custom")).toBe("Cut-out 1");
    expect(newModel("Base Grid 1", initialProject()).name).toBe("Base Grid 1 (2)");
  }));

test("Save As copies the current revision and retains the original's undo and redo", () =>
  withStorage(async () => {
    const source = newModel();
    const selected = initialProject();
    selected.presets.grid.cols = 5;
    selected.presets.box.units = 6;
    source.history = restoreRevision(recordChanges(source.history, [
      { label: "Resize", value: selected },
      { label: "Change preset", value: { ...selected, mode: "box" } },
    ]), 1);
    await saveModel(source);
    expect(() => copyModel("  ", source.history)).toThrow();
    expect(() => copyModel(" Base Grid 1 ", source.history)).toThrow();
    const copy = copyModel("  Drawer  ", source.history);
    expect(copy.id).not.toBe(source.id);
    expect(copy.name).toBe("Drawer");
    expect(copy.autoName).toBe(false);
    expect(copy.history.entries).toHaveLength(1);
    expect(copy.history.entries[0].value).toEqual(selected);
    copy.history.entries[0].value.presets.grid.cols = 7;
    await saveModel(copy);
    expect((await loadWorkspace()).name).toBe("Drawer");
    expect((await openModel(source.id)).history).toEqual(source.history);
    expect(selected.presets.grid.cols).toBe(5);
    expect(savedModels()).toHaveLength(2);
  }));

test("the New badge uses two calendar months, inclusive, and excludes future or missing dates", () => {
  const now = new Date("2026-04-30T12:00:00Z");
  expect(isNewModel("2026-02-28T12:00:00Z", now)).toBe(true);
  expect(isNewModel("2026-02-28T11:59:59Z", now)).toBe(false);
  expect(isNewModel("2026-04-30T14:00:00+02:00", now)).toBe(true);
  expect(isNewModel("2026-04-30T12:00:01Z", now)).toBe(false);
  expect(isNewModel(undefined, now)).toBe(false);
  expect(isNewModel("invalid", now)).toBe(false);
  expect(isNewModel("2025-11-30T00:00:00Z", new Date("2026-01-31T00:00:00Z"))).toBe(true);
});

test("model files preserve creation time and accept older version 1 files", async () => {
  const timestamp = "2024-02-29T12:30:45.123Z";
  const file = modelFile("Imported", initialProject(), timestamp);
  const model = await importModel(new File([JSON.stringify(file)], "grid.json"));
  expect(model.timestamp).toBe(timestamp);
  expect(parseModel(JSON.stringify({ ...file, timestamp: undefined })).timestamp).toBeUndefined();
  expect(() => parseModel(JSON.stringify({ ...file, timestamp: "yesterday" }))).toThrow("timestamp");
  expect(modelFile("New", initialProject()).timestamp).toBeDefined();
});

test("model tags accept free text, preserve spelling and validate imported arrays", () => {
  const file = modelFile("Holder", initialProject());
  const parse = (tags: unknown) => parseModel(JSON.stringify({ ...file, tags }));
  expect(parse(undefined).tags).toBeUndefined();
  expect(parse(["  Tool-holder ", "TOOL-HOLDER", "", "  ", "Ø 5, blå / #2"]).tags)
    .toEqual(["Tool-holder", "Ø 5, blå / #2"]);
  expect(() => parse("box")).toThrow("tags");
  expect(() => parse(["box", 5])).toThrow("tags");
});

test("search matches partial names and tags, while the tag filter matches whole tags", () => {
  const card = { name: "Carry caddy", tags: ["Handle", "Base-grid", "Drawer 1"] };
  expect(matchesModel(card, "  CADDY", "handle")).toBe(true);
  expect(matchesModel(card, "hanD", "BASE-GRID")).toBe(true);
  expect(matchesModel(card, "DRAWER 1", "")).toBe(true);
  expect(matchesModel(card, "caddy", "grid")).toBe(false);
  expect(matchesModel(card, "bin", "Handle")).toBe(false);
  expect(matchesModel({ name: "Handle", tags: [] }, "", "handle")).toBe(false);
});

test("tags survive JSON, local storage, recent models and independent copies", () =>
  withStorage(async data => {
    const tags = ["tool-holder", "Workshop, Ø 2"];
    const file = modelFile("Rack", initialProject(), undefined, tags);
    const source = await importModel(new File([JSON.stringify(file)], "rack.json"));
    await saveModel(source);
    expect((await libraryModels())[0].tags).toEqual(tags);
    expect(recentModels()[0].tags).toEqual(tags);
    const reopened = await openModel(source.id);
    const copy = copyModel("Second rack", reopened.history, reopened.tags);
    expect(copy.tags).toEqual(tags);
    copy.tags.pop();
    expect(reopened.tags).toEqual(tags);
    await saveModel(copy);
    expect((await openModel(copy.id)).tags).toEqual(["tool-holder"]);
    // The small record used with large IndexedDB histories retains tags too.
    data.set("gridform.model.v1." + source.id, JSON.stringify({ name: source.name, mode: "grid", tags }));
    expect((await openModel(source.id)).tags).toEqual(tags);
    reopened.tags = [];
    await saveModel(reopened);
    expect((await openModel(source.id)).tags).toEqual([]);
  }));

test("saved thumbnail keys follow edits and undo across Recent, Library and the dropdown", () =>
  withStorage(async () => {
    const project = initialProject();
    const model = newModel("Tray", project);
    const check = async (expected: string) => {
      await saveModel(model);
      expect(savedModels()[0].thumbnailKey).toBe(expected);
      expect(recentModels()[0].thumbnailKey).toBe(expected);
      expect((await libraryModels())[0].thumbnailKey).toBe(expected);
    };
    const original = previewKey(project);
    await check(original);
    model.name = "Renamed";
    await check(original);
    const changed = { ...project, mode: "box" as const };
    model.history = recordChanges(model.history, [{ label: "Box", value: changed }]);
    expect(previewKey(changed)).not.toBe(original);
    await check(previewKey(changed));
    model.history = restoreRevision(model.history, 0);
    await check(original);
  }));

test("recent models follow last use, with ten distinct entries and stable creation times", () =>
  withStorage(async () => {
    const timestamp = "2020-03-20T08:00:00Z";
    const models = Array.from({ length: 12 }, (_, i) => newModel("Model " + i, initialProject(), timestamp));
    for (const model of models) await saveModel(model);
    expect(recentModels().map(m => m.id)).toEqual(models.slice(-10).reverse().map(m => m.id));
    const reopened = await openModel(models[3].id);
    reopened.name = "Renamed";
    await saveModel(reopened);
    const recent = recentModels();
    expect(recent[0].name).toBe("Renamed");
    expect(recent[0].timestamp).toBe(timestamp);
    expect(new Set(recent.map(m => m.id)).size).toBe(10);
    expect(copyModel("Copy", reopened.history).timestamp).not.toBe(timestamp);
    await deleteModel(reopened.id);
    expect(recentModels()).toHaveLength(10);
    expect(recentModels().some(m => m.id === reopened.id)).toBe(false);
  }));

test("each bundled section has editable Gridform files", async () => {
  for (const section of ["custom", "base-grid", "boxes", "complex"]) {
    expect(templateChunk(section)).toBe("starter-templates");
    const paths = [...new Bun.Glob("src/models/" + section + "/*.json").scanSync(".")];
    expect(paths.length).toBeGreaterThan(0);
    for (const path of paths) {
      const file = parseModel(await Bun.file(path).text());
      expect(file.project.presets[file.project.mode]).toBeDefined();
      expect(file.tags?.length).toBeGreaterThan(0);
    }
  }
});

test("Library metadata omits the model and keeps the preview tied to the main body", () => {
  const project = initialProject();
  const info = templateInfo(modelFile("Drawer", project, undefined, ["desk"]));
  expect(info).toMatchObject({
    name: "Drawer", mode: "grid", cols: 3, rows: 2, size: "3 × 2 cells", tags: ["desk"], extraCount: 0,
  });
  expect(info).not.toHaveProperty("project");
  project.parts = [{ id: "tray", name: "Tray", body: initialProject() }];
  const updated = templateInfo(modelFile("Drawer", project));
  expect(updated.extraCount).toBe(1);
  expect(updated.previewKey).toBe(info.previewKey);
  project.presets.grid.cols++;
  expect(templateInfo(modelFile("Drawer", project)).previewKey).not.toBe(info.previewKey);
});

test("the library lists every saved model by name and follows changes to the active type", () =>
  withStorage(async () => {
    const first = newModel("Model 1");
    await saveModel(first);
    for (let i = 2; i <= 12; i++)
      await saveModel(newModel("Model " + i, { ...initialProject(), mode: "box" }));
    expect(recentModels().some(m => m.id === first.id)).toBe(false);
    const all = await libraryModels();
    expect(all.map(m => m.name)).toEqual(Array.from({ length: 12 }, (_, i) => "Model " + (i + 1)));
    expect(all[0]).toMatchObject({ mode: "grid", dimensions: { cols: 3, rows: 2 } });
    expect(all.filter(m => m.mode === "box")).toHaveLength(11);
    first.history = recordChanges(first.history, [{ label: "Switch", value: { ...initialProject(), mode: "custom" } }]);
    await saveModel(first);
    expect((await libraryModels())[0]).toMatchObject({ mode: "custom", dimensions: { cols: 2, rows: 2 } });
    await deleteModel(first.id);
    expect((await libraryModels()).some(m => m.id === first.id)).toBe(false);
  }));

test("type and size filters work without a local snapshot, including legacy history-only entries", () =>
  withStorage(async data => {
    const project = initialProject();
    project.mode = "custom";
    project.presets.custom.rows = 10;
    const model = newModel("Photo insert", project);
    await saveModel(model);
    const key = "gridform.model.v1." + model.id;
    const dimensions = { cols: 2, rows: 10, size: "2 × 10 · 3U" };
    for (const mode of [undefined, "custom"]) {
      data.set(key, JSON.stringify({ name: model.name, mode }));
      expect((await libraryModels())[0]).toMatchObject({ mode: "custom", dimensions });
    }
    data.delete("gridform.history.pending.v1." + model.id);
    data.set(key, JSON.stringify({ name: model.name, mode: "custom", dimensions }));
    expect((await libraryModels())[0].dimensions).toEqual(dimensions);
    data.set(key, JSON.stringify({ name: model.name, mode: "box", dimensions: { rows: "unknown" } }));
    expect((await libraryModels())[0]).toMatchObject({ mode: "box", dimensions: undefined });
  }));

test("numbered templates match their catalogs, filters and previews", async () => {
  const names = new Set<string>();
  const designs = new Set<string>();
  const practical = await Bun.file("docs/gridfinity-model-ideas.md").text();
  const tools = await Bun.file("docs/tool-holders.md").text();
  const storage = await Bun.file("docs/boxes-and-grids.md").text();
  const numbers: number[] = [];
  const counts = new Map<string, number>();
  for (const path of new Bun.Glob("src/models/*/???-*.json").scanSync(".")) {
    const [, , section, filename] = path.split("/");
    const number = Number(filename.slice(0, 3));
    const raw = await Bun.file(path).text();
    const { name, project, tags } = parseModel(raw);
    expect(tags?.length).toBeGreaterThan(0);
    expect(tags).toEqual(JSON.parse(raw).tags);
    const { cols, rows } = project.presets[project.mode];
    const tool = matchesCollection("tool-holders", section);
    const box = matchesCollection("box-designs", section);
    const grid = matchesCollection("grid-designs", section);
    expect(tool).toBe(number > 100 && number <= 200);
    expect(box).toBe(number > 200 && number <= 250);
    expect(grid).toBe(number > 250 && number <= 300);
    expect(templateChunk(section)).toBe(tool ? "tool-holders" : box ? "box-designs" : grid ? "grid-designs" : "everyday-templates");
    if (box || grid) expect(project.mode).toBe(box ? "box" : "grid");
    if (box || grid || tool) expect(tags).toContain(tool ? "tool-holder" : box ? "box" : "base-grid");
    if (project.presets[project.mode].gridFeatures?.some(f => f.kind === "handle" && !f.suppressed))
      expect(tags).toContain("handle");
    const catalog = tool ? tools : box || grid ? storage : practical;
    expect(catalog).toContain(`| ${number} | ${name} | ${cols} × ${rows} |`);
    expect(catalog).toContain(`(../${path})`);
    counts.set(section, (counts.get(section) ?? 0) + 1);
    if (tool) {
      expect(project.steps.some(step => step.kind === "cut" || step.kind === "extrude")).toBe(true);
    }
    const preview = await Bun.file(path.replace(/\.json$/, ".webp")).slice(8, 12).text();
    expect(preview).toBe("WEBP");
    numbers.push(number);
    names.add(name);
    designs.add(JSON.stringify(project));
  }
  for (const group of collectionGroups)
    for (const [section] of group.collections) expect(counts.get(section)).toBe(10);
  expect(numbers.sort((a, b) => a - b)).toEqual(Array.from({ length: 300 }, (_, i) => i + 1));
  expect(names.size).toBe(300);
  expect(designs.size).toBe(300);
});

test("clip-in options survive suppression and JSON, then reset on deletion", () => {
  const project = initialProject();
  const box = project.presets.box;
  const clip = { label: true, labelStyle: "clip", labelHooks: "right", labelSupport: "center", labelClearance: 0.3 };
  Object.assign(box, clip);
  Object.assign(box, boxFeatureChange(box, "box", "label", "toggle"));
  expect(box.labelHooks).toBeUndefined();
  const saved = parseModel(JSON.stringify(modelFile("Clips", project))).project.presets.box;
  Object.assign(saved, boxFeatureChange(saved, "box", "label", "toggle"));
  expect(saved).toMatchObject(clip);
  Object.assign(saved, boxFeatureChange(saved, "box", "label", "delete"));
  expect(saved.labelSupport).toBeUndefined();
  expect(saved.labelHooks).toBeUndefined();
});
