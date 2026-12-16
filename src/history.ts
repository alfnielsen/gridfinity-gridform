export type Revision<T> = { label: string; value: T };
export type ChangeHistory<T> = { entries: Revision<T>[]; index: number };

export function startHistory<T>(label: string, value: T): ChangeHistory<T> {
  return { entries: [{ label, value }], index: 0 };
}

// IndexedDB shares immutable image and geometry sources. For JSON, keep the first copy
// in the backup and use its index for repeats. Comparisons only need indices.
function sourceReferences(mode: "backup" | "compare") {
  const sources = new Map<string, number>();
  return (key: string, value: unknown) => {
    if ((key !== "dataUrl" && key !== "geometryData") || typeof value !== "string") return value;
    const index = sources.get(value);
    if (index !== undefined) return index;
    const next = sources.size;
    sources.set(value, next);
    return mode === "backup" ? value : next;
  };
}

export function serializeHistory<T>(history: ChangeHistory<T>) {
  return JSON.stringify(history, sourceReferences("backup"));
}

export function parseHistory(json: string) {
  const sources: string[] = [];
  return JSON.parse(json, (key, value) => {
    if (key !== "dataUrl" && key !== "geometryData") return value;
    if (typeof value === "number") return sources[value];
    if (typeof value === "string") sources.push(value);
    return value;
  });
}

export function recordChanges<T>(
  history: ChangeHistory<T>,
  changes: Revision<T>[],
): ChangeHistory<T> {
  let previous = history.entries[history.index].value;
  const compare = sourceReferences("compare");
  const added = changes.filter(({ value }) => {
    if (
      previous === value ||
      JSON.stringify(previous, compare) === JSON.stringify(value, compare)
    )
      return false;
    previous = value;
    return true;
  });
  if (!added.length) return history;
  const entries = history.entries.slice(0, history.index + 1).concat(added);
  return { entries, index: entries.length - 1 };
}

export function restoreRevision<T>(history: ChangeHistory<T>, target: number) {
  const index = Math.max(0, Math.min(history.entries.length - 1, target));
  return index === history.index ? history : { ...history, index };
}

export function historyShortcut(event: KeyboardEvent) {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    !(event.metaKey || event.ctrlKey)
  )
    return 0;
  // Leave native text editing in charge until the field is committed.
  if (
    event.target instanceof HTMLElement &&
    event.target.matches(
      "textarea, [contenteditable=true], input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=range])",
    )
  )
    return 0;
  const key = event.key.toLowerCase();
  if (key === "z") return event.shiftKey ? 1 : -1;
  return key === "y" && event.ctrlKey && !event.shiftKey ? 1 : 0;
}

// Both the workbench and the sketch editor use this shortcut. Leave key
// repeats, text editing, and local navigation inside popovers to the browser.
export function deleteShortcut(event: KeyboardEvent) {
  if (
    (event.key !== "Delete" && event.key !== "Backspace") ||
    event.defaultPrevented ||
    event.isComposing ||
    event.repeat ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  )
    return false;
  const target = event.target;
  return !(
    target &&
    target instanceof Element &&
    ((target instanceof HTMLElement && target.isContentEditable) ||
      target.closest(
        'input, textarea, select, [role="textbox"], [role="slider"], [role="menu"], [role="dialog"], dialog, .history-panel, [aria-haspopup="menu"], [aria-expanded="true"]',
      ))
  );
}
