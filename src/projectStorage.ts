import {
  parseHistory,
  serializeHistory,
  startHistory,
  type ChangeHistory,
} from "./history";
import { initialProject, titles, type Project } from "./model";

function isProject(value: Project | undefined): boolean {
  return (
    !!value &&
    Object.hasOwn(titles, value.mode) &&
    !!value.presets?.grid &&
    !!value.presets.box &&
    !!value.presets.custom &&
    Array.isArray(value.steps)
  );
}

const fallbackKey = "gridform.history.pending.v1";
let pending: ChangeHistory<Project> | null = null;

function isHistory(
  saved: ChangeHistory<Project> | null | undefined,
): saved is ChangeHistory<Project> {
  return (
    !!saved &&
    Number.isInteger(saved.index) &&
    !!saved.entries?.[saved.index] &&
    saved.entries.every(
      (e) => typeof e.label === "string" && isProject(e.value),
    )
  );
}

// A reload can interrupt an asynchronous IndexedDB write. Keep the latest
// revision synchronously on page exit if its transaction is still pending.
window.addEventListener("pagehide", () => {
  if (pending) {
    try {
      localStorage.setItem(fallbackKey, serializeHistory(pending));
    } catch {}
  }
});

// IndexedDB's structured clone preserves the shared, immutable parts of revisions.
let database: IDBDatabase | undefined;
export async function loadProjectHistory(): Promise<ChangeHistory<Project>> {
  try {
    database = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("gridform", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("project");
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
  } catch {}
  try {
    const fallback = parseHistory(localStorage.getItem(fallbackKey) || "null");
    if (isHistory(fallback)) return fallback;
  } catch {}
  try {
    const saved = await new Promise<ChangeHistory<Project> | undefined>(
      (resolve, reject) => {
        const read = database!
          .transaction("project")
          .objectStore("project")
          .get("history");
        read.onsuccess = () => resolve(read.result);
        read.onerror = () => reject(read.error);
      },
    );
    if (isHistory(saved)) return saved;
  } catch {}
  try {
    const saved = JSON.parse(
      localStorage.getItem("gridform.project.v1") || "null",
    );
    if (isProject(saved)) return startHistory("Saved project", saved);
  } catch {}
  return startHistory("New project", initialProject());
}

export async function saveProjectHistory(
  history: ChangeHistory<Project>,
): Promise<void> {
  pending = history;
  try {
    await new Promise<void>((resolve, reject) => {
      if (!database) throw Error("History storage unavailable");
      const tx = database.transaction("project", "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      tx.objectStore("project").put(history, "history");
      tx.commit();
    });
    if (pending === history) {
      pending = null;
      try {
        localStorage.removeItem(fallbackKey);
      } catch {}
    }
  } catch (error) {
    if (pending !== history) return;
    localStorage.setItem(fallbackKey, serializeHistory(history));
    pending = null;
  }
}
