export type Revision<T> = { label: string; value: T };
export type ChangeHistory<T> = { entries: Revision<T>[]; index: number };

export function startHistory<T>(label: string, value: T): ChangeHistory<T> {
  return { entries: [{ label, value }], index: 0 };
}

export function recordChanges<T>(
  history: ChangeHistory<T>,
  changes: Revision<T>[],
): ChangeHistory<T> {
  let previous = history.entries[history.index].value;
  const added = changes.filter(({ value }) => {
    if (
      previous === value ||
      JSON.stringify(previous) === JSON.stringify(value)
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
      "textarea, [contenteditable=true], input:not([type=checkbox]):not([type=radio]):not([type=button])",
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
