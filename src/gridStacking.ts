import type { GridFeature, Wall } from "./gridform-model";
import { gridPitch, stackingLipHeight, type Params, type Vec } from "./model";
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
const cornerLength = 12;
const railDepth = 5.6;
export const holderSeat = 6;
export const holderHeight = holderSeat + stackingLipHeight;

// Only actual wall junctions can carry a holder. Use the same corner span
// for the mating underside, including on a single-row or single-cell grid.
function corners(w: number, d: number, low: number, high: number, wall?: Wall): Region[] {
  const regions: Region[] = [];
  const t = wall?.thickness ?? 0;
  for (const x of [-1, 1]) {
    if (wall && !wall.sides.includes(x < 0 ? "left" : "right")) continue;
    for (const y of [-1, 1]) {
      if (wall && !wall.sides.includes(y < 0 ? "front" : "back")) continue;
      const x0 = x < 0 ? -w / 2 - t : w / 2 - cornerLength;
      const y0 = y < 0 ? -d / 2 - t : d / 2 - cornerLength;
      regions.push([[x0, y0, low], [x0 + cornerLength + t, y0 + cornerLength + t, high]]);
    }
  }
  return regions;
}

export function holderRegions(w: number, d: number, wall: Wall, z: number) {
  return wall.cornerLayerHolder ? corners(w, d, z, z + holderHeight, wall) : [];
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
  const seat = z + holderSeat;
  // Slope inward above the wall, then leave a horizontal shelf under the
  // foot. The upper lip doubles as a bearing surface for a flat grid.
  const stock = k.prism(w + 2 * t, d + 2 * t, Math.min(wall.radius, innerRadius + t), z, holderHeight);
  const relief = k.profile([
    [w, d, innerRadius, z],
    [w - 2 * railDepth, d - 2 * railDepth, 1.5, seat],
  ]);
  const socket = k.profile(socketProfile(w - 0.5, d - 0.5, seat, seat, t));
  const supports = k.cut(k.cut(stock, relief), socket);
  return k.fuse(rim, clip(k, supports, regions));
}

export function bottomRegions(p: Params, style: StackableBottom["style"], z: number): Region[] {
  const w = p.cols * gridPitch, d = p.rows * gridPitch;
  const low = z - shoulderZ;
  if (style === "full-edges") return [[[-w / 2, -d / 2, low], [w / 2, d / 2, z]]];
  const regions = corners(w, d, low, z);
  if (style === "box-fitting") {
    // A third of a cell centered on each pitch leaves both sides of
    // every possible box seam clear, even at the ends of a 1x1 grid.
    const half = gridPitch / 6;
    for (const y of [-d / 2, d / 2 - railDepth]) {
      for (let i = 0; i < p.cols; i++) {
        const x = (i + 0.5) * gridPitch - w / 2;
        regions.push([[x - half, y, low], [x + half, y + railDepth, z]]);
      }
    }
    for (const x of [-w / 2, w / 2 - railDepth]) {
      for (let i = 0; i < p.rows; i++) {
        const y = (i + 0.5) * gridPitch - d / 2;
        regions.push([[x, y - half, low], [x + railDepth, y + half, z]]);
      }
    }
  }
  return regions;
}

export function bottomRails<S>(k: PresetKernel<S>, p: Params, bottom: StackableBottom) {
  const w = p.cols * gridPitch, d = p.rows * gridPitch;
  const ring = k.cut(
    k.profile(footProfile(w, d)),
    k.prism(w - 2 * railDepth, d - 2 * railDepth, 1.5, -0.1, shoulderZ + 0.2),
  );
  return bottom.style === "full-edges" ? ring : clip(k, ring, bottomRegions(p, bottom.style, shoulderZ));
}
