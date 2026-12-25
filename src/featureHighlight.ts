import { bottomRegions, hasWallFoot, holderRegions, stackingBorder } from "./gridStacking";
import { stepsFor } from "./model";
import { boxFeatureList, boxId, isSuppressed, isWallSide } from "./boxFeatures";
import {
  gridBounds,
  gridRise,
  gridFeatureList,
  gridJunctions,
  handleFit,
  railProfile,
  socketBase,
  socketHeight,
} from "./gridFeatures";
import { activeFloor, cornerTabs, hardwareLayout, isHardware } from "./gridHardware";
import {
  gridPitch,
  stackingLipHeight,
  type ModelMesh,
  type Params,
  type Project,
  type Side,
  type Vec,
} from "./model";
import {
  boxInterior,
  dividerHeight,
  labelReach,
  partitionSpan,
  openEndFit,
  openEndInset,
  seatInset,
  shoulderZ,
} from "./wallFeatures";

type Region = [Vec, Vec];
// Return the individual hole's identity. A surface triangle spanning several
// holes belongs to the intervening floor, even if all its corners touch holes.
type Test = (x: number, y: number, z: number) => number | undefined;
const tolerance = 0.005;

// Clip existing surface triangles at feature boundaries. This also handles long
// triangles shared by adjacent features, e.g. a flat rim and the outside wall.
function clip(out: number[], points: Vec[], [low, high]: Region) {
  for (let axis = 0; axis < 3; axis++) {
    if (
      points.every((p) => p[axis] < low[axis] - tolerance) ||
      points.every((p) => p[axis] > high[axis] + tolerance)
    )
      return;
  }
  for (let axis = 0; axis < 3; axis++) {
    for (const sign of [1, -1]) {
      const bound = sign === 1 ? low[axis] : high[axis];
      const inside = (p: Vec) => sign * (p[axis] - bound) >= -tolerance;
      if (points.every(inside)) continue;
      const next: Vec[] = [];
      let a = points[points.length - 1];
      for (const b of points) {
        if (inside(a) !== inside(b)) {
          const t = Math.min(
            1,
            Math.max(0, (bound - a[axis]) / (b[axis] - a[axis])),
          );
          next.push(a.map((v, i) => v + t * (b[i] - v)) as Vec);
        }
        if (inside(b)) next.push(b);
        a = b;
      }
      if (next.length < 3) return;
      points = next;
    }
  }
  for (let i = 2; i < points.length; i++)
    out.push(...points[0], ...points[i - 1], ...points[i]);
}

// Transform a local interval along a wall and its outward normal to XYZ.
function sideRegion(
  side: Side,
  cx: number,
  cy: number,
  w: number,
  h: number,
  along: number,
  span: number,
  inner: number,
  outer: number,
  z0: number,
  z1: number,
): Region {
  const horizontal = side === "front" || side === "back";
  const sign = side === "front" || side === "left" ? -1 : 1;
  const mid = (horizontal ? h : w) / 2 + (inner + outer) / 2;
  const x = cx + (horizontal ? -sign * along : sign * mid);
  const y = cy + (horizontal ? sign * mid : sign * along);
  const dx = (horizontal ? span : outer - inner) / 2,
    dy = (horizontal ? outer - inner : span) / 2;
  return [
    [x - dx, y - dy, z0],
    [x + dx, y + dy, z1],
  ];
}

function gridMask(p: Params, id: string): Region[] | Test {
  const f = gridFeatureList(p).find((f) => f.id === id);
  if (!f || f.suppressed) return [];
  const { width: w, depth: h, cx, cy } = gridBounds(p);
  const floor = activeFloor(p);
  const plans = hardwareLayout(p);
  const rise = gridRise(p, plans);
  const deck = rise + (floor?.thickness ?? 0);
  const top = deck + socketHeight;
  const width = p.cols * gridPitch,
    height = p.rows * gridPitch;
  if (f.kind === "minimal-filament") {
    const { junctionReach, railEnvelopeRadius, socketEnvelope, reliefWidth, reliefRadius } = railProfile(f);
    const stride = p.cols + 1;
    const holes = new Set(gridJunctions(p).map(([i, j]) => i + j * stride));
    const straight = reliefWidth / 2 - reliefRadius;
    const [, mid, shoulder] = socketEnvelope;
    const center = (gridPitch - mid[0]) / 2 + mid[2];
    return (x, y, z) => {
      if (z < rise - tolerance || z > top + tolerance) return;
      const u = x + width / 2, v = y + height / 2;
      const i = Math.round(u / gridPitch), j = Math.round(v / gridPitch);
      const key = i + stride * j;
      if (holes.has(key)) {
        const dx = Math.abs(u - i * gridPitch), dy = Math.abs(v - j * gridPitch);
        const height = Math.max(0, z - deck);
        const radius = mid[2] - Math.max(0, mid[3] - height) + Math.max(0, height - shoulder[3]);
        const distance = (c: number) => Math.hypot(Math.max(0, c - dx), Math.max(0, c - dy));
        if (Math.max(dx, dy) <= junctionReach + tolerance &&
            distance(center) >= radius - 0.05 &&
            distance(railEnvelopeRadius) >= railEnvelopeRadius - 0.1) return key;
      }
      if (z < deck - tolerance || u < 0 || u > width || v < 0 || v > height) return;
      // Allow for the chord error of the rounded rails in the fast preview.
      const inset = (a: number) => Math.max(0, Math.abs(a % gridPitch - gridPitch / 2) - straight);
      const distance = Math.hypot(inset(u), inset(v));
      if (distance <= reliefRadius + tolerance && distance >= reliefRadius - 0.1)
        return -1 - Math.floor(u / gridPitch) - stride * Math.floor(v / gridPitch);
    };
  }
  if (f.kind === "floor")
    return [
      f.includeOffsets
        ? [
            [cx - w / 2, cy - h / 2, rise],
            [cx + w / 2, cy + h / 2, deck],
          ]
        : [
            [-width / 2, -height / 2, rise],
            [width / 2, height / 2, deck],
          ],
    ];
  if (f.kind === "offset") {
    const regions: Region[] = [];
    const x0 = cx - w / 2,
      x1 = cx + w / 2,
      y0 = cy - h / 2,
      y1 = cy + h / 2;
    if (f.offsets.left)
      regions.push([
        [x0, y0, deck],
        [-width / 2, y1, top],
      ]);
    if (f.offsets.right)
      regions.push([
        [width / 2, y0, deck],
        [x1, y1, top],
      ]);
    if (f.offsets.front)
      regions.push([
        [-width / 2, y0, deck],
        [width / 2, -height / 2, top],
      ]);
    if (f.offsets.back)
      regions.push([
        [-width / 2, height / 2, deck],
        [width / 2, y1, top],
      ]);
    return regions;
  }
  if (f.kind === "stackable-bottom") {
    // Exclude the coplanar underside of the floor between the rails.
    const rails = bottomRegions(p, f, rise);
    for (const [, hi] of rails) hi[2] -= 2 * tolerance;
    return rails;
  }
  if (f.kind === "wall") {
    const sides = f.sides.map((side) =>
      sideRegion(
        side,
        cx,
        cy,
        w,
        h,
        0,
        Math.max(w, h) + 2 * f.thickness,
        0,
        f.thickness,
        rise,
        top + f.height,
      ),
    );
    if (hasWallFoot(f)) {
      for (const side of f.sides)
        sides.push(sideRegion(side, cx, cy, w, h, 0, Math.max(w, h) + 2 * f.thickness,
          -stackingBorder, 0, rise, rise + shoulderZ));
    }
    for (const [lo, hi] of holderRegions(w, h, f, top + f.height))
      sides.push([[lo[0] + cx, lo[1] + cy, lo[2]], [hi[0] + cx, hi[1] + cy, hi[2]]]);
    return sides;
  }
  if (f.kind === "handle") {
    const fit = handleFit(p, f);
    if (fit.issue) return [];
    const bottom = f.style === "cutout"
      ? top + fit.openingBottom
      : fit.attached ? top + fit.attached.height : rise;
    const end = top + fit.outerTop;
    const region = (span: number, low: number, high: number, reach = fit.depthOut) =>
      sideRegion(
        f.side, cx, cy, w, h, fit.offset, span, 0,
        reach, low, high,
      );
    const extra: Region[] = [];
    const { tab, bend } = fit;
    if (tab) {
      for (const x of tab.centers) extra.push(sideRegion(
        f.side, cx, cy, w, h, fit.offset + x, tab.width, tab.inner,
        tab.outer, top + tab.low, top + tab.high,
      ));
    }
    if (bend) {
      const joint = top + bend.wallHeight;
      const length = Math.max(0, end - joint);
      const reach = bend.pivot - fit.bendRadius * bend.cos + length * bend.sin;
      const high = joint + bend.pivot * bend.sin + length * bend.cos;
      extra.push(region(Math.max(bend.width, fit.outerWidth), joint, high, reach));
      if (f.style !== "cutout") {
        if (!fit.attached) extra.push(region(bend.width, bottom, joint));
        return extra;
      }
    }
    if (fit.hasStem) {
      const shoulder = end - fit.headHeight;
      return [
        ...extra,
        region(fit.stemWidth, bottom, shoulder),
        region(fit.outerWidth, shoulder, end),
      ];
    }
    return [...extra, region(fit.outerWidth, bottom, end)];
  }
  if (!floor || !isHardware(f)) return [];
  const plan = plans.find((plan) => plan.feature.id === id);
  if (!plan) return [];
  const { points, tabCenters } = plan;
  const r =
    (f.kind === "mounts" && f.seat !== "plain" ? f.head : f.diameter) / 2 +
    tolerance;
  const low =
    f.kind === "magnets"
      ? deck - f.depth
      : f.kind === "feet" && f.style === "printed"
        ? rise - f.height
        : rise;
  const high =
    f.kind === "feet" ? rise + (f.style === "recess" ? f.depth : 0) : deck;
  // Hardware clearances keep each pocket within a single cell.
  const key = (x: number, y: number) =>
    Math.floor((x + width / 2) / gridPitch) +
    p.cols * Math.floor((y + height / 2) / gridPitch);
  if (f.kind === "mounts" && f.layout === "tabs") {
    const { offset, radius } = cornerTabs(f);
    const centers = new Map(tabCenters.map((pt) => [key(...pt), pt]));
    return (x, y, z) => {
      if (z < low - tolerance || z > high + tolerance) return;
      const cell = key(x, y), center = centers.get(cell);
      if (!center) return;
      const dx = x - center[0], dy = y - center[1];
      if (Math.max(Math.abs(dx), Math.abs(dy)) > socketBase[0] / 2 + tolerance) return;
      // Only the inward corner is round. The other two edges meet the rails.
      if (Math.hypot(Math.max(0, offset - Math.abs(dx)), Math.max(0, offset - Math.abs(dy))) <= radius + tolerance)
        return 4 * cell + (dx > 0 ? 1 : 0) + (dy > 0 ? 2 : 0);
    };
  }
  const cells = new Map<number, number[]>();
  points.forEach(([x, y], i) => {
    const cell = key(x, y);
    const list = cells.get(cell) ?? [];
    list.push(i);
    cells.set(cell, list);
  });
  return (x, y, z) => {
    if (z < low - tolerance || z > high + tolerance) return;
    return cells
      .get(key(x, y))
      ?.find((i) => (x - points[i][0]) ** 2 + (y - points[i][1]) ** 2 <= r * r);
  };
}

function boxMask(
  p: Params,
  mode: "box" | "custom",
  id: string,
): Region[] | Test {
  const f = boxFeatureList(p, mode).find((f) => boxId(f) === id);
  if (!f || isSuppressed(f)) return [];
  const w = p.cols * gridPitch - 0.5,
    h = p.rows * gridPitch - 0.5,
    top = p.units * 7;
  const {
    surfaceZ: z,
    wallThickness: t,
    topEdge,
    tabUnderside,
    surfaceOffset,
    recessLayout,
    magnet,
    screw,
    depth,
    cavityFloor,
    ledge,
    lettering,
    hasLabel,
    insert,
    scoop,
  } = boxInterior(p, mode);
  const edgeZ = topEdge === "stackable" ? top : top - t;
  const topZ = top + stackingLipHeight;
  if (f.partition) {
    const part = f.partition;
    const center =
      partitionSpan(p, part.direction) * (part.position / 100 - 0.5);
    const end = z + dividerHeight(part, surfaceOffset, z, tabUnderside);
    if (end <= z) return [];
    return [
      part.direction === "front-back"
        ? [
            [center - t / 2, -h / 2 + t, z],
            [center + t / 2, h / 2 - t, end],
          ]
        : [
            [-w / 2 + t, center - t / 2, z],
            [w / 2 - t, center + t / 2, end],
          ],
    ];
  }
  if (isWallSide(f.kind) && p.walls?.[f.kind]?.kind === "open") {
    const side = f.kind;
    const { radius, half, ends, top } = openEndFit(p, mode, side);
    const regions = [sideRegion(side, 0, 0, w, h, 0, 2 * half, -openEndInset, 0, shoulderZ, top)];
    const depth = topEdge === "stackable" ? seatInset : t;
    if (radius) ends.forEach((present, i) => {
      if (present) regions.push(sideRegion(side, 0, 0, w, h,
        (i ? -1 : 1) * (half - depth / 2), depth, -openEndInset - radius, -openEndInset, top - radius, top));
    });
    return regions;
  }
  if (f.kind === "walls" || f.kind === "edge" || isWallSide(f.kind)) {
    const sides: Side[] = isWallSide(f.kind)
      ? [f.kind]
      : ["front", "right", "back", "left"];
    const inset = isWallSide(f.kind) || topEdge === "stackable" ? seatInset : t;
    return sides.map((side) =>
      sideRegion(
        side,
        0,
        0,
        w,
        h,
        0,
        Math.max(w, h),
        -inset,
        0,
        f.kind === "edge" ? edgeZ : shoulderZ,
        f.kind === "walls" ? top : topZ,
      ),
    );
  }
  if (f.kind === "label" && !hasLabel) return [];
  if (f.kind === "label" && insert?.kind === "clip")
    return [[[-w / 2, insert.reliefFront, Math.min(...insert.sections.flatMap(s => s.path.map(pt => pt[1])))],
      [w / 2, h / 2 - t, top]]];
  if (f.kind === "label" && insert?.kind === "rail")
    return [[
      [insert.left, insert.reliefFront, Math.min(insert.reliefBottom, Math.max(z, insert.holder.at(-1)![1]))],
      [insert.right, h / 2 - t, top],
    ]];
  if (f.kind === "label")
    return [
      [
        [
          p.tabWidth === "right" ? -t / 2 : -w / 2 + t,
          h / 2 - t - labelReach - 1.2,
          cavityFloor,
        ],
        [
          p.tabWidth === "left" ? t / 2 : w / 2 - t,
          h / 2 - t,
          ledge + (lettering?.height ?? 0),
        ],
      ],
    ];
  if (f.kind === "scoop") {
    const r = scoop;
    return r
      ? [
          [
            [-w / 2 + t, -h / 2 + t, z],
            [w / 2 - t, -h / 2 + t + r, z + r],
          ],
        ]
      : [];
  }
  const { width } = recessLayout;
  const magnets = f.kind === "magnets";
  const active = magnets ? magnet : screw;
  const other = magnets ? screw : magnet;
  const shared = p.magnets && p.screws && (other.diameter > active.diameter ||
    (other.diameter === active.diameter && other.depth > active.depth));
  const holes = active.points.map(([x, y]) => ({
    x, y,
    start: shared && other.points.some(([a, b]) => a === x && b === y) ? other.depth : 0,
  }));
  const radius = active.diameter / 2 + tolerance;
  return (x, y, z) => {
    const col = Math.floor(x / gridPitch + p.cols / 2),
      row = Math.floor(y / gridPitch + p.rows / 2);
    const u = x - (col - (p.cols - 1) / 2) * gridPitch,
      v = y - (row - (p.rows - 1) / 2) * gridPitch;
    const cell = col + row * p.cols;
    if (f.kind === "recess") {
      const length = row === 0 ? recessLayout.frontLength : recessLayout.length;
      if (
        z <= depth + tolerance &&
        Math.abs(u - width.center) <= width.size / 2 + tolerance &&
        Math.abs(v - length.center) <= length.size / 2 + tolerance
      )
        return cell;
    } else if (z <= active.depth + tolerance) {
      for (let i = 0; i < holes.length; i++) {
        const hole = holes[i];
        if (z >= hole.start - tolerance && (u - hole.x) ** 2 + (v - hole.y) ** 2 <= radius ** 2)
          return holes.length * cell + i;
      }
    }
  };
}

export function featureHighlight(doc: Project, mesh: ModelMesh, id: string) {
  const positions: number[] = [];
  if (mesh.layout) {
    const part = mesh.layout[Number(id)];
    if (part) for (let i = part.start; i < part.end; i++) {
      const v = mesh.triangles[i] * 3;
      positions.push(mesh.vertices[v], mesh.vertices[v + 1], mesh.vertices[v + 2]);
    }
    return { positions, lines: [] };
  }
  const lines = mesh.features?.profiles[id] ?? [];
  const { mode } = doc;
  const p = doc.presets[mode];
  const operation = stepsFor(doc).some((s) => s.id === id);
  const mask =
    id === "base" || operation
      ? null
      : mode === "grid"
        ? gridMask(p, id)
        : boxMask(p, mode, id);
  const surfaces = mesh.faceGroups.length
    ? [mesh]
    : [mesh, ...(mesh.panes ?? [])];
  for (const { vertices, triangles } of surfaces) {
    const at = (index: number): Vec => {
      const i = triangles[index] * 3;
      return [vertices[i], vertices[i + 1], vertices[i + 2]];
    };
    if (operation) {
      for (const group of mesh.faceGroups) {
        if (mesh.features?.owners[group.faceId] !== id) continue;
        for (let i = group.start; i < group.start + group.count; i++)
          positions.push(...at(i));
      }
    } else if (!mask) {
      for (let i = 0; i < triangles.length; i++) positions.push(...at(i));
    } else {
      for (let i = 0; i < triangles.length; i += 3) {
        const points = [at(i), at(i + 1), at(i + 2)];
        if (typeof mask === "function") {
          const key = mask(...points[0]);
          if (
            key !== undefined &&
            key === mask(...points[1]) &&
            key === mask(...points[2])
          )
            positions.push(...points[0], ...points[1], ...points[2]);
        } else for (const region of mask) clip(positions, points, region);
      }
    }
  }
  return { positions, lines };
}

// Compile the same masks used by the overlay once per rebuild. A specific
// modification wins over its support regardless of the order they were added.
export function createFeaturePicker(doc: Project, mesh: ModelMesh) {
  const layout = mesh.layout;
  if (layout) return (_point: Vec, triangle: number) =>
    String(layout.findIndex(part => triangle * 3 >= part.start && triangle * 3 < part.end));
  const { mode } = doc;
  const p = doc.presets[mode];
  const candidates =
    mode === "grid"
      ? gridFeatureList(p)
          .filter((f) => !f.suppressed)
          .map((f) => ({
            id: f.id,
            rank:
              f.kind === "floor" || f.kind === "offset"
                ? 0
                : f.kind === "wall" || f.kind === "stackable-bottom"
                  ? 1
                  : 2,
            mask: gridMask(p, f.id),
          }))
      : boxFeatureList(p, mode)
          .filter((f) => !isSuppressed(f))
          .map((f) => ({
            id: boxId(f),
            rank:
              f.kind === "walls"
                ? 0
                : isWallSide(f.kind)
                  ? 1
                  : f.kind === "edge"
                    ? 2
                    : 3,
            mask: boxMask(p, mode, boxId(f)),
          }));
  // The later feature wins a tie, for instance at a divider intersection.
  candidates.reverse().sort((a, b) => b.rank - a.rank);
  const owners = mesh.features?.owners;
  return (point: Vec, triangle: number): string => {
    if (owners) {
      const index = triangle * 3;
      const group = mesh.faceGroups.find(
        (g) => index >= g.start && index < g.start + g.count,
      );
      const owner = group && owners[group.faceId];
      if (owner && owner !== "base") return owner;
    }
    for (const { id, mask } of candidates) {
      if (typeof mask === "function") {
        if (mask(...point) !== undefined) return id;
      } else if (
        mask.some(([low, high]) =>
          point.every(
            (v, i) => v >= low[i] - tolerance && v <= high[i] + tolerance,
          ),
        )
      )
        return id;
    }
    return "base";
  };
}
