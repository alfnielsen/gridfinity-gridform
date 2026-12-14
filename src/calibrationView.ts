import { useEffect, useRef, useState } from "react";
import type { Pt, SketchImage } from "./model";
import { imageExtents } from "./imageOrientation";
import { length, minus, plus, scale } from "./sketchGeometry";

type View = { center: Pt; zoom: number };
export const maxCalibrationZoom = 32;

function fit(image: SketchImage): View {
  return { center: [image.x, image.y], zoom: 1 };
}

// Offsets are measured from the middle of the fitted SVG, in sketch units.
// Keep the image point under the cursor (or pinch midpoint) under it as it moves.
export function navigateCalibration(
  image: SketchImage,
  view: View,
  factor: number,
  from: Pt = [0, 0],
  to = from,
): View {
  const zoom = Math.max(1, Math.min(maxCalibrationZoom, view.zoom * factor));
  const anchor = plus(view.center, scale(from, 1 / view.zoom));
  const [x, y] = minus(anchor, scale(to, 1 / zoom));
  const { width, height } = imageExtents(image);
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  return {
    zoom,
    center: [
      Math.max(image.x - halfWidth, Math.min(image.x + halfWidth, x)),
      Math.max(image.y - halfHeight, Math.min(image.y + halfHeight, y)),
    ],
  };
}

function position(svg: SVGSVGElement, event: MouseEvent | React.PointerEvent) {
  const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(
    svg.getScreenCTM()!.inverse(),
  );
  return [p.x, -p.y] as Pt;
}

export function useCalibrationView(image: SketchImage) {
  const svg = useRef<SVGSVGElement>(null);
  const [view, setView] = useState(() => fit(image));
  const [pan, setPan] = useState(false);
  const [space, setSpace] = useState(false);
  const pointers = useRef(new Map<number, Pt>());
  const center: Pt = [image.x, image.y];

  useEffect(() => {
    const canvas = svg.current!;
    function wheel(event: WheelEvent) {
      event.preventDefault();
      if (pointers.current.size) return;
      const unit =
        event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? canvas.clientHeight
            : 1;
      const factor = Math.exp(
        -event.deltaY * unit * (event.ctrlKey ? 0.01 : 0.002),
      );
      const offset = minus(position(canvas, event), [image.x, image.y]);
      setView((v) => navigateCalibration(image, v, factor, offset));
    }
    function key(event: KeyboardEvent) {
      if (event.code !== "Space") return;
      if (event.type === "keyup") {
        setSpace(false);
        return;
      }
      if (
        event.altKey ||
        event.metaKey ||
        event.ctrlKey ||
        event.target instanceof HTMLButtonElement
      )
        return;
      event.preventDefault();
      setSpace(true);
    }
    function release() {
      setSpace(false);
    }
    canvas.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);
    window.addEventListener("blur", release);
    return () => {
      canvas.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
      window.removeEventListener("blur", release);
    };
  }, [image]);

  function begin(event: React.PointerEvent<SVGSVGElement>) {
    const active = pointers.current;
    if (active.size >= 2 || (active.size && event.pointerType !== "touch"))
      return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    active.set(
      event.pointerId,
      minus(position(event.currentTarget, event), center),
    );
    return pan || space || event.button !== 0 || active.size === 2
      ? "pan"
      : "edit";
  }

  function move(event: React.PointerEvent<SVGSVGElement>, editing: boolean) {
    const active = pointers.current;
    const previous = active.get(event.pointerId);
    if (!previous) return;
    if (editing && event.pointerType !== "touch") return;
    const next = minus(position(event.currentTarget, event), center);
    active.set(event.pointerId, next);
    // Keep the first finger's latest position in case a second starts a pinch.
    if (editing) return;
    const other = [...active].find(([id]) => id !== event.pointerId)?.[1];
    if (!other) {
      setView((v) => navigateCalibration(image, v, 1, previous, next));
      return;
    }
    const before = length(minus(previous, other));
    const after = length(minus(next, other));
    const from = scale(plus(previous, other), 0.5);
    const to = scale(plus(next, other), 0.5);
    setView((v) =>
      navigateCalibration(
        image,
        v,
        before && after ? after / before : 1,
        from,
        to,
      ),
    );
  }

  return {
    svg,
    begin,
    move,
    end: (id: number) => pointers.current.delete(id),
    transform: `translate(${image.x} ${-image.y}) scale(${view.zoom}) translate(${-view.center[0]} ${view.center[1]})`,
    pan,
    panning: pan || space,
    togglePan: () => setPan(!pan),
    zoom: view.zoom,
    zoomBy: (factor: number) =>
      setView((v) => navigateCalibration(image, v, factor)),
    reset: () => {
      setView(fit(image));
      setPan(false);
    },
  };
}
