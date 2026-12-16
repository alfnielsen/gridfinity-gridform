import { parseHistory, serializeHistory, startHistory, type ChangeHistory } from "./history";
import { initialProject, titles, uid, type Mode, type Project } from "./model";
import { parseModel } from "./importModel";
import { modelFile } from "./modelFile";
import { normalizeTags } from "./modelTags";
import { dimensions } from "./templateInfo";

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
const prefix = "gridform.model.v1.";
const activeKey = "gridform.active.v1";
const legacyProject = "gridform.project.v1";
const legacyId = "history";
const backupKey = (id: string) =>
  "gridform.history.pending.v1" + (id === legacyId ? "" : "." + id);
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
};

function storedTags(tags: unknown) {
  return Array.isArray(tags) ? normalizeTags(tags.filter(tag => typeof tag === "string")) : [];
}

function storedDimensions(value?: LibraryEntry["dimensions"]) {
  if (value && Number.isInteger(value.cols) && Number.isInteger(value.rows) && typeof value.size === "string")
    return value;
}

function libraryEntries() {
  const models: LibraryEntry[] = [];
  const active = localStorage.getItem(activeKey);
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(prefix)) continue;
    try {
      const { name, tags, timestamp, lastUsed, project, mode, dimensions: savedSize } = JSON.parse(localStorage.getItem(key)!);
      const id = key.slice(prefix.length);
      if (typeof name !== "string" || !name.trim()) continue;
      const snapshot = isProject(project) ? project : undefined;
      models.push({
        id, name, tags: storedTags(tags), timestamp, project: snapshot,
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
  return libraryEntries().sort(byName).map(({ id, name }) => ({ id, name }));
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

async function readHistory(id: string): Promise<History | undefined> {
  if (pending.has(id)) return pending.get(id);
  try {
    const backup = parseHistory(localStorage.getItem(backupKey(id)) || "null");
    if (isHistory(backup)) return backup;
  } catch {}
  if (!database) return;
  try {
    const saved = await new Promise<History>((resolve, reject) => {
      const read = database!.transaction("project").objectStore("project").get(id);
      read.onsuccess = () => resolve(read.result);
      read.onerror = () => reject(read.error);
    });
    if (isHistory(saved)) return saved;
  } catch {}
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
    database = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("gridform", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("project");
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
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
      else store.delete(id);
    });
    if (pending.get(id) === history) localStorage.removeItem(backupKey(id));
  } catch {
    if (history && pending.get(id) === history)
      localStorage.setItem(backupKey(id), serializeHistory(history));
  } finally {
    if (pending.get(id) === history) pending.delete(id);
  }
}

export async function saveModel({ id, name, tags, history, autoName, timestamp }: Model) {
  const project = history.entries[history.index].value;
  // Opening a saved model also autosaves it. Track use separately from creation.
  const usage = { autoName, timestamp, lastUsed: performance.timeOrigin + performance.now() };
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
