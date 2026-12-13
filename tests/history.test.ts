import { expect, test } from "bun:test";
import {
  deleteShortcut,
  startHistory,
  recordChanges,
  restoreRevision,
} from "../src/history";

test("undo and redo can traverse every change, including the first after 60 edits", () => {
  const history = recordChanges(
    startHistory("Start", 0),
    Array.from({ length: 100 }, (_, i) => ({
      label: "Change " + i,
      value: i + 1,
    })),
  );
  const start = restoreRevision(history, -1);
  expect(start.entries[start.index].value).toBe(0);
  expect(restoreRevision(start, 500).index).toBe(100);
});
test("no-op edits preserve redo and a real edit branches from the selected revision", () => {
  const start = startHistory("Start", { size: 1 });
  const first = recordChanges(start, [
    { label: "Bigger", value: { size: 2 } },
    { label: "Bigger again", value: { size: 3 } },
  ]);
  const back = restoreRevision(first, 1);
  expect(recordChanges(back, [{ label: "Same", value: { size: 2 } }])).toBe(
    back,
  );
  const next = recordChanges(back, [
    { label: "Reduce", value: { size: 1 } },
    { label: "Set", value: { size: 4 } },
  ]);
  expect(next.entries.map((e) => e.label)).toEqual([
    "Start",
    "Bigger",
    "Reduce",
    "Set",
  ]);
  expect(first.entries.at(-1)?.value.size).toBe(3);
  expect(next.index).toBe(3);
});

test("only plain Delete and Backspace trigger a single selection deletion", () => {
  for (const key of ["Delete", "Backspace"]) {
    const event = { key, target: null } as KeyboardEvent;
    expect(deleteShortcut(event)).toBe(true);
    for (const flag of [
      "repeat",
      "isComposing",
      "defaultPrevented",
      "metaKey",
      "ctrlKey",
      "altKey",
      "shiftKey",
    ])
      expect(deleteShortcut({ ...event, [flag]: true })).toBe(false);
  }
  expect(deleteShortcut({ key: "Enter" } as KeyboardEvent)).toBe(false);
});
