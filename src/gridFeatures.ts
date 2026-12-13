import {
  activeFloor,
  applyHardware,
  hardwareLayout,
  isHardware,
  requiredThickness,
  hardwareDefaults,
  type Hardware,
} from "./gridHardware";
import { gridPitch, round, uid, type Params, type Side } from "./model";
import type { PresetKernel } from "./presetSolid";

export const gridSides: Side[] = ["front", "back", "left", "right"];
export const gridFeatureNames = {
  offset: "Outer offset",
  floor: "Floor",
  wall: "Outer wall",
  handle: "Handle",
  magnets: "Magnet pockets",
  mounts: "Mounting holes",
  feet: "Rubber feet",
};

type Floor = {
  kind: "floor";
  thickness: number;
  includeOffsets: boolean;
  chamfer: number;
  color?: string;
  // Zero-based column and row from the front left. Hidden cells survive a resize.
  openCells?: [number, number][];
};
type Wall = {
  kind: "wall";
  sides: Side[];
  height: number;
  thickness: number;
  radius: number;
};
type Handle = {
  kind: "handle";
  style: "grip" | "cutout";
  side: Side;
  width: number;
  height: number;
  offset: number;
  radius: number;
};
export type GridFeature = {
  name?: string;
  id: string;
  suppressed?: boolean;
} & (
  | ({ kind: "offset" } & Pick<Params, "offsets" | "fill" | "linkedOffsets">)
  | Floor
  | Wall
  | Handle
  | Hardware
);
export type GridKind = GridFeature["kind"];

export const noOffset = {
  offsets: { left: 0, right: 0, front: 0, back: 0 },
  fill: "solid",
  linkedOffsets: false,
} as const;

// Older projects stored one offset directly on the grid. Give it a stable
// identity until the next feature edit moves it into the ordered list.
export function gridFeatureList(p: Params): GridFeature[] {
  const features = p.gridFeatures ?? [];
  if (
    features.some((f) => f.kind === "offset") ||
    (!p.linkedOffsets &&
      p.fill === "solid" &&
      !Object.values(p.offsets).some(Boolean))
  )
    return features;
  const { offsets, fill, linkedOffsets } = p;
  return [
    { id: "offset", kind: "offset", offsets, fill, linkedOffsets },
    ...features,
  ];
}

export function gridOffset(p: Params) {
  return (
    p.gridFeatures?.find(
      (f): f is Extract<GridFeature, { kind: "offset" }> =>
        f.kind === "offset" && !f.suppressed,
    ) ?? (p.gridFeatures?.some((f) => f.kind === "offset") ? noOffset : p)
  );
}

export function newGridFeature(kind: GridKind): GridFeature {
  const id = uid();
  switch (kind) {
    case "offset":
      return { id, kind, ...noOffset, offsets: { ...noOffset.offsets } };
    case "magnets":
    case "mounts":
    case "feet":
      return { id, ...hardwareDefaults[kind] };
    case "floor":
      return { id, kind, thickness: 1.6, includeOffsets: true, chamfer: 0 };
    case "wall":
      return {
        id,
        kind,
        height: 24,
        thickness: 2.4,
        radius: 5,
        sides: [...gridSides],
      };
    case "handle":
      return {
        id,
        kind,
        style: "grip",
        side: "front",
        width: 58,
        height: 18,
        radius: 7,
        offset: 0,
      };
  }
}

// A floor or wall copy is an alternate configuration. Handles can coexist on different sides.
export function sameSlot(a: GridFeature, b: GridFeature) {
  return (
    a.kind === b.kind &&
    (a.kind !== "handle" || b.kind !== "handle" || a.side === b.side)
  );
}
export function setGridFeature(features: GridFeature[], next: GridFeature) {
  const result = features.map((f) =>
    f.id === next.id
      ? next
      : !next.suppressed && sameSlot(f, next)
        ? { ...f, suppressed: true }
        : f,
  );
  if (!features.some((f) => f.id === next.id)) result.push(next);
  return result;
}
export function withSupportFloor(p: Params, minimum: number) {
  const floor = activeFloor(p);
  const features = gridFeatureList(p);
  if (floor && floor.thickness >= minimum) return features;
  if (floor) return setGridFeature(features, { ...floor, thickness: minimum });
  return setGridFeature(features, {
    id: uid(),
    kind: "floor",
    includeOffsets: true,
    chamfer: 0,
    thickness: Math.max(3.2, minimum),
  });
}
export function addGridFeature(p: Params, feature: GridFeature) {
  const features = isHardware(feature)
    ? withSupportFloor(p, requiredThickness(feature))
    : gridFeatureList(p);
  return setGridFeature(features, feature);
}
export function copyGridFeature(
  features: GridFeature[],
  source: GridFeature,
): GridFeature {
  const copy = { ...source, id: uid() };
  if (copy.kind === "handle") {
    const opposite = {
      front: "back",
      back: "front",
      left: "right",
      right: "left",
    } as const;
    const available = [opposite[copy.side], ...gridSides].find(
      (side) =>
        !features.some(
          (f) => f.kind === "handle" && !f.suppressed && f.side === side,
        ),
    );
    if (available) return { ...copy, side: available, suppressed: false };
  }
  return { ...copy, suppressed: true };
}

export { gridPitch };
export const gridCorner = 3.8,
  socketHeight = 4.65;
export const socketBase = [36.2, 36.2, 1.1] as const;
export function gridBounds(p: Params) {
  const o = gridOffset(p).offsets;
  return {
    width: p.cols * gridPitch + o.left + o.right,
    depth: p.rows * gridPitch + o.front + o.back,
    cx: (o.right - o.left) / 2,
    cy: (o.back - o.front) / 2,
  };
}
export function gridWall(p: Params) {
  return p.gridFeatures?.find(
    (f): f is GridFeature & Wall => f.kind === "wall" && !f.suppressed,
  );
}
export function handleFit(p: Params, handle: Handle) {
  const { width, depth } = gridBounds(p);
  const wall = gridWall(p);
  const attached = wall?.sides.includes(handle.side) ? wall : undefined;
  const span =
    handle.side === "front" || handle.side === "back" ? width : depth;
  const grip = handle.style === "grip";
  const border = 4;
  const maxWidth = round(span - 2 * (gridCorner + border + 0.5));
  const maxHeight = grip ? 80 : (attached?.height ?? 0) - 2 * border;
  const w = Math.min(handle.width, maxWidth),
    h = Math.min(handle.height, maxHeight);
  const maxOffset = round((maxWidth - w) / 2);
  const offset = Math.max(-maxOffset, Math.min(maxOffset, handle.offset));
  const radius = Math.min(handle.radius, Math.min(w, h) / 2 - 0.1);
  const issue =
    !grip && (!attached || maxHeight < 4)
      ? "A finger opening needs a wall at least 12 mm high on this side."
      : undefined;
  return {
    attached,
    border,
    width: w,
    height: h,
    radius,
    offset,
    maxWidth,
    maxHeight,
    maxOffset,
    issue,
  };
}

export function addGridFeatures<S>(base: S, p: Params, k: PresetKernel<S>): S {
  const { width: w, depth: d, cx, cy } = gridBounds(p);
  const features = p.gridFeatures?.filter((f) => !f.suppressed) ?? [];
  const floor = activeFloor(p);
  const wall = gridWall(p);
  const lift = floor?.thickness ?? 0;
  let rise = 0;
  let shape = base;
  if (floor) {
    // Raise the unmodified sockets first, keeping the finished part on Z = 0.
    const fw = floor.includeOffsets ? w : p.cols * gridPitch,
      fd = floor.includeOffsets ? d : p.rows * gridPitch;
    const bevel = Math.min(floor.chamfer, lift - 0.1, gridCorner - 0.1);
    const slab = () =>
      k.translate(
        bevel > 0
          ? k.profile([
              [fw - 2 * bevel, fd - 2 * bevel, gridCorner - bevel, 0],
              [fw, fd, gridCorner, bevel],
              [fw, fd, gridCorner, lift],
            ])
          : k.prism(fw, fd, gridCorner, 0, lift),
        floor.includeOffsets ? cx : 0,
        floor.includeOffsets ? cy : 0,
        0,
      );
    let panel = slab();
    const openings = floor.openCells?.filter(
      ([x, y]) => x < p.cols && y < p.rows,
    );
    if (openings?.length) {
      const tool = k.prism(...socketBase, -0.1, lift + 0.2);
      const cuts = openings.map(([x, y]) =>
        k.copyAt(tool, [
          (x - (p.cols - 1) / 2) * gridPitch,
          (y - (p.rows - 1) / 2) * gridPitch,
          0,
        ]),
      );
      panel = k.cut(panel, cuts.length === 1 ? cuts[0] : k.group(cuts));
    }
    const hardware = applyHardware(panel, lift, hardwareLayout(p), k);
    rise = hardware.rise;
    shape = k.fuse(k.translate(shape, 0, 0, lift), hardware.panel);
    if (floor.color)
      k.region?.("Grid floor", floor.color, () =>
        k.translate(slab(), 0, 0, rise),
      );
  }
  const top = lift + socketHeight;
  const bottom = floor?.includeOffsets && !floor.chamfer ? 0 : lift;
  if (wall) {
    const t = wall.thickness,
      height = top + wall.height - bottom;
    // The inside of the rim follows the existing rounded outside of the grid.
    let rim = k.cut(
      k.prism(
        w + 2 * t,
        d + 2 * t,
        Math.min(wall.radius, gridCorner + t),
        bottom,
        height,
      ),
      k.prism(w, d, gridCorner, bottom - 1, height + 2),
    );
    const has = (s: Side) => wall.sides.includes(s);
    if (wall.sides.length < 4) {
      rim = k.intersect(
        rim,
        k.block(
          [
            -w / 2 + (has("left") ? -t - 1 : gridCorner),
            -d / 2 + (has("front") ? -t - 1 : gridCorner),
            bottom - 1,
          ],
          [
            w / 2 + (has("right") ? t + 1 : -gridCorner),
            d / 2 + (has("back") ? t + 1 : -gridCorner),
            top + wall.height + 1,
          ],
        ),
      );
    }
    shape = k.fuse(shape, k.translate(rim, cx, cy, 0));
  }
  for (const handle of features) {
    if (handle.kind !== "handle") continue;
    const fit = handleFit(p, handle);
    if (fit.issue) continue;
    const { attached, border, width, height, offset, radius } = fit;
    const t = attached?.thickness ?? 3;
    const side = handle.side;
    const angle = { front: 0, right: 90, back: 180, left: -90 }[side];
    const distance = (side === "front" || side === "back" ? d : w) / 2;
    const place = (part: S) =>
      k.translate(
        k.rotateZ(k.translate(part, offset, -distance, 0), angle),
        cx,
        cy,
        0,
      );
    const z = top + (attached?.height ?? 0);
    const grip = handle.style === "grip";
    if (grip) {
      const start = attached ? z : bottom;
      const end = z + height + 2 * border;
      // Crop off the lower round corners for a flat joint with the rim or bed.
      const rise = end - start + border;
      const tab = k.rotateX(
        k.prism(width + 2 * border, rise, Math.min(border, radius + 1), 0, t),
        90,
      );
      const flat = k.cut(
        k.translate(tab, 0, 0, end - rise / 2),
        k.block([-w - d, -t - 1, start - border - 1], [w + d, 1, start]),
      );
      shape = k.fuse(shape, place(flat));
    }
    const center = grip
      ? z + border + height / 2
      : top + (attached?.height ?? 0) / 2;
    const opening = k.rotateX(k.prism(width, height, radius, -0.5, t + 1), 90);
    shape = k.cut(shape, place(k.translate(opening, 0, 0, center)));
  }
  // Printed feet extend below the floor. Keep the lowest surface on the bed.
  if (rise) {
    shape = k.translate(shape, 0, 0, rise);
    k.region?.("Printed feet", "#424b43", () =>
      k.block([-w, -d, -0.1], [w, d, rise]),
    );
  }
  return shape;
}
