import { stockNames } from "./partStock";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import {
  Box,
  TriangleAlert,
  CircleAlert,
  Link2,
  SkipForward,
  GripHorizontal,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  CornerDownRight,
  DraftingCompass,
  Grid2X2,
  EllipsisVertical,
  EyeOff,
  Layers3,
  ListTree,
  Plus,
  Radius,
  SquareDashedBottom,
  X,
  type LucideIcon,
} from "lucide-react";
import { Move3D, Grid3X3 } from "lucide-react";
import { stepsFor, stepName, titles, type Project, type Step } from "./model";
import type { Inspection } from "./featureInspection";
import { type MenuAnchor } from "./FeatureMenu";
import { canMove, type FeatureAction } from "./featureActions";
import { boxTimelineItems } from "./BoxFeatureEditor";
import { gridTimelineItems } from "./GridFeatureEditor";

export type TimelineItem = {
  id: string;
  title: string;
  detail: string;
  icon: LucideIcon;
  step?: Step;
  suppressed?: boolean;
};

const stepIcons: Record<Step["kind"], LucideIcon> = {
  push: Move3D,
  pattern: Grid3X3,
  sketch: DraftingCompass,
  cut: SquareDashedBottom,
  extrude: Layers3,
  fillet: Radius,
  chamfer: CornerDownRight,
};

export function timelineItems(doc: Project, draft?: Step): TimelineItem[] {
  const { mode } = doc,
    steps = stepsFor(doc);
  const p = doc.presets[mode];
  const items: TimelineItem[] = [
    {
      id: "base",
      title: p.baseName || (doc.stock ? stockNames[doc.stock.kind] : titles[mode]),
      icon: mode === "grid" && !doc.stock ? Grid2X2 : Box,
      detail: doc.stock?.kind === "imported" ? "Placement" : doc.stock ? "Part dimensions" :
        p.cols +
        " × " +
        p.rows +
        (mode === "grid" ? " cells" : " · " + p.units + "U"),
    },
  ];
  items.push(
    ...(mode === "grid" ? gridTimelineItems(p) : boxTimelineItems(p, mode)),
  );
  {
    const operations =
      draft && !steps.some((s) => s.id === draft.id)
        ? [...steps, draft]
        : steps;
    const paused = new Set(
      operations.filter((s) => s.suppressed).map((s) => s.id),
    );
    operations.forEach((saved, i) => {
      const step = draft?.id === saved.id ? draft : saved;
      const blocked =
        ("sketch" in step && paused.has(step.sketch)) ||
        (step.kind === "pattern" && paused.has(step.source));
      if (blocked) paused.add(step.id);
      items.push({
        id: step.id,
        title: step.name || stepName(step.kind) + " " + (i + 1),
        suppressed: step.suppressed,
        icon: step.suppressed || blocked ? EyeOff : stepIcons[step.kind],
        step,
        detail: step.suppressed
          ? "Suppressed"
          : blocked
            ? step.kind === "pattern"
              ? "Source suppressed"
              : "Sketch suppressed"
            : i === steps.length
              ? "Draft"
              : step.kind === "sketch"
                ? step.entities.length +
                  (step.entities.length === 1 ? " vector" : " vectors")
                : step.kind === "pattern"
                  ? step.layout === "mirror"
                    ? "Mirror"
                    : step.count + " × " + step.layout
                  : ("depth" in step
                      ? step.depth
                      : "distance" in step
                        ? step.distance
                        : step.size) + " mm",
      });
    });
  }
  return items;
}

type Props = {
  items: TimelineItem[];
  footprint?: string;
  active: string;
  children?: ReactNode;
  collapsed?: boolean;
  onSelect: (item: TimelineItem) => void;
  menu?: MenuAnchor | null;
  onMenu?: (menu: MenuAnchor | null) => void;
  isolated?: string;
  onAdd?: () => void;
  onAction?: (item: TimelineItem, action: FeatureAction) => void;
  inspection?: Map<string, Inspection>;
  onHover?: (id: string | null) => void;
  pointed?: string;
  cursor?: number;
  onRoll?: (position: number) => void;
  locked: boolean;
  inert: boolean;
};

export function FeatureTimeline({
  items,
  footprint,
  active,
  children,
  collapsed,
  onSelect,
  menu,
  onMenu: setMenu,
  isolated,
  onAdd,
  onAction,
  inspection,
  onHover,
  pointed,
  cursor = items.length - 1,
  onRoll,
  locked,
  inert,
}: Props) {
  const rolling = cursor < items.length - 1;
  const marker = useRef<HTMLDivElement>(null);
  const scrub = useRef<{ start: number; moved: boolean } | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const [over, setOver] = useState<string | null>(null);
  const related = inspection?.get(pointed ?? over ?? active);
  const point = (id: string | null) => {
    setOver(id);
    onHover?.(id);
  };
  const track = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLDivElement>(null);
  // Scroll just the list, without moving the viewport on narrow screens.
  function reveal(target: HTMLElement | null) {
    const rail = track.current;
    if (!rail || !target) return;
    const box = target.getBoundingClientRect();
    const bounds = rail.getBoundingClientRect();
    if (box.top < bounds.top || box.height > bounds.height)
      rail.scrollTop += box.top - bounds.top - 8;
    else if (box.bottom > bounds.bottom)
      rail.scrollTop += box.bottom - bounds.bottom + 8;
  }
  useLayoutEffect(() => {
    if (pointed)
      reveal(
        track.current?.querySelector("[data-pointed] .timeline-row") ?? null,
      );
  }, [pointed]);
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const editable = !!onAction && !locked && !inert && !rolling;
  useLayoutEffect(() => {
    setDrag(null);
    point(null);
  }, [items, editable, cursor]);
  const position = items.findIndex((item) => item.id === active);
  useLayoutEffect(() => {
    if (scrub.current) return;
    reveal(
      document.activeElement === marker.current
        ? marker.current
        : current.current,
    );
  }, [active, position, collapsed, cursor, locked, scrubbing]);
  // The sketch editor loads lazily and fills its row after selection.
  useLayoutEffect(() => {
    const entry = current.current;
    if (!locked || !entry) return;
    const observer = new ResizeObserver(() => reveal(entry));
    observer.observe(entry);
    return () => observer.disconnect();
  }, [active, locked]);
  function scrollAtEdge(y: number) {
    const rail = track.current!;
    const bounds = rail.getBoundingClientRect();
    if (y < bounds.top + 24) rail.scrollTop -= 22;
    else if (y > bounds.bottom - 24) rail.scrollTop += 22;
  }
  return (
    <section className="timeline" aria-label="Feature timeline" inert={inert}>
      <div className="timeline-head">
        <div>
          <ListTree size={17} />
          <h3>Feature timeline</h3>
        </div>
        <span>
          {items.length} {items.length === 1 ? "feature" : "features"}
        </span>
      </div>
      <div
        ref={track}
        className="timeline-track"
        onScroll={() => {
          if (menu && !menu.point) setMenu?.(null);
        }}
      >
        {items.map((item, index) => {
          const info = inspection?.get(item.id);
          const problem = info?.error || info?.warnings[0];
          const linked =
            related?.uses.includes(item.id) ||
            related?.usedBy.includes(item.id);
          const message = [item.title, info?.error, ...(info?.warnings ?? [])];
          if (info?.uses.length)
            message.push(
              "Uses " +
                info.uses
                  .map((id) => items.find((x) => x.id === id)?.title)
                  .join(", "),
            );
          if (info?.usedBy.length)
            message.push(
              "Used by " +
                info.usedBy
                  .map((id) => items.find((x) => x.id === id)?.title)
                  .join(", "),
            );
          const selected = active === item.id;
          const expanded = selected && !collapsed && !scrubbing;
          const Icon = item.icon;
          const open = (trigger: HTMLElement, rename = false) =>
            setMenu?.({ id: item.id, trigger, rename });
          return (
            <div
              key={item.id}
              style={{ order: index * 2 }}
              data-pointed={pointed === item.id || undefined}
              data-hidden={(isolated && isolated !== item.id) || undefined}
              data-later={index > cursor || undefined}
              data-related={linked || undefined}
              data-issue={
                problem ? (info?.error ? "error" : "warning") : undefined
              }
              className="timeline-entry"
              ref={selected ? current : null}
              data-dragging={drag?.from === index || undefined}
              data-drop={
                drag?.to === index
                  ? drag.from < index
                    ? "after"
                    : "before"
                  : undefined
              }
              onDragOver={(e) => {
                if (!drag) return;
                scrollAtEdge(e.clientY);
                const to = canMove(items, drag.from, index) ? index : -1;
                if (to >= 0) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                }
                if (to !== drag.to) setDrag({ ...drag, to });
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (drag && canMove(items, drag.from, index))
                  onAction?.(items[drag.from], {
                    type: "move",
                    target: item.id,
                  });
                setDrag(null);
              }}
            >
              <div
                className="timeline-row"
                onPointerEnter={(e) => {
                  if (
                    !locked &&
                    !drag &&
                    !scrub.current &&
                    e.pointerType !== "touch"
                  )
                    point(index <= cursor ? item.id : null);
                }}
                onPointerDown={(e) => {
                  if (!locked && e.pointerType === "touch" && index <= cursor)
                    point(item.id);
                }}
                onPointerLeave={() => point(null)}
                onContextMenu={(e) => {
                  if (!editable) return;
                  e.preventDefault();
                  open(e.currentTarget.querySelector("button")!);
                }}
              >
                <button
                  className="timeline-node"
                  aria-expanded={expanded}
                  disabled={locked}
                  aria-current={selected ? "step" : undefined}
                  aria-keyshortcuts={
                    selected && editable && item.id !== "base"
                      ? "Delete Backspace"
                      : undefined
                  }
                  title={message.filter(Boolean).join("\n")}
                  onFocus={(e) => {
                    if (e.currentTarget.matches(":focus-visible"))
                      point(index <= cursor ? item.id : null);
                  }}
                  onBlur={() => point(null)}
                  draggable={editable && item.id !== "base"}
                  onDragStart={(e) => {
                    setMenu?.(null);
                    point(null);
                    e.dataTransfer.setData("text/plain", item.title);
                    e.dataTransfer.effectAllowed = "move";
                    setDrag({ from: index, to: -1 });
                  }}
                  onDragEnd={() => setDrag(null)}
                  onKeyDown={(e) => {
                    if (!editable) return;
                    if (
                      e.key === "F2" ||
                      e.key === "ContextMenu" ||
                      (e.shiftKey && e.key === "F10")
                    ) {
                      e.preventDefault();
                      open(e.currentTarget, e.key === "F2");
                    }
                    if (
                      e.altKey &&
                      [
                        "ArrowUp",
                        "ArrowDown",
                        "ArrowLeft",
                        "ArrowRight",
                      ].includes(e.key)
                    ) {
                      e.preventDefault();
                      const to =
                        index +
                        (e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 1);
                      if (canMove(items, index, to))
                        onAction?.(item, {
                          type: "move",
                          target: items[to].id,
                        });
                    }
                  }}
                  onClick={() => {
                    setMenu?.(null);
                    onSelect(item);
                  }}
                >
                  <span className="node-icon">
                    <Icon size={17} />
                    {problem ? (
                      <span className="timeline-indicator" aria-label={problem}>
                        {info?.error ? (
                          <CircleAlert size={12} />
                        ) : (
                          <TriangleAlert size={12} />
                        )}
                      </span>
                    ) : (
                      !!info?.uses.length && (
                        <span
                          className="timeline-indicator dependency"
                          aria-label="Has dependencies"
                        >
                          <Link2 size={11} />
                        </span>
                      )
                    )}
                  </span>
                  <span className="node-label">
                    <b>{item.title}</b>
                    {item.id === "base" && footprint ? (
                      <small className="base-size">
                        <span>{item.detail}</span>
                        <span>{footprint}</span>
                      </small>
                    ) : <small>{item.detail}</small>}
                  </span>
                  {expanded ? (
                    <ChevronDown size={16} />
                  ) : (
                    <ChevronRight size={16} />
                  )}
                </button>
                {onAction && (
                  <button
                    className="timeline-more"
                    aria-label={"Actions for " + item.title}
                    disabled={locked || rolling}
                    aria-haspopup="menu"
                    aria-expanded={!menu?.point && menu?.id === item.id}
                    onClick={(e) =>
                      !menu?.point && menu?.id === item.id
                        ? setMenu?.(null)
                        : open(e.currentTarget)
                    }
                  >
                    <EllipsisVertical size={15} />
                  </button>
                )}
              </div>
              {expanded && (
                <div className="timeline-properties">{children}</div>
              )}
            </div>
          );
        })}
        {onRoll && !locked && items.length > 1 && (
          <div
            className="timeline-cursor"
            ref={marker}
            style={{ order: cursor * 2 + 1 }}
            role="slider"
            aria-orientation="vertical"
            tabIndex={0}
            aria-label="Timeline rollback"
            aria-valuemin={1}
            aria-valuemax={items.length}
            aria-valuenow={cursor + 1}
            aria-valuetext={"Through " + items[cursor].title}
            title="Drag to preview earlier features, or use the arrow keys"
            onKeyDown={(e) => {
              const next = (
                {
                  ArrowUp: cursor - 1,
                  ArrowDown: cursor + 1,
                  ArrowLeft: cursor - 1,
                  ArrowRight: cursor + 1,
                  Home: 0,
                  End: items.length - 1,
                } as Record<string, number>
              )[e.key];
              if (next !== undefined) {
                e.preventDefault();
                onRoll(Math.max(0, Math.min(next, items.length - 1)));
              }
            }}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              scrub.current = { start: e.clientY, moved: false };
              point(null);
            }}
            onPointerMove={(e) => {
              const state = scrub.current;
              if (!state || !track.current) return;
              if (!state.moved && Math.abs(e.clientY - state.start) < 4) return;
              // Keep the row positions stable as the preview changes.
              if (!state.moved) setScrubbing(true);
              state.moved = true;
              const rail = track.current;
              scrollAtEdge(e.clientY);
              let next = 0;
              rail.querySelectorAll(".timeline-row").forEach((el, i) => {
                const box = el.getBoundingClientRect();
                if (e.clientY >= box.top + box.height / 2) next = i;
              });
              if (cursor !== next) onRoll(next);
            }}
            onPointerUp={() => {
              if (scrub.current && !scrub.current.moved)
                onRoll(rolling ? items.length - 1 : cursor - 1);
              scrub.current = null;
            }}
            onLostPointerCapture={() => {
              scrub.current = null;
              setScrubbing(false);
            }}
          >
            <GripHorizontal size={15} />
          </div>
        )}
        {active === "add" && !scrubbing && (
          <div
            className="timeline-library"
            ref={current}
            style={{ order: items.length * 2 }}
          >
            <h3>Add feature</h3>
            {children}
          </div>
        )}
      </div>
      {rolling && onRoll && (
        <div className="rollback-actions">
          <button
            aria-label="Previous feature"
            disabled={cursor === 0}
            onClick={() => onRoll(cursor - 1)}
          >
            <ChevronUp size={16} />
          </button>
          <button aria-label="Next feature" onClick={() => onRoll(cursor + 1)}>
            <ChevronDown size={16} />
          </button>
          <button
            className="timeline-add"
            aria-label="Roll to end"
            title="Return to end"
            onClick={() => onRoll(items.length - 1)}
          >
            <SkipForward size={15} />
            <span>Return to end</span>
          </button>
        </div>
      )}
      {onAdd && (
        <button
          className="timeline-add"
          aria-label="Add feature"
          title="Add feature"
          disabled={locked}
          aria-pressed={active === "add"}
          onClick={onAdd}
        >
          {active === "add" ? <X size={16} /> : <Plus size={16} />}{" "}
          <span>Add feature</span>
        </button>
      )}
    </section>
  );
}
