import { useEffect, useRef, useState } from "react";
import { Check, History, Redo2, Undo2 } from "lucide-react";
import type { ChangeHistory } from "./history";

export function HistoryControls<T>({
  history,
  disabled = false,
  onRestore,
}: {
  history: ChangeHistory<T>;
  disabled?: boolean;
  onRestore: (index: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const { index, entries } = history;
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open]);
  function jump(i: number) {
    onRestore(i);
    setOpen(false);
  }
  return (
    <div className="history-buttons" ref={root}>
      <button
        aria-label="Undo"
        title={index ? "Undo " + entries[index].label : "Undo"}
        disabled={disabled || !index}
        onClick={() => jump(index - 1)}
      >
        <Undo2 />
      </button>
      <button
        aria-label="Redo"
        title={entries[index + 1] ? "Redo " + entries[index + 1].label : "Redo"}
        disabled={disabled || index === entries.length - 1}
        onClick={() => jump(index + 1)}
      >
        <Redo2 />
      </button>
      <button
        disabled={disabled}
        ref={trigger}
        title="Change history"
        aria-label="Change history"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <History />
      </button>
      {open && !disabled && (
        <section className="history-panel" aria-label="Change history">
          <h3>Change history</h3>
          <div className="history-list">
            {entries
              .map((entry, i) => (
                <button
                  key={i}
                  className={i > index ? "redo-entry" : ""}
                  aria-current={i === index ? "step" : undefined}
                  onClick={() => {
                    jump(i);
                    trigger.current?.focus();
                  }}
                >
                  <span>{entry.label}</span>
                  {i === index && <Check size={14} />}
                </button>
              ))
              .reverse()}
          </div>
        </section>
      )}
    </div>
  );
}
