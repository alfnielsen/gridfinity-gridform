import { parseHistory, serializeHistory, startHistory, type ChangeHistory } from "./history";
import { initialProject, titles, uid, type Project } from "./model";
import { modelFile } from "./modelFile";

type History = ChangeHistory<Project>;
export type Model = { id: string; name: string; history: History; blank?: boolean };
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

export function savedModels() {
  const models: { id: string; name: string }[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(prefix)) continue;
    try {
      const { name } = JSON.parse(localStorage.getItem(key)!);
      if (typeof name === "string" && name.trim())
        models.push({ id: key.slice(prefix.length), name });
    } catch { /* An unreadable record should not hide the rest of the library. */ }
  }
  return models.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

export function uniqueName(name: string, except?: string) {
  // Keep the editor and JSON exchange available without browser storage.
  let models;
  try { models = savedModels(); } catch { return name; }
  const names = new Set(models.filter(m => m.id !== except).map(m => m.name));
  let candidate = name;
  for (let i = 2; names.has(candidate); i++) candidate = name + " (" + i + ")";
  return candidate;
}

export function newModel(name = "Untitled model", project?: Project): Model {
  return {
    id: uid(), name: uniqueName(name), blank: !project,
    history: startHistory(project ? "Imported model" : "New model", project ?? initialProject()),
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
  const { name, project } = record;
  const history = await readHistory(id);
  // A reload can interrupt the async history write after the snapshot was saved.
  if (history && (!project || JSON.stringify(history.entries[history.index].value) === JSON.stringify(project)))
    return { id, name, history };
  if (!isProject(project)) throw Error("Model data unavailable.");
  return { id, name, history: startHistory("Saved model", project) };
}

export async function loadWorkspace(): Promise<Model> {
  try {
    database = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("gridform", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("project");
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
  } catch {}
  try {
    const active = localStorage.getItem(activeKey);
    if (active && localStorage.getItem(prefix + active)) return await openModel(active);
    const models = savedModels();
    if (models.length) return await openModel(models[0].id);
    if (active === "") return newModel();
    // Reuse the old single-project history key, including any interrupted save.
    const history = await readHistory(legacyId);
    if (history) return { id: legacyId, name: "My model", history };
    const saved = JSON.parse(localStorage.getItem(legacyProject) || "null");
    if (isProject(saved))
      return { id: legacyId, name: "My model", history: startHistory("Saved project", saved) };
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

export async function saveModel({ id, name, history }: Model) {
  const project = history.entries[history.index].value;
  try {
    localStorage.setItem(prefix + id, JSON.stringify(modelFile(name, project)));
  } catch (error) {
    // Large embedded photos may exceed localStorage. Keep a small library
    // entry and use the full revision in IndexedDB for these models.
    if (!database) throw error;
    localStorage.setItem(prefix + id, JSON.stringify({ name }));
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
