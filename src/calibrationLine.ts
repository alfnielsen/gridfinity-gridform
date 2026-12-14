import { rad, type Pt, type SketchImage } from "./model";
import { dot2, length, minus, plus, scale } from "./sketchGeometry";

function direction(degrees: number): Pt {
  const angle = rad(degrees % 360);
  // Keep the horizontal and vertical presets exact at image boundaries.
  return [
    Math.abs(degrees % 180) === 90 ? 0 : Math.cos(angle),
    degrees % 180 === 0 ? 0 : Math.sin(angle),
  ];
}

function clamp(value: number, center: number, radius: number) {
  return Math.max(center - radius, Math.min(center + radius, value));
}

export function calibrationHandle(
  [start, end]: [Pt, Pt],
  point: Pt,
  pixelsPerUnit: number,
  touch: boolean,
): 0 | 1 | "line" | null {
  const axis = minus(end, start);
  const offset = minus(point, start);
  const t = dot2(offset, axis) / dot2(axis, axis);
  const a = length(offset);
  const b = length(minus(point, end));
  // Reserve the middle third for moving even when the endpoint targets overlap.
  if (
    (t <= 1 / 3 || t >= 2 / 3) &&
    Math.min(a, b) * pixelsPerUnit <= (touch ? 22 : 14)
  )
    return a <= b ? 0 : 1;
  if (
    t > 0 &&
    t < 1 &&
    length(minus(offset, scale(axis, t))) * pixelsPerUnit <= (touch ? 14 : 8)
  )
    return "line";
  return null;
}

export function translateCalibrationLine(
  image: SketchImage,
  [start, end]: [Pt, Pt],
  delta: Pt,
): [Pt, Pt] {
  // Limit the shared displacement so neither endpoint can leave the image.
  const w = image.width / 2;
  const h = w / image.source.aspect;
  const shift: Pt = [
    Math.max(
      image.x - w - Math.min(start[0], end[0]),
      Math.min(delta[0], image.x + w - Math.max(start[0], end[0])),
    ),
    Math.max(
      image.y - h - Math.min(start[1], end[1]),
      Math.min(delta[1], image.y + h - Math.max(start[1], end[1])),
    ),
  ];
  return [plus(start, shift), plus(end, shift)];
}

// Rotate around the midpoint. Slide the segment inside the image before
// shortening it, so changing the angle alone preserves the measured distance
// whenever a segment of that length fits at the new angle.
export function rotateCalibrationLine(
  image: SketchImage,
  [start, end]: [Pt, Pt],
  degrees: number,
): [Pt, Pt] {
  const width = image.width;
  const height = width / image.source.aspect;
  const axis = direction(degrees);
  const span = Math.min(
    length(minus(end, start)),
    width / Math.abs(axis[0]),
    height / Math.abs(axis[1]),
  );
  const half = scale(axis, span / 2);
  const mid = scale(plus(start, end), 0.5);
  const center: Pt = [
    clamp(mid[0], image.x, Math.max(0, width / 2 - Math.abs(half[0]))),
    clamp(mid[1], image.y, Math.max(0, height / 2 - Math.abs(half[1]))),
  ];
  return [minus(center, half), plus(center, half)];
}

export function calibrationEndpoint(
  image: SketchImage,
  anchor: Pt,
  target: Pt,
  degrees?: number,
): Pt {
  const w = image.width / 2;
  const h = w / image.source.aspect;
  if (degrees === undefined) {
    return [clamp(target[0], image.x, w), clamp(target[1], image.y, h)];
  }
  const axis = direction(degrees);
  const delta = scale(axis, dot2(minus(target, anchor), axis));
  // Clip along the chosen axis. Clamping X and Y independently would tilt it.
  function fraction(offset: number, step: number, radius: number) {
    return step === 0 ? 1 : (Math.sign(step) * radius - offset) / step;
  }
  const t = Math.min(
    1,
    fraction(anchor[0] - image.x, delta[0], w),
    fraction(anchor[1] - image.y, delta[1], h),
  );
  return plus(anchor, scale(delta, Math.max(0, t)));
}
