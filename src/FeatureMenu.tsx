import { useLayoutEffect, useRef } from "react";
import {
  History,
  Focus,
  Scan,
  Layers3,
  ArrowUp,
  ArrowDown,
  Check,
  Copy,
  Eye,
  EyeOff,
  Pencil,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import { canMove, usesSketch, type FeatureAction } from "./featureActions";
import type { TimelineItem } from "./FeatureTimeline";

export type MenuAnchor = {
  id: string;
  trigger: HTMLElement;
  rename: boolean;
  point?: { x: number; y: number };
};

export function FeatureMenu({
  items,
  anchor,
  close,
  rename,
  rollback,
  view,
  viewing,
  select,
  act,
}: {
  items: TimelineItem[];
  anchor: MenuAnchor;
  close: () => void;
  rename: () => void;
  rollback?: (index: number) => void;
  view?: (item: TimelineItem, isolated: boolean | null) => void;
  viewing?: "focused" | "isolated";
  select: (item: TimelineItem) => void;
  act: (item: TimelineItem, action: FeatureAction) => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const index = items.findIndex((i) => i.id === anchor.id);
  const item = items[index];
  useLayoutEffect(() => {
    const el = panel.current;
    if (!el) return;
    const position = () => {
      if (anchor.point) {
        const { x, y } = anchor.point;
        const left =
          x + el.offsetWidth + 12 > innerWidth ? x - el.offsetWidth - 4 : x + 4;
        el.style.left =
          Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, left)) + "px";
        el.style.top =
          Math.max(8, Math.min(innerHeight - el.offsetHeight - 8, y)) + "px";
        return;
      }
      const rect = anchor.trigger.getBoundingClientRect();
      const left = rect.right + 8;
      el.style.left = Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, left)) + "px";
      el.style.top = Math.max(8, Math.min(innerHeight - el.offsetHeight - 8, rect.top)) + "px";
    };
    position();
    const input = el.querySelector("input");
    if (input) {
      input.focus();
      input.select();
    } else el.querySelector("button")?.focus({ preventScroll: true });
    const outside = (e: Event) => {
      if (
        !el.contains(e.target as Node) &&
        (anchor.point || !anchor.trigger.contains(e.target as Node))
      )
        close();
    };
    window.addEventListener("resize", position);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      window.removeEventListener("resize", position);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [anchor]);
  if (!item) return null;
  const dismiss = () => {
    close();
    anchor.trigger.focus({ preventScroll: true });
  };
  const run = (action: FeatureAction) => {
    dismiss();
    act(item, action);
  };
  const show = (isolated: boolean | null) => {
    dismiss();
    view?.(item, isolated);
  };
  const required = usesSketch(items, item.id);
  return (
    <div
      ref={panel}
      className="feature-menu"
      role={anchor.rename ? "dialog" : "menu"}
      aria-label={anchor.rename ? "Rename feature" : item.title + " actions"}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          dismiss();
        }
        if (
          anchor.rename ||
          !["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)
        )
          return;
        e.preventDefault();
        const buttons = Array.from(
          e.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled"),
        );
        const current = buttons.indexOf(
          document.activeElement as HTMLButtonElement,
        );
        buttons[
          e.key === "Home"
            ? 0
            : e.key === "End"
              ? buttons.length - 1
              : (current + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) %
                buttons.length
        ]?.focus();
      }}
    >
      {anchor.rename ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const name = new FormData(e.currentTarget).get("name") as string;
            run({ type: "rename", name });
          }}
        >
          <label>
            Feature name
            <input
              name="name"
              defaultValue={item.title}
              maxLength={48}
              autoComplete="off"
            />
          </label>
          <div>
            <button type="button" onClick={dismiss}>
              <X size={14} />
              Cancel
            </button>
            <button type="submit">
              <Check size={14} />
              Save
            </button>
          </div>
        </form>
      ) : (
        <>
          <strong>{item.title}</strong>
          <button
            role="menuitem"
            onClick={() => {
              dismiss();
              select(item);
            }}
          >
            <Settings2 />
            {item.step?.kind === "sketch" ? "Edit sketch" : "Edit"}
          </button>
          <button role="menuitem" onClick={rename}>
            <Pencil />
            Rename<kbd aria-hidden="true">F2</kbd>
          </button>
          {item.id !== "base" && (
            <>
              <hr />
              <button
                role="menuitem"
                disabled={!view}
                onClick={() => show(false)}
              >
                <Focus />
                Focus feature
              </button>
              {viewing !== "isolated" && (
                <button
                  role="menuitem"
                  disabled={!view}
                  onClick={() => show(true)}
                >
                  <Scan />
                  Isolate feature
                </button>
              )}
              {viewing && (
                <button role="menuitem" onClick={() => show(null)}>
                  <Layers3 />
                  Show all
                </button>
              )}
              <hr />
            </>
          )}
          {rollback && index < items.length - 1 && (
            <button
              role="menuitem"
              onClick={() => {
                dismiss();
                rollback(index);
              }}
            >
              <History />
              Roll back here
            </button>
          )}
          {item.id !== "base" && (
            <>
              <button
                role="menuitem"
                onClick={() => run({ type: "duplicate" })}
              >
                <Copy />
                Duplicate
              </button>
              <button role="menuitem" onClick={() => run({ type: "toggle" })}>
                {item.suppressed ? (
                  <>
                    <Eye />
                    Enable
                  </>
                ) : (
                  <>
                    <EyeOff />
                    Suppress
                  </>
                )}
              </button>
              <hr />
              {([-1, 1] as const).map((d) => (
                <button
                  key={d}
                  role="menuitem"
                  disabled={!canMove(items, index, index + d)}
                  onClick={() =>
                    run({ type: "move", target: items[index + d].id })
                  }
                >
                  {d === -1 ? (
                    <>
                      <ArrowUp />
                      Move earlier
                    </>
                  ) : (
                    <>
                      <ArrowDown />
                      Move later
                    </>
                  )}
                </button>
              ))}
              <hr />
              <button
                role="menuitem"
                className="remove"
                disabled={required}
                onClick={() => run({ type: "delete" })}
              >
                <Trash2 />
                Delete
              </button>
              {required && (
                <small>
                  {item.step?.kind==="sketch" ? "Remove or reassign this sketch’s operations first." : "Remove the dependent pattern first."}
                </small>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
