import { gridPitch, type Params, type Pt } from "./model";
import { insertClearance, insertThickness } from "./removableLabel";

// Anchor each end of an extrusion to the center or a wall so the native
// CAD export can follow changes to the box dimensions.
type SpanEnd = { anchor: -1 | 0 | 1; offset: number };
type Section = {
  name: string;
  operation: "cut" | "join";
  from: SpanEnd;
  to: SpanEnd;
  path: Pt[];
  // Seat profiles are drawn in XZ viewed from the front, then extruded toward -Y.
  seatSide?: -1 | 1;
};

const faceDepth = 8, rearInset = 4.5, margin = 0.65;
export const clipWallMargin = rearInset + faceDepth + margin + 1;

export function clipLabelIssue(p: Params) {
  if (p.units < 2) return "Clip-in labels need a box at least 2 units high.";
  for (const side of ["left", "right", "back"] as const) {
    const wall = p.walls?.[side];
    if (wall?.kind === "open" || (side === "back" && (wall?.kind === "window" || wall?.kind === "cutout" ||
      (wall?.kind === "pattern" && wall.finish === "through"))))
      return "Clip-in labels need both side walls and a continuous back wall.";
  }
}

export function clipFit(p: Params, wall: number, floor: number, partitions: boolean) {
  const half = (p.cols * gridPitch - 0.5) / 2;
  const rear = (p.rows * gridPitch - 0.5) / 2;
  const top = 7 * p.units;
  const gap = p.labelClearance ?? insertClearance;
  const leftHook = p.labelHooks !== "right", rightHook = p.labelHooks !== "left";
  // Local wall pads bring even thin walls just inside the stacking seat.
  const pad = 3;
  const edge = half - pad - gap;
  const width = 2 * edge;
  const height = faceDepth, y = rear - rearInset;
  // Reserve the maximum embossing height on every plate so replacement
  // labels with different text styles still fit an already printed box.
  const z = top - 0.2 - insertThickness;
  const drop = Math.min(10, z - 6.8 - gap);
  const reliefBottom = z - drop - gap;
  const reliefFront = y - height - margin;
  const underside = z - insertThickness;
  const leg = 0.9, catchDepth = 0.55;
  const projection = gap + catchDepth;
  const shoulder = drop - projection - 0.45;

  // Trace the front view from the top of each end to the underside.
  // The ramps deflect the legs inward until the shoulders reach the holes.
  function end(sign: number, hook: boolean): Pt[] {
    const x = sign * edge;
    if (!hook) return [[x, 0], [x, -insertThickness]];
    const tip = sign * (edge + projection);
    const inside = sign * (edge - leg);
    return [[x, 0], [x, -shoulder], [tip, -shoulder], [tip, -drop + projection],
      [x, -drop], [inside, -drop], [inside, -insertThickness - 0.4], [inside - sign * 0.4, -insertThickness]];
  }
  const profile = [...end(1, rightHook), ...end(-1, leftHook).reverse()];
  const sections: Section[] = [];
  const left = (offset: number): SpanEnd => ({ anchor: -1, offset });
  const right = (offset: number): SpanEnd => ({ anchor: 1, offset: -offset });
  const center = (offset: number): SpanEnd => ({ anchor: 0, offset });
  const rect = (front: number, back: number, low: number, high: number): Pt[] =>
    [[front, low], [back, low], [back, high], [front, high]];

  if (floor > reliefBottom || partitions)
    sections.push({ name: "Clip clearance", operation: "cut", from: left(pad), to: right(pad),
      path: rect(reliefFront, y + margin, reliefBottom, top + 0.1) });

  for (const side of ["Left", "Right"] as const) {
    const isLeft = side === "Left";
    if (floor < top) {
      // Slope the underside into the wall at 45° instead of starting
      // the thickened seat with an unsupported horizontal overhang.
      const sign = isLeft ? -1 : 1;
      const at = (depth: number, level: number): Pt => [sign * (half - depth), level];
      const bottom = Math.max(floor, reliefBottom - 1);
      const bevel = Math.min(bottom - floor, pad - wall);
      const path = [at(0.3, top), at(pad, top), at(pad, bottom)];
      if (bevel > 0) path.push(at(pad - bevel, bottom - bevel));
      path.push(at(0.3, bottom - bevel));
      sections.push({ name: side + " clip seat", operation: "join", seatSide: sign, path,
        from: { anchor: -1, offset: rearInset - margin },
        to: { anchor: -1, offset: rearInset + height + margin } });
    }
    if (isLeft ? !leftHook : !rightHook) continue;
    sections.push({ name: side + " hook opening", operation: "cut",
      from: isLeft ? left(-0.2) : right(pad + gap), to: isLeft ? left(pad + gap) : right(-0.2),
      path: rect(y - height - gap, y + gap, reliefBottom, z - shoulder + gap) });
  }

  // The two short rests locate the plate even with only one hook. Reserve
  // enough room between each rest and the wall for a fully deflected leg.
  const inset = pad + gap + leg + projection + gap;
  const high = underside - 0.05, front = y - height;
  const back = rear - wall, low = Math.min(floor, reliefBottom);
  const ramp = high - 0.65;
  const support: Pt[] = [[back, high], [front, high], [front, ramp]];
  if (ramp - low < back - front) support.push([front + ramp - low, low]);
  support.push([back, Math.max(low, ramp - (back - front))]);
  function rest(name: string, from: SpanEnd, to: SpanEnd) {
    sections.push({ name, operation: "join", from, to, path: support });
  }
  if (p.labelSupport === "full") rest("Full label tab", left(inset), right(inset));
  else {
    rest("Left label rest", left(inset), left(inset + 1.6));
    rest("Right label rest", right(inset + 1.6), right(inset));
    if (p.labelSupport === "center") rest("Center label rib", center(-wall / 2), center(wall / 2));
  }
  const slots = [{ x: 0, width, text: p.lettering?.text ?? "", suffix: "" }];
  return { kind: "clip" as const, slots, sections, profile, half, rear, x: 0, y, z, width, height,
    reliefFront, reliefBottom, underside, angle: 0, cos: 1, sin: 0, limited: false };
}

export type ClipFit = ReturnType<typeof clipFit>;
