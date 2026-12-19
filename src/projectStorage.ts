import type { LayoutWorkspace } from "./layoutPlacement";
import { parseHistory, serializeHistory, startHistory, type ChangeHistory } from "./history";
import { initialProject, titles, uid, type Mode, type Project } from "./model";
import { parseModel, validateModel } from "./importModel";
import { modelFile } from "./modelFile";
import { normalizeTags } from "./modelTags";
import { dimensions, previewKey } from "./templateInfo";

type History = ChangeHistory<Project>;
export type Model = {
  id: string;
  name: string;
  tags: string[];
  timestamp?: string;
  history: History;
  blank?: boolean;
  autoName?: boolean;
};
const legacyId = "history";
function storageKeys(name: string) {
  return {
    name,
    prefix: name + ".model.v1.",
    activeKey: name + ".active.v1",
    legacyProject: name + ".project.v1",
    backupKey: (id: string) => name + ".history.pending.v1" + (id === legacyId ? "" : "." + id),
  };
}
const local = storageKeys("gridform");
// Only read the retired site's storage so its designs can be recovered as copies.
const archive = storageKeys("gridform.preview");
const { prefix, activeKey, legacyProject, backupKey } = local;
let database: IDBDatabase | undefined;
const pending = new Map<string, History>();

function isProject(value: Project | undefined): value is Project {
  return !!value && Object.hasOwn(titles, value.mode) && !!value.presets?.grid &&
    !!value.presets.box && !!value.presets.custom && Array.isArray(value.steps);
}

function isHistory(saved: History | undefined): saved is History {
  return !!saved && Number.isInteger(saved.index) && Array.isArray(saved.entries) &&
    !!saved.entries[saved.index] && saved.entries.every(
      (e) => typeof e.label === "string" && isProject(e.value),
    );
}

export type LibraryEntry = Pick<Model, "id" | "name" | "timestamp" | "tags"> & {
  lastUsed: number;
  project?: Project;
  mode?: Mode;
  dimensions?: ReturnType<typeof dimensions>;
  thumbnailKey?: string;
};

function storedTags(tags: unknown) {
  return Array.isArray(tags) ? normalizeTags(tags.filter(tag => typeof tag === "string")) : [];
}

function storedDimensions(value?: LibraryEntry["dimensions"]) {
  if (value && Number.isInteger(value.cols) && Number.isInteger(value.rows) && typeof value.size === "string")
    return value;
}

function libraryEntries({ prefix, activeKey } = local) {
  const models: LibraryEntry[] = [];
  const active = localStorage.getItem(activeKey);
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(prefix)) continue;
    try {
      const { name, tags, timestamp, lastUsed, project, mode, dimensions: savedSize, thumbnailKey } = JSON.parse(localStorage.getItem(key)!);
      const id = key.slice(prefix.length);
      if (typeof name !== "string" || !name.trim()) continue;
      const snapshot = isProject(project) ? project : undefined;
      models.push({
        id, name, tags: storedTags(tags), timestamp, project: snapshot,
        thumbnailKey: typeof thumbnailKey === "string" ? thumbnailKey : undefined,
        mode: snapshot?.mode ?? (Object.hasOwn(titles, mode) ? mode : undefined),
        dimensions: snapshot ? dimensions(snapshot) : storedDimensions(savedSize),
        lastUsed: lastUsed ?? (id === active ? 1 : 0),
      });
    } catch { /* An unreadable record should not hide the rest of the library. */ }
  }
  return models;
}

function byName(a: LibraryEntry, b: LibraryEntry) {
  return a.name.localeCompare(b.name, undefined, { numeric: true });
}

export function savedModels() {
  return libraryEntries().sort(byName).map(({ id, name, thumbnailKey }) => ({ id, name, thumbnailKey }));
}

export function archivedModels() {
  return libraryEntries(archive).sort(byName);
}

export async function libraryModels() {
  const entries = libraryEntries().sort(byName);
  // Older large models can lack a snapshot and filter metadata in localStorage.
  for (const entry of entries) {
    if (entry.mode && entry.dimensions) continue;
    const history = await readHistory(entry.id);
    if (history) {
      const project = history.entries[history.index].value;
      entry.mode = project.mode;
      entry.dimensions = dimensions(project);
    }
  }
  return entries;
}

export function recentModels() {
  return libraryEntries().sort((a, b) => b.lastUsed - a.lastUsed).slice(0, 10);
}

function takenNames(except?: string) {
  // Keep the editor and JSON exchange available without browser storage.
  try {
    return new Set(savedModels().filter(m => m.id !== except).map(m => m.name));
  } catch {
    return new Set<string>();
  }
}

export function uniqueName(name: string, except?: string) {
  const names = takenNames(except);
  let candidate = name;
  for (let i = 2; names.has(candidate); i++) candidate = name + " (" + i + ")";
  return candidate;
}

function nextName(mode: Mode, names: Set<string>) {
  const base = { grid: "Base Grid", box: "Box", custom: "Cut-out" }[mode];
  let number = 1;
  while (names.has(base + " " + number)) number++;
  return base + " " + number;
}

export function defaultModelName(mode: Mode, except?: string) {
  return nextName(mode, takenNames(except));
}

export function newModel(name?: string, project = initialProject(), timestamp = new Date().toISOString(), tags?: string[]): Model {
  return {
    id: uid(), timestamp, name: name ? uniqueName(name) : defaultModelName(project.mode),
    tags: normalizeTags(tags), blank: !name, autoName: !name,
    history: startHistory(name ? "Imported model" : "New model", project),
  };
}

export async function importModel(file: File) {
  const { name, project, timestamp, tags } = parseModel(await file.text());
  return newModel(name, project, timestamp, tags);
}

export function copyModel(name: string, history: History, tags?: string[]): Model {
  const project = history.entries[history.index].value;
  const trimmed = name.trim();
  if (!trimmed) throw Error("Enter a name for the copy.");
  const names = takenNames();
  if (names.has(trimmed)) throw Error("That name is already in use. Choose another name.");
  return {
    id: uid(), name: trimmed, tags: normalizeTags(tags), timestamp: new Date().toISOString(),
    autoName: trimmed === nextName(project.mode, names),
    history: startHistory("Saved copy", structuredClone(project)),
  };
}

function openDatabase(keys: typeof local) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open(keys.name, 1);
    open.onupgradeneeded = () => {
      if (keys === local) open.result.createObjectStore("project");
      else open.transaction!.abort();
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}

async function readHistory(id: string, keys = local): Promise<History | undefined> {
  if (keys === local && pending.has(id)) return pending.get(id);
  try {
    const backup = parseHistory(localStorage.getItem(keys.backupKey(id)) || "null");
    if (isHistory(backup)) return backup;
  } catch {}
  let db: IDBDatabase | undefined;
  try {
    db = keys === archive ? await openDatabase(archive) : database;
    if (!db) return;
    const read = db.transaction("project").objectStore("project").get(id);
    const saved = await new Promise<History>((resolve, reject) => {
      read.onsuccess = () => resolve(read.result);
      read.onerror = () => reject(read.error);
    });
    if (isHistory(saved)) return saved;
  } catch {
    return;
  } finally {
    if (keys === archive) db?.close();
  }
}

// Import only the current revision. Never return an editable model with the source ID.
export async function recoverModel(id: string): Promise<Model> {
  const record = JSON.parse(localStorage.getItem(archive.prefix + id) || "null");
  if (!record) throw Error("This model is no longer available.");
  let file = record;
  if (!record.project) {
    const history = await readHistory(id, archive);
    if (!history) throw Error("Could not read the archived model.");
    file = modelFile(record.name, history.entries[history.index].value, record.timestamp, record.tags);
  }
  try {
    const { name, project, timestamp, tags } = validateModel(file);
    return newModel(name, project, timestamp, tags);
  } catch {
    throw Error("Could not open this archived model. The original is unchanged.");
  }
}

export async function openModel(id: string): Promise<Model> {
  const record = JSON.parse(localStorage.getItem(prefix + id) || "null");
  if (typeof record?.name !== "string") throw Error("Model unavailable.");
  const { name, project, timestamp } = record;
  const tags = storedTags(record.tags);
  const autoName = record.autoName === true;
  const history = await readHistory(id);
  // A reload can interrupt the async history write after the snapshot was saved.
  if (history && (!project || JSON.stringify(history.entries[history.index].value) === JSON.stringify(project)))
    return { id, name, tags, timestamp, history, autoName };
  if (!isProject(project)) throw Error("Model data unavailable.");
  return { id, name, tags, timestamp, history: startHistory("Saved model", project), autoName };
}

export async function initializeLibrary() {
  try {
    database = await openDatabase(local);
  } catch {}
  try {
    if (localStorage.getItem(activeKey) !== null || savedModels().length) return;
    // Migrate the original single project before the library lists its models.
    const history = await readHistory(legacyId);
    if (history) return await saveModel({ id: legacyId, name: "My model", tags: [], history });
    const saved = JSON.parse(localStorage.getItem(legacyProject) || "null");
    if (isProject(saved))
      await saveModel({ id: legacyId, name: "My model", tags: [], history: startHistory("Saved project", saved) });
  } catch { /* The templates are available even if local storage is disabled. */ }
}

export async function loadWorkspace(): Promise<Model> {
  await initializeLibrary();
  try {
    const recent = recentModels()[0];
    if (recent) return await openModel(recent.id);
  } catch {}
  return newModel();
}

// Keep shared immutable image sources across revisions in IndexedDB. A
// synchronous per-model backup covers interrupted or unavailable transactions.
if (typeof window !== "undefined") window.addEventListener("pagehide", () => {
  for (const [id, history] of pending) {
    try { localStorage.setItem(backupKey(id), serializeHistory(history)); } catch {}
  }
});

// Array keys keep images separate from string history IDs in existing databases.
// The geometry may finish building after autosave, so only show matching images.
export function saveThumbnail(id: string, key: string, src: string) {
  try {
    database?.transaction("project", "readwrite").objectStore("project")
      .put({ key, src }, ["thumbnail", id]);
  } catch { /* An optional image must never prevent a model save. */ }
}

export async function loadThumbnail(id: string, key: string) {
  try {
    if (!database) return;
    const request = database.transaction("project").objectStore("project").get(["thumbnail", id]);
    return await new Promise<string | undefined>((resolve) => {
      request.onsuccess = () => {
        const image = request.result;
        resolve(image?.key === key && /^data:image\/(webp|png);base64,/.test(image.src) ? image.src : undefined);
      };
      request.onerror = () => resolve(undefined);
    });
  } catch { return; }
}

async function writeHistory(id: string, history?: History) {
  if (history) pending.set(id, history);
  else pending.delete(id);
  try {
    await new Promise<void>((resolve, reject) => {
      if (!database) return reject(Error("History storage unavailable"));
      const tx = database.transaction("project", "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      const store = tx.objectStore("project");
      if (history) store.put(history, id);
      else {
        store.delete(id);
        store.delete(["thumbnail", id]);
      }
    });
    if (pending.get(id) === history) localStorage.removeItem(backupKey(id));
  } catch {
    if (history && pending.get(id) === history)
      localStorage.setItem(backupKey(id), serializeHistory(history));
  } finally {
    if (pending.get(id) === history) pending.delete(id);
  }
}

export async function saveModel({ id, name, tags, history, autoName, timestamp }: Model, thumbnailKey?: string) {
  const project = history.entries[history.index].value;
  // Opening a saved model also autosaves it. Track use separately from creation.
  const usage = { autoName, timestamp, thumbnailKey: thumbnailKey ?? previewKey(project), lastUsed: performance.timeOrigin + performance.now() };
  try {
    // Keep an unknown creation date unknown on pre-timestamp local models.
    localStorage.setItem(prefix + id, JSON.stringify({ ...modelFile(name, project, timestamp, tags), ...usage }));
  } catch (error) {
    // Large embedded photos may exceed localStorage. Keep a small library
    // entry and use the full revision in IndexedDB for these models.
    if (!database) throw error;
    localStorage.setItem(prefix + id, JSON.stringify({
      name, tags, mode: project.mode, dimensions: dimensions(project), ...usage,
    }));
  }
  localStorage.setItem(activeKey, id);
  await writeHistory(id, history);
}

export async function deleteModel(id: string) {
  localStorage.removeItem(prefix + id);
  localStorage.removeItem(backupKey(id));
  if (id === legacyId) localStorage.removeItem(legacyProject);
  // An empty active key distinguishes an emptied library from a first upgrade.
  if (localStorage.getItem(activeKey) === id) localStorage.setItem(activeKey, "");
  await writeHistory(id);
}

// An array key keeps layout snapshots separate from model histories and
// thumbnails. Large custom designs can include embedded sketch images.
const layoutsKey = ["layouts", 1];
const fallbackKey = "gridform.layouts.v1";

export async function readLayouts(): Promise<LayoutWorkspace | undefined> {
  const json = localStorage.getItem(fallbackKey);
  if (json) return JSON.parse(json);
  if (!database) return;
  const request = database.transaction("project").objectStore("project").get(layoutsKey);
  return new Promise<LayoutWorkspace | undefined>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function writeLayouts(value: LayoutWorkspace) {
  try {
    if (!database) throw Error("Storage unavailable");
    const tx = database.transaction("project", "readwrite");
    tx.objectStore("project").put(value, layoutsKey);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    localStorage.removeItem(fallbackKey);
  } catch {
    localStorage.setItem(fallbackKey, JSON.stringify(value));
  }
}
