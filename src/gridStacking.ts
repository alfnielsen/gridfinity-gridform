import type { GridFeature, Wall } from "./gridform-model";
import { gridPitch, round, stackingLipHeight, type Params, type Side, type Vec } from "./model";
import type { PresetKernel, Section } from "./presetSolid";
import { shoulderZ, wallProfile } from "./wallFeatures";

export type StackableBottom = Extract<GridFeature, { kind: "stackable-bottom" }>;

export function stackableBottom(p: Params) {
  return p.gridFeatures?.find((f): f is StackableBottom =>
    f.kind === "stackable-bottom" && !f.suppressed);
}

// One cell for a box foot, or the whole cell array for a grid perimeter.
// In both cases the outside taper has the same clearance and corner radii.
export function footProfile(width: number, depth: number): Section[] {
  return [
    [width - 6.4, depth - 6.4, 0.8, 0],
    [width - 4.8, depth - 4.8, 1.6, 0.8],
    [width - 4.8, depth - 4.8, 1.6, 2.6],
    [width - 0.5, depth - 0.5, 3.75, shoulderZ],
  ];
}

// Width and depth here are the outside dimensions of the receiving box.
export function socketProfile(w: number, d: number, top: number, floor: number, wall: number): Section[] {
  const sections = wallProfile(floor, top, true, wall).map(([inset, z]): Section =>
    [w - 2 * inset, d - 2 * inset, 3.75 - inset, z]);
  const crown = sections[sections.length - 1];
  return [...sections, [crown[0], crown[1], crown[2], crown[3] + 0.2]];
}

type Region = [Vec, Vec];
export const cornerLength = 12;
export const railDepth = 5.6;
export const bevelHeight = 6;
export const holderHeightRange = [stackingLipHeight + 1, 200] as const;
export const minHolderReach = 8;
export const joinedSectionLength = gridPitch - 2 * cornerLength;
// Keep 5 mm clear on either side of every possible box seam.
export const sectionLengthRange = [2, gridPitch - 10] as const;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export function sectionLength(bottom: StackableBottom) {
  return clamp(bottom.sectionLength ?? 14, ...sectionLengthRange);
}

export function holderFit(w: number, d: number, wall: Wall) {
  const height = round(clamp(wall.holderHeight ?? bevelHeight + stackingLipHeight, ...holderHeightRange));
  const seat = round(height - stackingLipHeight);
  const requested = wall.holderReach ?? cornerLength;
  const linked = typeof requested === "number";
  // Leave at least 1 mm between opposing holders, even after a resize.
  const horizontal = Math.floor((w - 1) * 50) / 100;
  const vertical = Math.floor((d - 1) * 50) / 100;
  const max = { front: horizontal, back: horizontal, left: vertical, right: vertical };
  const sharedMax = Math.min(horizontal, vertical);
  const fit = (side: Side) => linked
    ? clamp(requested, minHolderReach, sharedMax)
    : clamp(requested[side], minHolderReach, max[side]);
  const reach = { front: fit("front"), back: fit("back"), left: fit("left"), right: fit("right") };
  const changeReach = (side: Side, value: number) =>
    linked ? value : { ...requested, [side]: value };
  return { height, seat, overhang: seat < railDepth, linked, reach, max, sharedMax, changeReach };
}

export function holderRegions(w: number, d: number, wall: Wall, z: number): Region[] {
  if (!wall.cornerLayerHolder) return [];
  const { height, reach } = holderFit(w, d, wall);
  const regions: Region[] = [];
  const t = wall.thickness;
  for (const x of ["left", "right"] as const) {
    if (!wall.sides.includes(x)) continue;
    for (const y of ["front", "back"] as const) {
      if (!wall.sides.includes(y)) continue;
      const x0 = x === "left" ? -w / 2 - t : w / 2 - reach[y];
      const y0 = y === "front" ? -d / 2 - t : d / 2 - reach[x];
      regions.push([[x0, y0, z], [x0 + reach[y] + t, y0 + reach[x] + t, z + height]]);
    }
  }
  return regions;
}

function clip<S>(k: PresetKernel<S>, shape: S, regions: Region[]) {
  const masks = regions.map(([lo, hi]) => k.block(lo, hi));
  return k.intersect(shape, masks.length === 1 ? masks[0] : k.group(masks));
}

export function addHolders<S>(
  k: PresetKernel<S>, rim: S, w: number, d: number, innerRadius: number, wall: Wall, z: number,
) {
  const regions = holderRegions(w, d, wall, z);
  if (!regions.length) return rim;
  const t = wall.thickness;
  const fit = holderFit(w, d, wall);
  const seat = z + fit.seat;
  // Slope inward above the wall, then leave a horizontal shelf under the
  // foot. The upper lip doubles as a bearing surface for a flat grid.
  const stock = k.prism(w + 2 * t, d + 2 * t, Math.min(wall.radius, innerRadius + t), z, fit.height);
  // Taller holders extend the straight wall below the supporting bevel.
  const relief: Section[] = [[w, d, innerRadius, z]];
  if (fit.seat > bevelHeight) relief.push([w, d, innerRadius, seat - bevelHeight]);
  relief.push([w - 2 * railDepth, d - 2 * railDepth, 1.5, seat]);
  const socket = k.profile(socketProfile(w - 0.5, d - 0.5, seat, seat, t));
  const supports = k.cut(k.cut(stock, k.profile(relief)), socket);
  return k.fuse(rim, clip(k, supports, regions));
}

export function bottomRegions(p: Params, bottom: StackableBottom, z: number): Region[] {
  const w = p.cols * gridPitch, d = p.rows * gridPitch;
  const low = z - shoulderZ;
  if (bottom.style === "full-edges") return [[[-w / 2, -d / 2, low], [w / 2, d / 2, z]]];

  const half = bottom.style === "box-fitting" ? sectionLength(bottom) / 2 : 0;
  // When the end sections reach the corner feet, combine their masks.
  // Overlapping blocks would make an invalid compound in the CAD kernel.
  const joined = half * 2 >= joinedSectionLength;
  const end = joined ? gridPitch / 2 + half : cornerLength;
  function ends(span: number) {
    const r = span / 2;
    return end >= r ? [[-r, r]] : [[-r, end - r], [r - end, r]];
  }
  const regions: Region[] = [];
  for (const [x0, x1] of ends(w))
    for (const [y0, y1] of ends(d))
      regions.push([[x0, y0, low], [x1, y1, z]]);
  if (!half) return regions;
  const skip = joined ? 1 : 0;
  for (let i = skip; i < p.cols - skip; i++) {
    const x = (i + 0.5) * gridPitch - w / 2;
    for (const y of [-d / 2, d / 2 - railDepth])
      regions.push([[x - half, y, low], [x + half, y + railDepth, z]]);
  }
  for (let i = skip; i < p.rows - skip; i++) {
    const y = (i + 0.5) * gridPitch - d / 2;
    for (const x of [-w / 2, w / 2 - railDepth])
      regions.push([[x, y - half, low], [x + railDepth, y + half, z]]);
  }
  return regions;
}

export function bottomRails<S>(k: PresetKernel<S>, p: Params, bottom: StackableBottom) {
  const w = p.cols * gridPitch, d = p.rows * gridPitch;
  const ring = k.cut(
    k.profile(footProfile(w, d)),
    k.prism(w - 2 * railDepth, d - 2 * railDepth, 1.5, -0.1, shoulderZ + 0.2),
  );
  return bottom.style === "full-edges" ? ring : clip(k, ring, bottomRegions(p, bottom, shoulderZ));
}
