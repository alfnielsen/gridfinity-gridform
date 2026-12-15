import {
  useEffect,
  useImperativeHandle,
  useReducer,
  useRef,
  useState,
  type Ref,
  type PointerEvent,
} from "react";
import { ArrowRight } from "lucide-react";
import {
  snapDrag,
  dimensionValue,
  type DirectDimension,
} from "./directDimensions";
import type { Vec } from "./model";

export type DimensionLayer = { redraw: () => void };
type Projection = {
  width: number;
  height: number;
  project: (...point: Vec) => number[];
};
export type DimensionProps = {
  dimensions: DirectDimension[];
  onDimension: (d: DirectDimension, value: number, commit: boolean) => void;
  cancelDimension: () => void;
  validating: boolean;
  liveInput?: boolean;
};

function layout(
  dimensions: DirectDimension[],
  { width, height, project }: Projection,
) {
  const placed: { left: number; top: number }[] = [];
  const handles = dimensions.map((d) => {
    const [x, y] = project(...d.anchor);
    const [a, b, c] = d.anchor;
    const [u, v, w] = d.axis;
    const [tx, ty] = project(a + u, b + v, c + w);
    const length = Math.hypot(tx - x, ty - y);
    // Edge-on axes have no usable screen direction. Use vertical motion instead.
    const dx = length < 0.25 ? 0 : (tx - x) / length;
    const dy = length < 0.25 ? (w < 0 ? 1 : -1) : (ty - y) / length;
    const speed = Math.max(
      length,
      d.unit === "cells"
        ? 35
        : d.unit === "U" || d.unit === "instances"
          ? 18
          : d.unit === "%"
            ? 2
            : d.anchorAt
              ? 1.5
              : d.max - d.min <= 12
                ? 18
                : 5,
    );
    const margin = Math.min(87, width / 2);
    const bottom = height - (height < 350 ? 54 : 78);
    const ceiling = Math.min(
      108,
      Math.max(width <= 740 ? 108 : 28, bottom - 150),
    );
    const clampX = (x: number) => Math.max(margin, Math.min(width - margin, x));
    const clampY = (y: number) => Math.max(ceiling, Math.min(bottom, y));
    let left = clampX(x + dx * 116),
      top = clampY(y + dy * 78);
    // Keep the witness point visible even at the edge of the viewport.
    if (Math.abs(x - left) < 85 && Math.abs(y - top) < 28)
      left = clampX(x + (x > width / 2 ? -103 : 103));
    if (d.labelSpan) {
      const positions = d.labelSpan.map((p) => project(...p)[0]);
      const low = Math.min(...positions) - 102, high = Math.max(...positions) + 102;
      if (low >= margin && high <= width - margin) {
        const fromCenter = x - (low + high) / 2;
        const onLeft = Math.abs(fromCenter) > 2 ? fromCenter < 0 : (dx || dy) < 0;
        left = onLeft ? low : high;
        top = clampY(y);
      }
    }
    const wanted = top,
      preferred = left;
    const free = (px: number, py: number) =>
      placed.every(
        (p) => Math.abs(p.left - px) > 164 || Math.abs(p.top - py) >= 36,
      );
    if (!free(left, top)) {
      let best = Infinity;
      for (const px of [left, margin, width - margin]) {
        for (let py = ceiling; py <= bottom; py += 37) {
          const cost = Math.hypot(px - preferred, py - wanted);
          if (cost < best && free(px, py)) {
            best = cost;
            top = py;
            left = px;
          }
        }
      }
    }
    placed.push({ left, top });
    return { d, x, y, dx, dy, speed, left, top };
  });
  // Match label order to the projected edges to avoid crossing leaders.
  if (dimensions[0]?.labelSpan) {
    for (const column of new Set(handles.map((h) => h.left))) {
      const group = handles.filter((h) => h.left === column);
      const slots = group.map((h) => h.top).sort((a, b) => a - b);
      group.sort((a, b) => a.y - b.y).forEach((h, i) => { h.top = slots[i]; });
    }
  }
  return handles;
}
type Handle = ReturnType<typeof layout>[number];
type Gesture = {
  handle: Handle;
  pointerId: number;
  x: number;
  y: number;
  moved: boolean;
  travel: number;
  previous: number;
  value: number;
  edit: DimensionProps["onDimension"];
};

export function DimensionHandles({
  ref,
  projection,
  dimensions,
  onDimension,
  cancelDimension,
  validating,
  liveInput,
}: DimensionProps & {
  ref: Ref<DimensionLayer>;
  projection: () => Projection | undefined;
}) {
  const [, redraw] = useReducer((n) => n + 1, 0);
  useImperativeHandle(ref, () => ({ redraw }), []);
  const gesture = useRef<Gesture | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  function cancel() {
    if (!gesture.current) return;
    gesture.current = null;
    setDragging(false);
    cancelDimension();
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (!gesture.current) return;
      e.stopPropagation();
      if (e.key === "Escape") cancel();
    }
    window.addEventListener("keydown", key, true);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", cancel);
    };
  });
  const view = projection();
  if (!view) return null;
  const drag = dragging ? gesture.current : null;
  const handles = drag ? [drag.handle] : layout(dimensions, view);
  if (drag) {
    const h = drag.handle;
    const delta = drag.value - h.d.value;
    const anchor = h.d.anchorAt?.(drag.value) ??
      (h.d.anchor.map((v, i) => v + h.d.axis[i] * delta) as Vec);
    const [x, y] = view.project(...anchor);
    handles[0] = {
      ...h,
      x,
      y,
      left: Math.max(
        85,
        Math.min(view.width - 85, h.left + h.dx * delta * h.speed),
      ),
      top: Math.max(
        46,
        Math.min(view.height - 52, h.top + h.dy * delta * h.speed),
      ),
    };
  }
  function move(e: PointerEvent<HTMLButtonElement>, release = false) {
    const g = gesture.current;
    if (!g || g.pointerId !== e.pointerId) return;
    const { d, dx, dy, speed } = g.handle;
    const x = e.clientX - g.x,
      y = e.clientY - g.y;
    if (!g.moved && Math.hypot(x, y) >= 3) {
      g.moved = true;
      setDragging(true);
    }
    if (release) {
      gesture.current = null;
      setDragging(false);
      if (!g.moved) setEditing(d.label);
    }
    if (!g.moved) return;
    const distance = x * dx + y * dy;
    const fine = e.shiftKey && (d.unit === "mm" || d.unit === "%");
    // Integrate pointer deltas so changing precision mid-drag does not jump.
    const movement = distance - g.previous;
    g.travel += movement / (fine ? 10 : 1);
    g.previous = distance;
    const value =
      movement === 0
        ? g.value
        : Math.abs(g.travel) < 0.1
          ? d.value
          : snapDrag(d, d.value + g.travel / speed, fine, speed);
    if (value === g.value && !release) return;
    g.value = value;
    // The edit callback and screen axis belong to the initial document and camera.
    g.edit(d, value, release);
  }
  return (
    <div className="dimension-handles">
      <svg width="100%" height="100%" aria-hidden="true">
        {handles.map(({ d, x, y, left, top }) => {
          return (
            <g key={d.label}>
              <line x1={x} y1={y} x2={left} y2={top} />
              <circle cx={x} cy={y} r="3.5" />
            </g>
          );
        })}
      </svg>
      {handles.map((handle) => {
        const { d, left, top, dy, dx } = handle;
        const style = { left, top };
        const value = drag?.value ?? d.value;
        if (editing === d.label)
          return (
            <label
              className="direct-handle entering"
              key={d.label}
              style={style}
            >
              {d.label}
              <input
                aria-label={"Edit " + d.label}
                type="number"
                autoFocus
                defaultValue={d.value}
                min={d.min}
                max={d.max}
                step={
                  d.unit === "cells" || d.unit === "U" || d.unit === "instances"
                    ? 1
                    : "any"
                }
                onFocus={(e) => e.currentTarget.select()}
                onChange={liveInput ? e => {
                  const n = e.currentTarget.valueAsNumber;
                  if (Number.isFinite(n)) onDimension(d, dimensionValue(d, n, true), false);
                } : undefined}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Escape") {
                    e.preventDefault();
                    e.currentTarget.value = "";
                    e.currentTarget.blur();
                  } else if (e.key === "Enter") e.currentTarget.blur();
                }}
                onBlur={(e) => {
                  setEditing(null);
                  const n = e.currentTarget.valueAsNumber;
                  if (Number.isFinite(n))
                    onDimension(d, dimensionValue(d, n, true), true);
                  else if (liveInput) cancelDimension();
                }}
              />
              {d.unit}
            </label>
          );
        return (
          <button
            key={d.label}
            style={style}
            className={"direct-handle" + (drag ? " dragging" : "")}
            title={
              "Drag to adjust " +
              d.label.toLowerCase() +
              " or click to type a value"
            }
            aria-label={d.label + " " + value + " " + d.unit}
            disabled={validating}
            onPointerDown={(e) => {
              if (editing || e.button !== 0 || !e.isPrimary || gesture.current)
                return;
              e.currentTarget.setPointerCapture(e.pointerId);
              gesture.current = {
                pointerId: e.pointerId,
                x: e.clientX,
                y: e.clientY,
                moved: false,
                travel: 0,
                previous: 0,
                value: d.value,
                handle,
                edit: onDimension,
              };
            }}
            onPointerMove={(e) => move(e)}
            onPointerUp={(e) => move(e, true)}
            onPointerCancel={cancel}
            onLostPointerCapture={cancel}
            onClick={(e) => {
              if (e.detail === 0) setEditing(d.label);
            }}
            onKeyDown={(e) => {
              if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
              e.preventDefault();
              const inc =
                e.shiftKey && (d.unit === "mm" || d.unit === "%")
                  ? 0.01
                  : d.unit === "mm"
                    ? 0.1
                    : 1;
              onDimension(
                d,
                dimensionValue(
                  d,
                  value + (e.key === "ArrowUp" ? inc : -inc),
                  true,
                ),
                true,
              );
            }}
          >
            <ArrowRight
              size={15}
              strokeWidth={2.5}
              style={{ transform: "rotate(" + Math.atan2(dy, dx) + "rad)" }}
            />
            {d.label}{" "}
            <strong>
              {value} {d.unit}
            </strong>
          </button>
        );
      })}
    </div>
  );
}
