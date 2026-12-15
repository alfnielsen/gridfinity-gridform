import {
  cloneElement,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { CircleHelp } from "lucide-react";
import { pocketHelp, PocketExamples, type PocketTopic } from "./pocket";
import { solidHelp } from "./solid";
import { boxHelp } from "./box";
import { gridHelp } from "./grid";
import { sketchHelp } from "./sketch";

export const topics = { ...pocketHelp, ...solidHelp, ...boxHelp, ...gridHelp, ...sketchHelp };
export type Topic = keyof typeof topics;

type HelpProps = { topic: Topic; direction?: number; label?: string };

export function HelpContent({ topic, direction = 0, label }: HelpProps) {
  const [title, description, diagram] = topics[topic];
  return (
    <>
      <strong>{label ?? title}</strong>
      {topic in pocketHelp ? <PocketExamples topic={topic as PocketTopic} direction={direction} /> : diagram}
      <p>{description}</p>
    </>
  );
}

type Active = { id: string; pinned: boolean };
const HelpContext = createContext<{
  active?: Active;
  setActive: React.Dispatch<React.SetStateAction<Active | undefined>>;
}>({ setActive: () => {} });

// Keep only one diagram open, even when moving between different editors.
export function HelpProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<Active>();
  return <HelpContext.Provider value={{ active, setActive }}>{children}</HelpContext.Provider>;
}

export function Help({ topic, direction, label }: HelpProps) {
  const id = useId();
  const { active, setActive } = useContext(HelpContext);
  const open = active?.id === id;
  const anchor = useRef<HTMLButtonElement>(null);
  const timer = useRef<number>(undefined);
  const cancelHide = () => window.clearTimeout(timer.current);
  const dismiss = useCallback(() => {
    setActive((current) => (current?.id === id ? undefined : current));
  }, [id, setActive]);
  useEffect(() => {
    if (!open) return;
    return () => {
      cancelHide();
      dismiss();
    };
  }, [open, dismiss]);
  return (
    <span
      className="field-hint"
      onPointerEnter={cancelHide}
      onPointerLeave={() => {
        if (open && !active.pinned && !anchor.current?.matches(":focus-visible"))
          timer.current = window.setTimeout(dismiss, 250);
      }}
    >
      <button
        type="button"
        ref={anchor}
        aria-label={(label ?? topics[topic][0]) + " help"}
        aria-describedby={open ? id : undefined}
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse" && !active?.pinned) setActive({ id, pinned: false });
        }}
        onFocus={(e) => {
          if (e.currentTarget.matches(":focus-visible")) setActive({ id, pinned: false });
        }}
        onBlur={dismiss}
        onClick={() => (open && active.pinned ? dismiss() : setActive({ id, pinned: true }))}
      >
        <CircleHelp size={15} aria-hidden="true" />
      </button>
      {open && anchor.current && (
        <Panel id={id} anchor={anchor.current} dismiss={dismiss}>
          <HelpContent topic={topic} direction={direction} label={label} />
        </Panel>
      )}
    </span>
  );
}

function Panel({
  id,
  anchor,
  children,
  dismiss,
}: {
  id: string;
  anchor: HTMLButtonElement;
  children: ReactNode;
  dismiss: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = panel.current!;
    const position = () => {
      const rect = anchor.getBoundingClientRect();
      const track = anchor.closest(".timeline-track, .vectors, .inspector-scroll")?.getBoundingClientRect();
      if (rect.bottom < Math.max(0, track?.top ?? 0) || rect.top > Math.min(innerHeight, track?.bottom ?? innerHeight))
        return dismiss();
      const row = anchor.closest(".panel-section, .vectors, .model-panel, form") ?? anchor;
      const bounds = row.getBoundingClientRect();
      const right = bounds.right + 8;
      const left = bounds.left - el.offsetWidth - 8;
      const beside = right + el.offsetWidth <= innerWidth - 8 ? right : left >= 8 ? left : null;
      const above = rect.top - el.offsetHeight - 8;
      const top =
        beside !== null ? rect.top + (rect.height - el.offsetHeight) / 2 : above >= 8 ? above : rect.bottom + 8;
      el.style.left = (beside ?? (innerWidth - el.offsetWidth) / 2) + "px";
      el.style.top = Math.max(8, Math.min(top, innerHeight - el.offsetHeight - 8)) + "px";
    };
    position();
    const outside = (e: Event) => {
      if (!el.contains(e.target as Node) && !anchor.contains(e.target as Node)) dismiss();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault(); // Keep a containing dialog open.
      e.stopPropagation();
      dismiss();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    window.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
      window.removeEventListener("keydown", escape, true);
    };
  }, [anchor, dismiss]);
  return createPortal(
    <div className="field-help" ref={panel} role="tooltip" id={id}>
      {children}
    </div>,
    anchor.closest("dialog") ?? document.body,
  );
}

// Keep the help button outside the label so opening it never toggles the setting.
export function Field({
  label,
  topic,
  direction,
  className = "number-field",
  children,
}: {
  label: string;
  topic: Topic;
  direction?: number;
  className?:
    | "number-field"
    | "number-field mirror-field"
    | "number-field label-copy"
    | "toggle-row"
    | "grid-check"
    | "generator-check"
    | "sketch-check"
    | "part-shape";
  children: ReactElement<{ id?: string }>;
}) {
  const id = useId();
  const control = cloneElement(children, { id });
  const toggle = className === "toggle-row";
  const check = className === "grid-check" || className === "generator-check" || className === "sketch-check";
  return (
    <div className={className}>
      {check && control}
      <span className="field-caption">
        <label htmlFor={id}>{label}</label>
        <Help topic={topic} direction={direction} label={label.replace(/ \([^)]*\)$/, "")} />
      </span>
      {!check && control}
      {toggle && <i />}
    </div>
  );
}
