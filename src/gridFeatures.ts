import type { GridFeature, Handle, Wall } from "./gridform-model";
export type { GridFeature } from "./gridform-model";
import {
  activeFloor,
  applyHardware,
  cornerTabs,
  hardwareLayout,
  isHardware,
  printedFeetRise,
  requiredThickness,
  hardwareDefaults,
} from "./gridHardware";
import { defaultRailThickness, gridPitch, round, uid, type Params, type Side } from "./model";
import { addHolders, bottomRails, hasWallFoot, stackableBottom, stackingBorder, trimWallBase } from "./gridStacking";
import { shoulderZ } from "./wallFeatures";
import type { PresetKernel, Section } from "./presetSolid";
import { hookProfile, pullProfile } from "./handleHook";

export const gridSides: Side[] = ["front", "back", "left", "right"];
export const gridFeatureNames = {
  offset: "Outer offset",
  "minimal-filament": "Minimal filament",
  floor: "Floor",
  wall: "Outer wall",
  "stackable-bottom": "Stackable bottom",
  handle: "Handle",
  magnets: "Magnet pockets",
  mounts: "Mounting holes",
  feet: "Rubber feet",
};

const gripDefaults = {
  thickness: 4, matchWallThickness: true, matchHandleThickness: true,
  baseThickness: 4, fillet: 1, arcAngle: 180,
};
export const gripThicknessRange = [0.8, 12] as const;
export const gripBaseRange = [0, 80] as const;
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
  const pad = (
    p.gridFeatures?.find(
      (f): f is Extract<GridFeature, { kind: "offset" }> =>
        f.kind === "offset" && !f.suppressed,
    ) ?? (p.gridFeatures?.some((f) => f.kind === "offset") ? noOffset : p)
  );
  return minimalFilament(p) ? { ...pad, fill: "edge" as const } : pad;
}

export type MinimalFilament = Extract<GridFeature, { kind: "minimal-filament" }>;
export function minimalFilament(p: Params) {
  return p.gridFeatures?.find((f): f is MinimalFilament => f.kind === "minimal-filament" && !f.suppressed);
}

export function newGridFeature(kind: GridKind): GridFeature {
  const id = uid();
  switch (kind) {
    case "offset":
      return { id, kind, ...noOffset, offsets: { ...noOffset.offsets } };
    case "minimal-filament":
      return { id, kind, thickness: defaultRailThickness };
    case "magnets":
    case "mounts":
    case "feet":
      return { id, ...hardwareDefaults[kind] };
    case "floor":
      return { id, kind, thickness: 1.6, includeOffsets: true, chamfer: 0 };
    case "stackable-bottom":
      return { id, kind, style: "box-fitting" };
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
        ...gripDefaults,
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
  const result = features.map((f) => {
    if (f.id === next.id) return next;
    if (next.suppressed) return f;
    // The two footprints occupy the same vertical band. Keep one active.
    if (next.kind === "stackable-bottom" && f.kind === "wall" && !f.suppressed && f.stackable)
      return { ...f, stackable: false };
    if (sameSlot(f, next) || (next.kind === "wall" && hasWallFoot(next) && f.kind === "stackable-bottom"))
      return { ...f, suppressed: true };
    return f;
  });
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
export const gridSocket: Section[] = [
  [...socketBase, 0],
  [37.6, 37.6, 1.8, 0.7],
  [37.6, 37.6, 1.8, 2.5],
  [41.9, 41.9, 3.95, socketHeight],
];
export function railProfile({ thickness = defaultRailThickness }: MinimalFilament) {
  // Keep the transition between the two arcs on the straight part of the
  // bottom socket at every thickness. Stop 2 mm short of the tangent tip.
  const railEnvelopeRadius = 12 - 2 * thickness;
  return {
    reliefWidth: gridPitch - 2 * thickness,
    reliefRadius: railEnvelopeRadius - thickness,
    railEnvelopeRadius,
    junctionReach: railEnvelopeRadius - 2,
    // Offset every socket section in XY without moving its arc centers.
    socketEnvelope: gridSocket.map(([w, h, r, z]): Section =>
      [w + 2 * thickness, h + 2 * thickness, r + thickness, z]),
  };
}

export function gridJunctions(p: Params) {
  const { offsets } = gridOffset(p);
  const keepBorder = hasWallFoot(gridWall(p));
  const points: [number, number][] = [];
  for (let col = 0; col <= p.cols; col++)
    for (let row = 0; row <= p.rows; row++) {
      const xEdge = col === 0 || col === p.cols;
      const yEdge = row === 0 || row === p.rows;
      // Leave the four outside corners and offset attachments intact.
      if ((xEdge && yEdge) || (keepBorder && (xEdge || yEdge))) continue;
      if (xEdge && offsets[col ? "right" : "left"]) continue;
      if (yEdge && offsets[row ? "back" : "front"]) continue;
      points.push([col, row]);
    }
  return points;
}

export function junctionTool<S>(p: Params, k: PresetKernel<S>, profile: ReturnType<typeof railProfile>, floorThickness = 0) {
  const points = gridJunctions(p);
  if (!points.length) return;
  const { socketEnvelope, railEnvelopeRadius, junctionReach } = profile;
  const [w, h, r] = socketEnvelope[0];
  const [tw, th, tr] = socketEnvelope.at(-1)!;
  const top = floorThickness || socketHeight;
  const socket = floorThickness
    ? k.prism(w, h, r, -0.2, top + 0.4)
    : k.profile([[w, h, r, -0.2], ...socketEnvelope, [tw, th, tr, top + 0.2]]);
  const rail = k.prism(gridPitch, gridPitch, railEnvelopeRadius, -0.3, top + 0.6);
  let tool = k.block([-junctionReach, -junctionReach, -0.1], [junctionReach, junctionReach, top + 0.1]);
  // Trim the same blank against all four neighbors once, then pattern it.
  for (const x of [-gridPitch / 2, gridPitch / 2])
    for (const y of [-gridPitch / 2, gridPitch / 2]) {
      tool = k.cut(tool, k.copyAt(rail, [x, y, 0]));
      tool = k.cut(tool, k.copyAt(socket, [x, y, 0]));
    }
  const cuts = points.map(([col, row]) => k.copyAt(tool, [
    (col - p.cols / 2) * gridPitch, (row - p.rows / 2) * gridPitch, 0,
  ]));
  return cuts.length === 1 ? cuts[0] : k.group(cuts);
}

// Only separate rails and printed pads project below the grid or its floor.
export function gridRise(p: Params, plans = hardwareLayout(p)) {
  return Math.max(printedFeetRise(plans), stackableBottom(p) && !hasWallFoot(gridWall(p)) ? shoulderZ : 0);
}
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
  const cutout = handle.style === "cutout";
  const tee = handle.style === "tee";
  const ring = handle.style === "ring";
  const circular = ring || handle.style === "disc";
  const vee = handle.style === "vee";
  const hooks = handle.style === "hooks";
  const isPull = handle.style === "pull";
  const hasStem = tee || circular || vee || hooks;
  const widthKey = circular ? "diameter" : vee ? "vWidth" : hooks ? "hookWidth" : "width";
  const heightKey = hooks ? "hookHeight" : "vHeight";
  const widthLabel = circular ? "Diameter" : vee || hooks ? "V width" : tee ? "Bar width" : isPull ? "Handle width" : "Opening width";
  const thicknessLabel = ring ? "Ring thickness" : vee ? "V thickness"
    : hooks ? "Arm thickness" : tee ? "Bar thickness" : "Handle thickness";
  const minWidth = circular ? 8 : vee ? 10 : hooks ? 16 : 6;
  const requestedWidth = handle[widthKey] ?? (circular ? 32 : hooks ? 64 : 42);
  // Older grips used a fixed 4 mm border on every side. Wall cutouts
  // keep their original clearance even when switching from a custom grip.
  // Keep the manual setting for sides without a wall and for older projects.
  const wallThickness = handle.matchWallThickness && !cutout && handle.style !== "disc"
    ? attached?.thickness : undefined;
  const requestedThickness = cutout ? 4 : wallThickness ?? handle.thickness ?? gripDefaults.thickness;
  const baseThickness = handle.style === "grip"
    ? handle.baseThickness ?? gripDefaults.baseThickness
    : 0;
  const wallHeight = attached?.height ?? 0;
  // Only grips and cutouts measure the opening instead of the outside width.
  const maxWidth = round(span - 2 * (gridCorner + (hasStem || isPull ? 0 : requestedThickness) + 0.5));
  const w = Math.min(requestedWidth, maxWidth);
  const maxThickness = Math.min(gripThicknessRange[1],
    ring ? (w - 4) / 2 : vee ? (w - 2) / 4 : hooks ? w / 4 - 1.5 : Infinity);
  const border = Math.min(requestedThickness, maxThickness);
  const maxHeight = cutout ? wallHeight - 2 * border : 80;
  const h = Math.min(handle.height, maxHeight);
  const bendRadius = handle.bendRadius ?? 12;
  const curveOut = handle.curveOut ?? isPull;
  const pull = isPull ? pullProfile(h, border, bendRadius, curveOut ? handle.bendAngle ?? 90 : 0) : undefined;
  const pullTip = pull?.tipAt(pull.angle);
  const minVHeight = round(hooks ? 2 * border + 4 : 2.5 * border + 2);
  const headHeight = pull && pullTip ? (pull.angle >= 90 ? pull.bend : pullTip[1] - h) + pull.half
    : circular ? w : vee || hooks
    ? Math.max(minVHeight, handle[heightKey] ?? (hooks ? 26 : 20))
    : border;
  // Keep the two bends clear of the centerline and the tips above the stem.
  const maxCurl = hooks
    ? round(Math.min(w / 4 - border - 0.5, (headHeight - border - 1) / 1.4 - border / 2))
    : 0;
  const curlRadius = Math.min(handle.curlRadius ?? 10, maxCurl);
  const hook = hooks ? hookProfile(w, headHeight, border, curlRadius, handle.arcAngle) : undefined;
  const maxOffset = round((maxWidth - w) / 2);
  const offset = Math.max(-maxOffset, Math.min(maxOffset, handle.offset));
  // Keep at least 2 mm of overhang on either side of the centered stem.
  const maxStemWidth = round(hooks ? w / 4 : w - 4);
  const stemWidth = Math.min(handle.stemWidth ?? (tee ? 12 : 8), maxStemWidth);
  const maxRadius = tee
    ? Math.min(border, w - stemWidth) / 2 - 0.1
    : Math.min(w, h) / 2 - 0.1;
  const requestedRadius = tee ? handle.barRadius : hasStem || isPull ? undefined : handle.radius;
  const radius = Math.min(requestedRadius ?? 1.5, maxRadius);
  const depthOut = pullTip ? border + pullTip[0] : attached?.thickness ?? 3;
  const outerRadius = circular ? w / 2 : vee || hooks || isPull ? border / 2 : tee ? radius : Math.min(border, radius + 1);
  // Leave a flat between opposite rounds and stay inside curved bar ends.
  const limit = Math.min(
    isPull ? w / 2 : depthOut / 2, handle.style === "disc" ? w / 2 : border / 2, hasStem ? stemWidth / 2 : Infinity,
    outerRadius || Infinity,
  );
  const maxFillet = cutout && !curveOut && !handle.topTab ? 0 : Math.max(0, round(limit - 0.05));
  // Saved handles that predate this control had square face edges.
  const fillet = Math.min(handle.fillet ?? 0, maxFillet);
  const openingBottom = cutout ? (wallHeight - h) / 2 : wallHeight + baseThickness;
  const curveAngle = Math.max(0, Math.min(90, handle.curveAngle ?? (cutout ? 90 : 35)));
  const bend = curveOut && !isPull && curveAngle > 0 ? {
    angle: curveAngle,
    sin: Math.sin(curveAngle * Math.PI / 180),
    cos: Math.cos(curveAngle * Math.PI / 180),
    pivot: depthOut + bendRadius,
    width: hasStem ? stemWidth : w + 2 * border,
    wallHeight,
  } : undefined;
  const outerTop = openingBottom + h + (cutout ? 0 : headHeight);
  const outerWidth = w + (handle.style === "grip" ? 2 * border : 0);
  // The horizontal tab grows down from the highest point of the profile.
  // Short curls end below their theoretical crown.
  function topTab() {
    const length = handle.tabLength ?? 12;
    // Keep an explicit thickness from projects saved before linking was available.
    const matched = handle.matchHandleThickness ?? (handle.tabThickness === undefined);
    const handleThickness = cutout || handle.style === "disc" ? depthOut : border;
    const requested = matched ? handleThickness : handle.tabThickness ?? 3;
    const seat = Math.min(border / 2, requested * 0.4, 1.5);
    let high = cutout ? wallHeight : outerTop;
    let inner = 0, outer = depthOut;
    // Stop at the tangencies of a straight top. Fully circular crowns
    // have no flat, so limit their tab to the chord where it seats.
    const chord = (r: number) => 2 * Math.sqrt(seat * (2 * r - seat));
    let width = outerWidth - 2 * outerRadius;
    if (circular) width = Math.min(w / 2, chord(w / 2));
    if (cutout) width = w + 2 * border - (bend ? 2 * fillet : 0);
    let centers = [0];
    if (hook) {
      const [x, y] = hook.tipAt(Math.min(hook.angle, (hook.tangent - Math.PI / 2) * 180 / Math.PI));
      high = wallHeight + h + y + hook.half;
      const crown = hook.turn > Math.PI / 2 ? hook.half : hook.bend + hook.half;
      width = Math.min(w / 4, 1.6 * x, w - 2 * x, chord(crown));
      centers = [-x, x];
    }
    if (pull) {
      width = w - 2 * fillet;
      const [x] = pull.tipAt(Math.min(90, pull.angle));
      inner = x;
    } else if (bend) {
      const along = high - wallHeight;
      const mid = bend.pivot - depthOut / 2;
      const out = bend.pivot - mid * bend.cos + (along - (cutout ? 0 : seat)) * bend.sin;
      inner = out - depthOut / 2;
      outer = out + depthOut / 2;
      // The upper face fillet replaces the tilted sharp corner with a
      // circular arc. Its center is inset by the radius along both axes.
      const r = cutout ? 0 : fillet;
      high = wallHeight + (bend.pivot - r) * bend.sin + (along - r) * bend.cos + r;
    }
    // On very short handles the underside must still clear the bottom
    // of the grid. A wall slot must remain open below its tab.
    const bottom = cutout ? openingBottom + h : -socketHeight - (activeFloor(p)?.thickness ?? 0);
    const maxThickness = Math.min(gripThicknessRange[1], Math.floor((high - bottom) * 100 + 1e-8) / 100);
    const thickness = Math.min(maxThickness, requested);
    const low = high - thickness;
    const edge = Math.max(0, Math.min(fillet, thickness / 2 - 0.05, width / 2 - 0.1));
    return {
      length, thickness, maxThickness, matched, clipped: requested > maxThickness,
      width, centers, inner, outer: outer + length, low, high, edge,
    };
  }
  const tab = handle.topTab ? topTab() : undefined;
  const issue =
    cutout && (!attached || maxHeight < 4)
      ? "A finger opening needs a wall at least 12 mm high on this side."
      : undefined;
  return {
    attached,
    hasStem,
    circular,
    headHeight,
    minVHeight,
    widthKey,
    heightKey,
    curlRadius,
    hook,
    pull,
    bendRadius,
    curveOut,
    curveAngle,
    bend,
    tab,
    maxCurl,
    widthLabel,
    thicknessLabel,
    wallThickness,
    minWidth,
    maxThickness,
    border,
    depthOut,
    outerRadius,
    fillet,
    maxFillet,
    baseThickness,
    openingBottom,
    outerTop,
    outerWidth,
    stemWidth,
    maxStemWidth,
    maxRadius,
    clipped:
      !!tab?.clipped ||
      w !== requestedWidth ||
      (handle.style !== "disc" && border !== requestedThickness) ||
      ((vee || hooks) && (handle[heightKey] ?? headHeight) !== headHeight) ||
      (hooks && (handle.curlRadius ?? curlRadius) !== curlRadius) ||
      (hook !== undefined && handle.arcAngle !== undefined && hook.angle !== handle.arcAngle) ||
      h !== handle.height ||
      offset !== handle.offset ||
      (!cutout && (handle.fillet ?? 0) > maxFillet) ||
      (requestedRadius !== undefined && radius !== requestedRadius) ||
      (hasStem && handle.stemWidth !== undefined && stemWidth !== handle.stemWidth),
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

// Trim a socket-sized window before repeating it. Each rounded block extends
// past both rails so only its inward quarter circle appears in the opening.
function tabWindow<S>(k: PresetKernel<S>, lift: number, offset: number, radius: number) {
  const end = socketBase[0] / 2 + 1;
  const size = end - offset + 2 * radius;
  const center = (end + offset) / 2;
  const block = k.prism(size, size, radius, -0.2, lift + 0.4);
  const tabs = [-center, center].flatMap((x) =>
    [-center, center].map((y) => k.copyAt(block, [x, y, 0])),
  );
  return k.cut(k.prism(...socketBase, -0.1, lift + 0.2), k.group(tabs));
}

export function addGridFeatures<S>(base: S, p: Params, k: PresetKernel<S>): S {
  const { width: w, depth: d, cx, cy } = gridBounds(p);
  const features = p.gridFeatures?.filter((f) => !f.suppressed) ?? [];
  const floor = activeFloor(p);
  const wall = gridWall(p);
  const lift = floor?.thickness ?? 0;
  const plans = hardwareLayout(p);
  const rise = gridRise(p, plans);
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
    const slim = minimalFilament(p);
    const diamonds = slim && junctionTool(p, k, railProfile(slim), lift);
    if (diamonds) panel = k.cut(panel, diamonds);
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
    for (const { feature, tabCenters, error } of plans) {
      if (error || feature.kind !== "mounts" || !tabCenters.length) continue;
      const { offset, radius } = cornerTabs(feature);
      const tool = tabWindow(k, lift, offset, radius);
      const cuts = tabCenters.map(([x, y]) => k.copyAt(tool, [x, y, 0]));
      panel = k.cut(panel, cuts.length === 1 ? cuts[0] : k.group(cuts));
    }
    if (floor.color)
      k.region?.("Grid floor", floor.color, () =>
        k.translate(slab(), 0, 0, rise),
      );
    panel = applyHardware(panel, lift, plans, k, rise);
    shape = k.fuse(k.translate(shape, 0, 0, lift), panel);
  }
  const top = lift + socketHeight;
  const bottom = hasWallFoot(wall) || (floor?.includeOffsets && !floor.chamfer) ? 0 : lift;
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
    // Bridge a chamfer or an offset excluded from the floor. Otherwise a
    // slim wall could have no material left at the bottom of the taper.
    if (hasWallFoot(wall) && floor && (floor.chamfer || !floor.includeOffsets)) {
      const border = k.cut(
        k.prism(w, d, gridCorner, 0, lift),
        k.prism(w - 2 * stackingBorder, d - 2 * stackingBorder, gridCorner - stackingBorder, -0.1, lift + 0.2),
      );
      rim = k.fuse(rim, border);
    }
    rim = addHolders(k, rim, w, d, gridCorner, wall, top + wall.height);
    shape = k.fuse(shape, k.translate(rim, cx, cy, 0));
    if (hasWallFoot(wall)) shape = trimWallBase(k, shape, w, d, wall, cx, cy);
  }
  for (const handle of features) {
    if (handle.kind !== "handle") continue;
    const fit = handleFit(p, handle);
    if (fit.issue) continue;
    const { attached, border, width, height, offset, radius } = fit;
    const { depthOut: t, fillet } = fit;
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
    const bend = fit.bend;
    const jointZ = top + (attached?.height ?? 0);
    const start = attached || bend ? jointZ : bottom;
    const end = top + fit.outerTop;
    const finish = (body: S) => {
      const tab = fit.tab;
      if (!tab) return body;
      for (const x of tab.centers) {
        const depth = tab.outer - tab.inner;
        // Keep the plan radius larger than the edge round so the corner
        // never collapses to a point when tessellating the fillet.
        const corner = tab.edge ? Math.min(tab.width / 2 - 0.05, tab.edge + 0.5) : 0;
        const lip = k.handlePrism(tab.width, depth, corner, tab.thickness, tab.edge);
        body = k.fuse(body, place(k.translate(lip, x, -(tab.inner + tab.outer) / 2, top + tab.low)));
      }
      return body;
    };
    // Keep the entire upper profile tangent to a circular bend. Its opening,
    // bar and stem dimensions are measured in that tilted plane.
    const tilt = (part: S) => {
      if (!bend) return part;
      const local = k.translate(part, 0, bend.pivot, -jointZ);
      return k.translate(k.rotateX(local, bend.angle), 0, -bend.pivot, jointZ);
    };
    if (bend) {
      let elbow = k.translate(
        k.handleBend(bend.width, t, fillet, fit.bendRadius, bend.angle), 0, 0, jointZ,
      );
      if (!attached) {
        const foot = k.prism(bend.width, t, fillet, bottom, jointZ - bottom);
        elbow = k.fuse(k.translate(foot, 0, -t / 2, 0), elbow);
      }
      shape = k.fuse(shape, place(elbow));
    }
    if (fit.pull) {
      // Extrude the side profile along the edge. Extend the straight leg
      // below the joint and trim off its round end for a flat attachment.
      const base = start - border;
      const profile = pullProfile(end - fit.headHeight - base, border, fit.bendRadius, fit.pull.angle);
      const arm = k.rotateZ(k.rotateX(k.hookArm(profile, width, fillet), 90), -90);
      const lip = k.translate(arm, width / 2, -border / 2, base);
      const flat = k.cut(lip, k.block(
        [-width, -t - 1, base - border], [width, 1, start],
      ));
      shape = finish(k.fuse(shape, place(flat)));
      continue;
    }
    if (fit.hasStem) {
      const shoulder = end - fit.headHeight;
      // Stop inside the lower band of the ring, leaving its bore unobstructed.
      const overlap = handle.style === "hooks" ? 0 : handle.style === "disc" ? width / 2 : border / 2;
      const joint = shoulder + overlap;
      const stemTop = handle.style === "vee" ? end - border / 2 : joint;
      let stem = fillet
        ? k.translate(
            k.prism(fit.stemWidth, t, fillet, start, stemTop - start),
            0, -t / 2, 0,
          )
        : k.block([-fit.stemWidth / 2, -t, start], [fit.stemWidth / 2, 0, stemTop]);
      let head: S;
      if (fit.hook) {
        const arm = k.hookArm(fit.hook, t, fillet);
        // A flat joint avoids coincident rounded tips where the two arms meet.
        const half = k.intersect(arm, k.block([0, 0, -1], [width, fit.headHeight + 1, t + 1]));
        const right = k.translate(k.rotateX(half, 90), 0, 0, joint);
        const left = k.rotateZ(k.copyAt(right, [0, t, 0]), 180);
        head = k.fuse(right, left);
      } else if (handle.style === "vee") {
        // The arm centerlines span the distance between rounded end centers.
        const dx = (width - border) / 2, dy = fit.headHeight - border;
        // Continue both stem edges into the arms. Trimming along their
        // centerlines keeps even a wide stem out of the triangular opening.
        const wedge = k.sidePrism(
          [[0, joint], [2 * dx, joint + 2 * dy], [-2 * dx, joint + 2 * dy]],
          -1, t + 2,
        );
        stem = k.cut(stem, k.rotateZ(wedge, -90));
        const length = Math.hypot(dx, dy) + border;
        const arm = (sign: number) => {
          const angle = Math.atan2(dy, sign * dx) * 180 / Math.PI;
          const beam = k.handlePrism(length, border, border / 2, t, fillet);
          const half = k.translate(k.rotateZ(beam, angle), sign * dx / 2, dy / 2, 0);
          return k.intersect(half, k.block(
            [sign === 1 ? 0 : -width, -border, -1],
            [sign === 1 ? width : 0, fit.headHeight, t + 1],
          ));
        };
        const cap = k.translate(k.handlePrism(width, border, border / 2, t, fillet), 0, dy, 0);
        const triangle = k.fuse(k.fuse(arm(-1), arm(1)), cap);
        head = k.translate(k.rotateX(triangle, 90), 0, 0, joint);
      } else {
        const bore = width - 2 * border;
        const blank = k.handlePrism(width, fit.headHeight, fit.outerRadius, t, fillet,
          handle.style === "ring" ? { width: bore, height: bore, radius: bore / 2, y: 0 } : undefined,
        );
        head = k.translate(k.rotateX(blank, 90), 0, 0, shoulder + fit.headHeight / 2);
      }
      shape = finish(k.fuse(shape, place(tilt(k.fuse(stem, head)))));
      continue;
    }
    const center = top + fit.openingBottom + height / 2;
    if (handle.style === "grip") {
      // Crop off the lower round corners for a flat joint with the rim or bed.
      const rise = end - start + border;
      const mid = end - rise / 2;
      const tab = k.handlePrism(fit.outerWidth, rise, fit.outerRadius, t, fillet, {
        width, height, radius, y: center - mid,
      });
      const flat = k.cut(
        k.translate(k.rotateX(tab, 90), 0, 0, mid),
        k.block([-w - d, -t - 1, start - border - 1], [w + d, 1, start]),
      );
      shape = finish(k.fuse(shape, place(tilt(flat))));
      continue;
    }
    const opening = k.rotateX(k.prism(width, height, radius, -0.5, t + 1), 90);
    shape = finish(k.cut(shape, place(k.translate(opening, 0, 0, center))));
  }
  if (rise) shape = k.translate(shape, 0, 0, rise);
  const stack = stackableBottom(p);
  if (stack && !hasWallFoot(wall))
    shape = k.fuse(shape, k.translate(bottomRails(k, p, stack), 0, 0, rise - shoulderZ));
  return shape;
}
