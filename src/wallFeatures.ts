import {
  boxMagnetPocket, boxScrewHoles, boxSettings, defaultBottomRecess, defaultLettering, gridPitch, type Partition, patternSizes, rad, round, stackingLipHeight, type Params, type Pt, type Side, type WallFeature,
} from "./model";
import { clipFit, clipLabelIssue, clipWallMargin } from "./clipLabel";
import { hasLabelText, insertFit, removableLabelIssue } from "./removableLabel";
import type { PresetKernel, SideArc } from "./presetSolid";

export const defaultWallThickness = 1.25;
const footWidth = gridPitch - 6.4;
export const minWallThickness = 0.65;
const crownThickness = 0.6;
export const shoulderZ = 4.75;
export const openEndInset = 3.75; // Tangent of the outside plan-view corner.
export const seatInset = 2.6;
export const labelReach = 11;
export const shelfTipThickness = 0.65;
// Keep the wall within the standard stacking seat and above the 0.6 mm crown.
export const wallWidth = (p: Params) => Math.min(seatInset, Math.max(minWallThickness, p.wallThickness ?? defaultWallThickness));

// A legacy preset stores a single divider directly on the box. New dividers
// live on their timeline entries, including the ones temporarily suppressed.
export function activePartitions(p: Params): Partition[] {
  const entries = p.boxFeatures?.filter((f) => f.partition);
  if (!entries?.length) return p.partition?.enabled ? [p.partition] : [];
  return entries.flatMap((f) => (f.partition?.enabled ? [f.partition] : []));
}

export function partitionSpan(p: Params, direction: Partition["direction"]) {
  const cells = direction === "front-back" ? p.cols : p.rows;
  return cells * gridPitch - 0.5 - 3 * wallWidth(p);
}

export function nextPartitionPosition(
  p: Params,
  direction: Partition["direction"],
  ignore?: Partition,
) {
  const positions = activePartitions(p)
    .filter((f) => f !== ignore && f.direction === direction)
    .map((f) => f.position)
    .sort((a, b) => a - b);
  const span = partitionSpan(p, direction);
  const separation = (wallWidth(p) / span) * 100;
  const edges = [0, ...positions, 100];
  let largest = 0,
    best: number | undefined;
  for (let i = 1; i < edges.length; i++) {
    const start = edges[i - 1],
      end = edges[i];
    const mid = round(Math.min(90, Math.max(10, (start + end) / 2)));
    if (
      end - start > largest &&
      mid - start > separation &&
      end - mid > separation
    ) {
      best = mid;
      largest = end - start;
    }
  }
  return best;
}

export function partitionOverlap(p: Params, divider: Partition) {
  const span = partitionSpan(p, divider.direction);
  return activePartitions(p).some(
    (other) =>
      other !== divider &&
      other.direction === divider.direction &&
      (Math.abs(other.position - divider.position) * span) / 100 <=
        wallWidth(p),
  );
}

export function dividerHeight(
  partition: Partition | undefined,
  surfaceOffset: number,
  surfaceZ: number,
  tabUnderside?: number,
) {
  if (partition?.heightMode === "custom")
    return Math.min(
      surfaceOffset,
      Math.max(0, partition.height ?? surfaceOffset),
    );
  if (partition?.heightMode === "tab" && tabUnderside !== undefined)
    return Math.max(0, tabUnderside - surfaceZ);
  return surfaceOffset;
}

// Keep the saved scoop and tab settings while their supporting wall is open.
function wallAttachments(p: Params, surfaceOffset: number) {
  const radius = p.scoop && p.walls?.front?.kind !== "open" ? scoopRadius(surfaceOffset) : 0;
  const labelIssue = p.labelStyle === "clip" ? clipLabelIssue(p)
    : p.labelStyle === "removable" ? removableLabelIssue(p)
    : p.walls?.back?.kind === "open" ? "The label tab is hidden while the back is open." : undefined;
  return { scoop: radius > 0.1 ? radius : 0, hasLabel: p.label && !labelIssue, labelIssue };
}

// Both the editor and the two geometry kernels use the same vertical references.
export function boxInterior(p: Params, mode: "box" | "custom") {
  const settings = boxSettings(p, mode);
  const wallThickness = wallWidth(p);
  const maxRecessSize = round(footWidth - 2 * wallThickness);
  const support = p.bottomRecess?.support ?? (p.bottomRecess?.crossSupport ? "cross" : "none");
  const vertical = support === "cross" || support === "vertical";
  const horizontal = support === "cross" || support === "horizontal";
  // Keep at least 1 mm of opening on each side of a support.
  const minWidth = vertical ? round(wallThickness + 2) : 1;
  const minLength = horizontal ? round(wallThickness + 2) : 1;
  const { surfaceOffset, surfaceZ, topEdge } = settings;
  const { scoop, hasLabel, labelIssue } = wallAttachments(p, surfaceOffset);
  const insert = !hasLabel ? undefined
    : p.labelStyle === "clip" ? clipFit(p, wallThickness, surfaceZ, activePartitions(p).length > 0)
    : p.labelStyle === "removable" ? insertFit(p, seatInset, wallThickness) : undefined;
  const scoopEnd = scoop > 0 ? -(gridPitch - 0.5) / 2 + wallThickness + scoop : undefined;
  const top = 7 * p.units;
  const lettering = hasLabel && hasLabelText(p) ? p.lettering ?? defaultLettering : undefined;
  const shelfDrop = !insert && topEdge === "stackable" && lettering?.style === "raised" ? lettering.height : 0;
  const ledge = top - 0.1 - shelfDrop;
  const magnet = boxMagnetPocket(p);
  const screw = boxScrewHoles(p);
  const baseZ = Math.max(shoulderZ, p.screws ? screw.depth + 0.1 : 0, p.magnets ? magnet.depth + 0.1 : 0);
  // The relief exposes the label even on a flush insert.
  const cavityFloor = hasLabel && !insert
    ? Math.min(surfaceZ, Math.max(shelfDrop ? baseZ : 6.8, top - 2 - shelfDrop))
    : surfaceZ;
  const textBottom = insert?.reliefBottom ?? ledge - (lettering && lettering.style !== "raised" ? lettering.height : 0);
  const underside = insert?.kind === "clip" ? insert.underside : insert?.reliefBottom ?? ledge - (p.centerRib ? wallThickness : shelfTipThickness);
  const tabUnderside = hasLabel ? underside : undefined;
  const partitionHeight = dividerHeight(p.partition, surfaceOffset, surfaceZ, tabUnderside);

  const ceilingZ = hasLabel ? Math.min(cavityFloor, textBottom) : surfaceZ;
  const maxDepth = ceilingZ - wallThickness;
  const transparent = p.bottomRecess?.material === "transparent";
  const recessLayout = bottomRecessLayout(p, mode, maxRecessSize, magnet, screw, scoopEnd);
  const ceilingOverlap = transparent
    ? Math.min(recessLayout.maxOverlap, Math.max(0, p.bottomRecess?.ceilingOverlap ?? wallThickness))
    : 0;
  const depth = transparent
    ? maxDepth
    : Math.min(maxDepth, Math.max(0.1, p.bottomRecess?.depth ?? maxDepth));
  return {
    ...settings, magnet, screw, hasLabel, labelIssue, insert, ledge, baseZ, lettering, textBottom, cavityFloor, partitionHeight, tabUnderside,
    ceilingZ, ceilingOverlap, maxDepth, depth, wallThickness, maxRecessSize, minWidth, minLength,
    support, vertical, horizontal, scoop, recessLayout,
  };
}
export const scoopRadius = (surfaceOffset: number) => Math.min(14, surfaceOffset * 0.72);
export const glassClearance = 0.2;
export const defaultGlassThickness = 1;
export const guideSkin = 0.65;
const guideOverlap = 1;
const rotation = { left: 0, front: 90, right: 180, back: -90 };
// In increasing local wall coordinates (right to left when viewed from outside).
const neighbors = {
  front: ["right", "left"], right: ["back", "front"],
  back: ["left", "right"], left: ["front", "back"],
} as const;
const endMargin = 5;

function wallBounds(p: Params, mode: "box" | "custom", side: Side) {
  const { surfaceOffset, surfaceZ, topEdge } = boxSettings(p, mode);
  const stackable = topEdge === "stackable";
  const nominal = 7 * p.units;
  const top = nominal + (stackable ? stackingLipHeight : 0);
  const horizontal = side === "front" || side === "back";
  const half = ((horizontal ? p.cols : p.rows) * gridPitch - 0.5) / 2;
  const outer = -((horizontal ? p.rows : p.cols) * gridPitch - 0.5) / 2;
  return { surfaceOffset, surfaceZ, stackable, nominal, top, half, outer };
}

export function openEndFit(p: Params, mode: "box" | "custom", side: Side) {
  const { surfaceZ, top, half, outer } = wallBounds(p, mode, side);
  const feature = p.walls?.[side];
  const requested = feature?.kind === "open" ? feature.cornerRadius ?? 0 : 0;
  const ends = neighbors[side].map(s => p.walls?.[s]?.kind !== "open");
  // Share the run between opposing ends. A new neighboring wall feature
  // must still fit a minimum-width pane and its guides.
  const reserve = 3 + 2 * (guideOverlap + glassClearance);
  const maxRun = -outer - endMargin - reserve / 2;
  const maxRadius = ends.some(Boolean) ? Math.min(round(top - surfaceZ), maxRun) : 0;
  return { ends, half, top, surfaceZ, maxRadius, radius: Math.min(requested, maxRadius) };
}

// Inner face of a straight wall, in (inset from outside, height) coordinates.
// The cavity loft and window cuts share these cross sections.
export function wallProfile(floor: number, top: number, stackable: boolean, wallThickness = defaultWallThickness): Pt[] {
  if (!stackable) return [[wallThickness, floor], [wallThickness, top]];
  const sections: Pt[] = [];
  if (floor < top) {
    const supportStart = top - (seatInset - wallThickness);
    sections.push([Math.max(wallThickness, seatInset - (top - floor)), floor]);
    if (supportStart < top && floor < supportStart - 1e-7) sections.push([wallThickness, supportStart]);
  }
  return [...sections, [seatInset, top], [1.9, top + 0.7], [1.9, top + 2.5], [crownThickness, top + stackingLipHeight]];
}

export function wallArea(p: Params, mode: "box" | "custom", side: Side) {
  const wallThickness = wallWidth(p);
  const { surfaceZ, surfaceOffset, stackable, nominal, top, half, outer } = wallBounds(p, mode, side);
  const { scoop, hasLabel } = wallAttachments(p, surfaceOffset);
  const margin = (neighbor: Side) => {
    if (p.walls?.[neighbor]?.kind === "open") return endMargin + openEndFit(p, mode, neighbor).radius;
    if (neighbor === "front") return Math.max(endMargin, scoop + wallThickness + 1);
    if (neighbor === "back" && hasLabel)
      return p.labelStyle === "clip" ? clipWallMargin : labelReach + wallThickness + 1;
    return endMargin;
  };
  const [start, end] = neighbors[side];
  const left = -half + margin(start), right = half - margin(end);
  // Flush inserts expose their exterior down to the shoulder above the feet.
  const defaultBottom = surfaceOffset === 0 || top - surfaceZ <= guideSkin + guideOverlap ? shoulderZ : surfaceZ;
  const pane = side === "front" ? p.walls?.front : undefined;
  const scoopTop = surfaceZ + scoop;
  // Keep the bevel or the full glass stop and guides above the raised sill.
  const highestSill = pane?.kind === "window"
    ? glassTopZ(nominal, stackable, pane.thickness) - guideSkin - 2 * guideOverlap
    : Math.min(nominal - 0.1, top - wallThickness);
  const maxScoopGap = highestSill - scoopTop;
  const aboveScoop = pane && isPane(pane) && pane.aboveScoop && scoop > 0 && maxScoopGap >= 0;
  const bottom = aboveScoop ? scoopTop + Math.min(maxScoopGap, Math.max(0, pane.scoopGap ?? 0)) : defaultBottom;
  let patternBottom = surfaceZ + (side === "front" ? scoop : 0);
  const solidBacking = surfaceOffset === 0 || top - patternBottom < 2;
  if (solidBacking) patternBottom = shoulderZ;
  const needsRelief = solidBacking || (side === "back" && hasLabel && patternBottom < nominal);
  return { left, right, bottom, top, outer, nominal, stackable, patternBottom, needsRelief, wallThickness,
    aboveScoop, maxScoopGap, scoopTop, cutoutBottom: surfaceOffset ? surfaceZ : shoulderZ };
}

type WallArea = ReturnType<typeof wallArea>;
type Pattern = Extract<WallFeature, { kind: "pattern" }>;
type Pane = Extract<WallFeature, { kind: "window" | "transparent" }>;
type Cutout = Extract<WallFeature, { kind: "cutout" }>;

export function isPane(feature: WallFeature): feature is Pane {
  return feature.kind === "window" || feature.kind === "transparent";
}

export function cutoutFit(area: WallArea, cut: Cutout) {
  const maxWidth = area.right - area.left;
  const width = Math.min(maxWidth, Math.max(3, cut.width));
  const maxOffset = (maxWidth - width) / 2;
  const offset = Math.max(-maxOffset, Math.min(maxOffset, cut.offset ?? 0));
  const maxDepth = area.top - area.cutoutBottom;
  const minDepth = Math.min(1, maxDepth);
  const maxBottomOffset = maxDepth - minDepth;
  const requestedDepth = cut.bottomOffset === undefined ? cut.depth ?? maxDepth : maxDepth - cut.bottomOffset;
  const depth = Math.min(maxDepth, Math.max(minDepth, requestedDepth));
  const bottomOffset = maxDepth - depth;
  const bottom = depth === maxDepth ? area.cutoutBottom : area.top - depth;
  const maxAngle = Math.min(60, Math.atan((width / 2 - 0.5) / depth) * 180 / Math.PI);
  const angle = Math.min(maxAngle, Math.max(0, cut.angle ?? 0));
  const a = rad(angle);
  // Each fillet consumes r * tan(half the turn) along the horizontal edge.
  // Reserve a short straight segment on each side and across the bottom.
  const tangent = Math.tan((Math.PI / 2 - a) / 2);
  const halfBase = width / 2 - depth * Math.tan(a);
  const radiusLimit = Math.min((halfBase - 0.1) / tangent, depth * 0.99 / (1 - Math.sin(a)));
  const total = cut.topRadius + cut.bottomRadius;
  const scale = total > radiusLimit ? radiusLimit / total : 1;
  const topRadius = cut.topRadius * scale;
  const bottomRadius = cut.bottomRadius * scale;
  const flatWidth = 2 * (halfBase - (topRadius + bottomRadius) * tangent);
  const clipped = Math.abs(width - cut.width) > 0.005 || Math.abs(depth - requestedDepth) > 0.005
    || Math.abs(offset - (cut.offset ?? 0)) > 0.005
    || Math.abs(angle - (cut.angle ?? 0)) > 0.005 || total > radiusLimit + 0.005;
  return { width, maxWidth, offset, maxOffset, depth, minDepth, maxDepth, bottom, bottomOffset,
    maxBottomOffset, angle, maxAngle, topRadius, bottomRadius, flatWidth, radiusLimit, clipped };
}

export function cutoutPath(area: WallArea, cut: Cutout): (Pt | SideArc)[] {
  const { width, flatWidth, bottom, offset, angle, topRadius, bottomRadius } = cutoutFit(area, cut);
  // The wall prism's local Y points left when the wall is viewed from outside.
  const center = (area.left + area.right) / 2 - offset;
  const { top } = area;
  const a = rad(angle);
  const halfPi = Math.PI / 2;
  const path: (Pt | SideArc)[] = [[center - width / 2, top + 0.1]];
  function corner(u: number, z: number, r: number, from: number, to: number) {
    const point = (t: number): Pt => [center + u + r * Math.cos(t), z + r * Math.sin(t)];
    path.push(point(from));
    if (r > 0) path.push({ center: [center + u, z], mid: point((from + to) / 2), end: point(to) });
  }
  corner(-width / 2, top - topRadius, topRadius, halfPi, a);
  corner(-flatWidth / 2, bottom + bottomRadius, bottomRadius, -Math.PI + a, -halfPi);
  corner(flatWidth / 2, bottom + bottomRadius, bottomRadius, -halfPi, -a);
  corner(width / 2, top - topRadius, topRadius, Math.PI - a, halfPi);
  path.push([center + width / 2, top + 0.1]);
  return path;
}

export function patternLayout(area: WallArea, feature: Pattern) {
  const hex = feature.pattern === "hexagon";
  const minRows = patternSizes[feature.size ?? "medium"];
  const width = area.right - area.left;
  const height = area.top - area.patternBottom;
  const bottomMargin = Math.min(1, height * 0.08);
  const usable = height - bottomMargin;
  // Point-up hexagons and diamonds both nest in the gaps of the preceding row.
  const cellWidth = hex ? Math.sqrt(3) : 2;
  const stepX = cellWidth * 1.22;
  const stepZ = (hex ? 1.5 : 1) * 1.22;
  const radius = Math.min(
    usable / (1 + (minRows - 1) * stepZ),
    width / (cellWidth + (minRows * 2 - 1) * stepX),
  );
  const pitchX = radius * stepX;
  // Center the last row on the crown so each cell cuts an open notch.
  const centerSpan = usable - radius;
  const rows = 1 + Math.floor(centerSpan / (radius * stepZ) + 1e-8);
  const pitchZ = centerSpan / (rows - 1);
  const columns = 1 + Math.floor((width - radius * cellWidth) / pitchX + 1e-8);
  const centers: Pt[] = [];
  for (let row = 0; row < rows; row++) {
    const count = columns - row % 2;
    const z = area.top - (rows - 1 - row) * pitchZ;
    for (let col = 0; col < count; col++) {
      const u = (area.left + area.right) / 2 + (col - (count - 1) / 2) * pitchX;
      centers.push([u, z]);
    }
  }
  const sides = hex ? 6 : 4;
  const polygon: Pt[] = Array.from({ length: sides }, (_, i) => {
    const angle = Math.PI / 2 + 2 * Math.PI * i / sides;
    return [radius * Math.cos(angle), radius * Math.sin(angle)];
  });
  return { polygon, centers };
}

export function maxPaneWidth(area: WallArea, glass: boolean) {
  const guideWidth = glass ? 2 * (glassClearance + guideOverlap) : 0;
  return area.right - area.left - guideWidth;
}

// A saved pane also follows the available span when the footprint changes.
export function fittedPaneWidth(area: WallArea, pane: Pane) {
  return Math.min(pane.width, maxPaneWidth(area, pane.kind === "window"));
}

// Project the visible window openings onto each foot. Right and back wall
// coordinates run opposite to the model axes. Glass edges hide behind guides.
function bottomRecessLayout(
  p: Params, mode: "box" | "custom", maxRecessSize: number,
  magnet: ReturnType<typeof boxMagnetPocket>, screw: ReturnType<typeof boxScrewHoles>, scoopEnd?: number,
) {
  const recess = p.bottomRecess ?? defaultBottomRecess;
  function axis(sides: Side[], preferred: Side | "manual" | undefined, manual: number) {
    const options = [];
    if (recess.matchSides) {
      for (const side of sides) {
        const pane = p.walls?.[side];
        if (!pane || !isPane(pane)) continue;
        const area = wallArea(p, mode, side);
        const size = fittedPaneWidth(area, pane) - (pane.kind === "window" ? 2 * guideOverlap : 0);
        const center = (area.left + area.right) / 2 * (side === "right" || side === "back" ? -1 : 1);
        options.push({ side, size, center });
      }
    }
    const source = preferred === "manual" ? undefined : options.find(o => o.side === preferred) ?? options[0];
    const size = source ? Math.min(source.size, maxRecessSize) : manual;
    const limit = (maxRecessSize - size) / 2;
    const center = source ? Math.max(-limit, Math.min(limit, source.center)) : 0;
    const limited = source && (size !== source.size || center !== source.center);
    return { options, side: source?.side, size, center, limited };
  }
  const width = axis(["front", "back"], recess.widthFrom, recess.width);
  const length = axis(["left", "right"], recess.lengthFrom, recess.length);
  // The scoop ends at the floor tangent, in coordinates local to the front foot.
  // Trim after matching windows so the back edge and all other rows stay fixed.
  const trim = recess.matchScoop && scoopEnd !== undefined
    ? Math.max(0, scoopEnd - (length.center - length.size / 2))
    : 0;
  const frontLength = trim
    ? { size: length.size - trim, center: length.center + trim / 2 }
    : length;
  // Use the tightest ledge across all feet, including off-center window matches.
  function opening({ size, center }: typeof frontLength) {
    const radius = Math.min(2, width.size / 4, size / 4);
    const distance = ([x, y]: Pt) => Math.hypot(
      Math.max(0, Math.abs(x - width.center) - width.size / 2 + radius),
      Math.max(0, Math.abs(y - center) - size / 2 + radius),
    ) - radius;
    const clearance = Math.min(
      p.magnets ? Math.min(...magnet.points.map(distance)) - magnet.diameter / 2 : Infinity,
      p.screws ? Math.min(...screw.points.map(distance)) - screw.diameter / 2 : Infinity,
    );
    return { size, center, radius, clearance };
  }
  const front = opening(frontLength);
  const rear = p.rows > 1 && frontLength.size !== length.size ? opening(length) : undefined;
  const holeClearance = Math.min(front.clearance, rear?.clearance ?? Infinity);
  const margin = Math.min(
    footWidth / 2 - Math.abs(width.center) - width.size / 2,
    footWidth / 2 - Math.abs(length.center) - length.size / 2,
    holeClearance,
  );
  const maxOverlap = Math.max(0, Math.floor(margin * 100 + 1e-7) / 100);
  return { width, length, frontLength: front, rear, holeClearance, maxOverlap };
}

export function checkMountingClearance(p: Params, interior: ReturnType<typeof boxInterior>) {
  const { recessLayout, wallThickness, magnet, screw } = interior;
  for (const [enabled, name, holes, { points, diameter, pitch }] of [
    [p.magnets, "magnet", "pockets", magnet],
    [p.screws, "screw", "holes", screw],
  ] as const) {
    if (!enabled || points.length === 1) continue;
    const maxPitch = round(footWidth - diameter - 1);
    if (pitch > maxPitch)
      throw Error(`Reduce ${name} pitch to ${maxPitch} mm or less to leave 0.5 mm at the foot edge.`);
    for (const [i, [x, y]] of points.entries()) {
      for (let j = 0; j < i; j++) {
        const [u, v] = points[j];
        if (Math.hypot(x - u, y - v) < diameter + 0.5 - 1e-8)
          throw Error(`Increase ${name} pitch or reduce diameter to leave 0.5 mm between ${holes}.`);
      }
    }
  }
  if (p.magnets && p.screws) {
    // A screw pilot can share the center of a pocket. Separate cuts need a wall.
    const minDistance = (magnet.diameter + screw.diameter) / 2 + 0.5;
    for (const [x, y] of magnet.points)
      for (const [u, v] of screw.points) {
        const distance = Math.hypot(x - u, y - v);
        if (distance > 0 && distance < minDistance - 1e-8)
          throw Error("Leave 0.5 mm between screw holes and magnet pockets, or match their patterns and pitch to align the centers.");
      }
  }
  if (!p.bottomRecess?.enabled || recessLayout.holeClearance >= wallThickness) return;
  const centerPocket = p.magnets && magnet.points.some(([x, y]) => x === 0 && y === 0);
  const centerScrew = p.screws && screw.points.some(([x, y]) => x === 0 && y === 0);
  if (centerPocket || centerScrew) {
    const counts = [centerPocket && "an even pocket count", centerScrew && "an even screw hole count"];
    throw Error(`The bottom recess overlaps the center. Try ${counts.filter(Boolean).join(" and ")} or disable the recess.`);
  }
  throw Error(`Reduce the bottom recess width or length to leave ${wallThickness} mm around the mounting holes.`);
}

// Find where a rectangular pane first enters the stacking socket. Its inner
// face can sit anywhere in the guide, including against the inner rail.
function stackingLimit(nominal: number, innerDepth: number) {
  const rim = wallProfile(nominal, nominal, true);
  if (innerDepth >= rim[0][0]) return nominal;
  for (let i = 1; i < rim.length; i++) {
    const [inset, z] = rim[i];
    if (inset >= innerDepth) continue;
    const [previousInset, previousZ] = rim[i - 1];
    return previousZ + (z - previousZ) * (previousInset - innerDepth) / (previousInset - inset);
  }
  return rim[rim.length - 1][1];
}

function glassTopZ(nominal: number, stackable: boolean, thickness = defaultGlassThickness) {
  return stackable
    ? stackingLimit(nominal, guideSkin + thickness + 2 * glassClearance) - glassClearance
    : nominal;
}

export function glassWindowFit(area: WallArea, thickness = defaultGlassThickness, paneHeight?: number) {
  const slotDepth = thickness + 2 * glassClearance;
  const glassTop = glassTopZ(area.nominal, area.stackable, thickness);
  // On shallow boxes lower the sill locally so the shortened pane still
  // engages the side guides, keeping the recess above the tapered feet.
  const lowest = area.stackable
    ? Math.max(shoulderZ, Math.min(area.bottom, glassTop - guideSkin - 2 * guideOverlap))
    : area.bottom;
  // Keep the slide-in slot open at the top and the stop below the stacking seat.
  const maxHeight = glassTop - (lowest + guideSkin);
  const minHeight = Math.min(maxHeight, Math.max(2 * guideOverlap, glassTop - area.nominal + 0.1));
  const cutHeight = Math.min(maxHeight, Math.max(minHeight, paneHeight ?? maxHeight));
  const seatZ = glassTop - cutHeight;
  return { bottom: seatZ - guideSkin, seatZ, slotDepth, cutHeight, minHeight, maxHeight };
}

export function paneFit(area: WallArea, pane: Pane) {
  if (pane.kind === "window") {
    const fit = glassWindowFit(area, pane.thickness, pane.paneHeight);
    return { bottom: fit.seatZ, top: fit.seatZ + fit.cutHeight, height: fit.cutHeight,
      minHeight: fit.minHeight, maxHeight: fit.maxHeight, offset: 0, maxOffset: 0 };
  }
  const maxHeight = area.top - area.bottom;
  const minHeight = Math.min(1, maxHeight);
  const height = Math.min(maxHeight, Math.max(minHeight, pane.paneHeight ?? maxHeight));
  // Fit the height first. The offset moves the whole pane inward from its fixed edge.
  const maxOffset = maxHeight - height;
  const offset = Math.min(maxOffset, Math.max(0, pane.verticalOffset ?? 0));
  const below = pane.fixedEdge === "top" ? maxOffset - offset : offset;
  const bottom = area.bottom + below;
  const top = below === maxOffset ? area.top : bottom + height;
  return { bottom, top, height, minHeight, maxHeight, offset, maxOffset };
}

export function applyWallFeature<S>(
  body: S, p: Params, mode: "box" | "custom", side: Side, feature: WallFeature,
  k: PresetKernel<S>,
): S {
  const area = wallArea(p, mode, side);
  const { left, right, bottom, top, outer, wallThickness } = area;
  const center = (left + right) / 2;
  const orient = (shape: S) => rotation[side] ? k.rotateZ(shape, rotation[side]) : shape;
  const block = (width: number, lo: number, hi: number, from: number, to: number) =>
    orient(k.block([outer + from, center - width / 2, lo], [outer + to, center + width / 2, hi]));

  if (feature.kind === "open") {
    const { surfaceZ, ends, half, radius: r } = openEndFit(p, mode, side);
    if (surfaceZ >= top) return body;
    // Remove the curved returns as well as the straight wall and stacking lip.
    // Use the entire footprint, independent of the margins for panes and patterns.
    const edge = outer + openEndInset;
    body = k.cut(body, orient(k.block([outer - 0.1, -half - 0.1, surfaceZ], [edge, half + 0.1, top + 0.1])));
    if (!r) return body;

    // A quarter circle in the side elevation, tangent to the new end and the rim.
    // Restrict each cut to one side rail so dividers keep their square ends.
    const depth = area.stackable ? seatInset : wallThickness;
    const path: (Pt | SideArc)[] = [
      [edge - 0.1, top - r], [edge, top - r],
      { center: [edge + r, top - r], end: [edge + r, top],
        mid: [edge + r - r / Math.SQRT2, top - r + r / Math.SQRT2] },
      [edge + r, top + 0.1], [edge - 0.1, top + 0.1],
    ];
    for (const [i, present] of ends.entries()) {
      if (!present) continue;
      const cutter = k.sidePrism(path, i === 0 ? half - depth : -half - 0.1, depth + 0.1);
      body = k.cut(body, side === "front" ? cutter : k.rotateZ(cutter, rotation[side] - 90));
    }
    return body;
  }

  if (feature.kind === "cutout") {
    const depth = area.stackable ? seatInset : wallThickness;
    return k.cut(body, orient(k.sidePrism(cutoutPath(area, feature), outer - 0.1, depth + 0.1)));
  }

  if (feature.kind === "pattern") {
    const { centers, polygon } = patternLayout(area, feature);
    const through = feature.finish === "through";
    const depth = area.stackable ? seatInset : wallThickness;
    if (through && area.needsRelief) {
      // Give holes backed by the floor or label shelf a top-open exit.
      body = k.cut(body, block(right - left, area.patternBottom, top + 0.1, depth, depth + 1));
    }
    const cell = k.sidePrism(polygon, outer - 0.1, 0.1 + (through ? depth : 0.4));
    const cutters = centers.map(([u, z]) => k.copyAt(cell, [0, u, z]));
    return k.cut(body, orient(k.group(cutters)));
  }

  const glass = feature.kind === "window";
  const width = fittedPaneWidth(area, feature);
  if (!glass) {
    // Both cross sections use the same outer face. Only trim material from
    // the wall itself so a nearby shelf or divider keeps its geometry.
    const section = (inside: Pt[]) => {
      const path: Pt[] = [[outer, bottom]];
      for (const [inset, z] of inside) path.push([outer + inset, z]);
      path.push([outer, top]);
      const prism = k.sidePrism(path, -center - width / 2, width);
      return side === "front" ? prism : k.rotateZ(prism, rotation[side] - 90);
    };
    const wall = section(wallProfile(bottom, area.nominal, area.stackable, wallThickness));
    const fit = paneFit(area, feature);
    if (fit.top < top) {
      // A framed pane follows the wall profile, leaving the original rim intact.
      const panel = k.intersect(wall, block(width, fit.bottom, fit.top, 0, seatInset));
      return k.pane(body, panel, side);
    }
    const bevel = wallThickness - crownThickness;
    const pane = section([[wallThickness, bottom], [wallThickness, top - bevel], [crownThickness, top]]);
    if (fit.bottom > bottom) {
      const clip = block(width, fit.bottom, top, 0, seatInset);
      const panel = k.intersect(pane, clip);
      return k.pane(k.cut(body, k.cut(k.intersect(wall, clip), panel)), panel, side);
    }
    return k.pane(k.cut(body, k.cut(wall, pane)), pane, side);
  }

  const slot = width + 2 * glassClearance;
  const fit = glassWindowFit(area, feature.thickness, feature.paneHeight);
  const { seatZ, slotDepth } = fit;
  const guideDepth = slotDepth + 2 * guideSkin;
  // Above the stacking seat the original wall already has the exact socket
  // cross section. Only cut that material; build the thicker guides below it.
  const stock = block(slot + 2 * guideOverlap, fit.bottom, area.nominal, 0, guideDepth);
  body = k.fuse(body, stock);
  const opening = block(width - 2 * guideOverlap, seatZ + guideOverlap, top + 0.1, -0.1, Math.max(seatInset, guideDepth) + 0.1);
  const groove = block(slot, seatZ, top + 0.1, guideSkin, guideSkin + slotDepth);
  return k.cut(k.cut(body, opening), groove);
}
