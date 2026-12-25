import {
  addGridFeatures, gridCorner, gridOffset, gridWall, gridPitch as pitch, gridSocket, junctionTool, minimalFilament,
  railProfile, socketHeight, socketBase,
} from "./gridFeatures";
import {
  activePartitions, dividerHeight, partitionSpan, applyWallFeature, boxInterior, fittedPaneWidth, labelReach, paneFit, seatInset,
  checkMountingClearance, cutoutPath, shelfTipThickness, shoulderZ, wallArea,
} from "./wallFeatures";
import { footProfile, hasWallFoot, socketProfile, stackingBorder } from "./gridStacking";
import type { Font } from "opentype.js";
import type { HookProfile } from "./handleHook";
import {
  defaultTabColor,
  defaultTopEdgeColor,
  stackingLipHeight,
  transparentColor,
  type LabelLettering,
  type Mode,
  type Params,
  type Pt,
  type Side,
  type Vec,
} from "./model";

export type Section = [width: number, depth: number, radius: number, z: number];
export type SideArc = { end: Pt; mid: Pt; center: Pt };
export interface PresetKernel<S> {
  handleBend(width: number, depth: number, fillet: number, radius: number, angle: number): S;
  hookArm(profile: HookProfile, depth: number, fillet: number): S;
  profile(sections: Section[]): S;
  prism(w: number, h: number, r: number, z: number, depth: number): S;
  handlePrism(
    w: number, h: number, r: number, depth: number, fillet: number,
    opening?: { width: number; height: number; radius: number; y: number },
  ): S;
  block(lo: Vec, hi: Vec): S;
  frustum(bottom: number, top: number, height: number, z: number): S;
  cylinder(radius: number, height: number, origin: Vec): S;
  sidePrism(path: (Pt | SideArc)[], x: number, depth: number): S;
  copyAt(shape: S, offset: Vec): S;
  rotateX(shape: S, degrees: number): S;
  rotateZ(shape: S, degrees: number): S;
  region?(name: string, color: string | undefined, mask: () => S): void;
  intersect(shape: S, tool: S): S;
  pane(body: S, tool: S, side: Side): S;
  translate(shape: S, x: number, y: number, z: number): S;
  cut(shape: S, tool: S): S;
  fuse(shape: S, tool: S): S;
  group(shapes: S[]): S;
  repeat(p: Params, part: "feet" | "magnets" | "screws" | "sockets" | "slim-sockets", build: () => S): S;
  letter(
    body: S,
    label: LabelLettering,
    textSpan: Pt,
    front: number,
    back: number,
    z: number,
    floor: number,
  ): S;
}
export function cellCenters(p: Params) {
  const centers: Pt[] = [];
  for (let col = 0; col < p.cols; col++)
    for (let row = 0; row < p.rows; row++)
      centers.push([
        (col - (p.cols - 1) / 2) * pitch,
        (row - (p.rows - 1) / 2) * pitch,
      ]);
  return centers;
}
function baseGrid<S>(p: Params, k: PresetKernel<S>) {
  const w = p.cols * pitch,
    h = p.rows * pitch,
    { offsets: o, fill } = gridOffset(p);
  const x0 = -w / 2 - o.left,
    x1 = w / 2 + o.right,
    y0 = -h / 2 - o.front,
    y1 = h / 2 + o.back;
  let shape = k.translate(
    k.prism(x1 - x0, y1 - y0, gridCorner, 0, socketHeight),
    (x0 + x1) / 2,
    (y0 + y1) / 2,
    0,
  );
  const slim = minimalFilament(p);
  const rail = slim && railProfile(slim);
  const stacked = hasWallFoot(gridWall(p));
  const socketTool = () => k.profile([
    [...socketBase, -0.1],
    ...gridSocket,
    [41.9, 41.9, 3.95, 5],
  ]);
  const sockets = k.repeat(p, slim ? "slim-sockets" : "sockets", () => {
    const socket = socketTool();
    // Combine the two profiles once, before copying across the entire plate.
    return rail
      ? k.fuse(socket, k.prism(rail.reliefWidth, rail.reliefWidth, rail.reliefRadius, -0.2, socketHeight + 0.4))
      : socket;
  });
  const junctions = rail && junctionTool(p, k, rail);
  let openings = junctions ? k.group([sockets, junctions]) : sockets;
  if (stacked && rail) {
    // Limit slim reliefs at the perimeter but keep the full socket taper.
    const inset = stackingBorder;
    const inside = k.translate(
      k.prism(x1 - x0 - 2 * inset, y1 - y0 - 2 * inset, gridCorner - inset, -1, socketHeight + 2),
      (x0 + x1) / 2, (y0 + y1) / 2, 0,
    );
    openings = k.intersect(openings, inside);
    shape = k.cut(shape, k.repeat(p, "sockets", socketTool));
  }
  shape = k.cut(shape, openings);
  if (fill === "edge") {
    const margin = stacked ? stackingBorder : 2.4;
    // Four bounded windows leave a connected perimeter and corner bridges.
    const windows = [
      [x0 + margin, -w / 2, y0 + 4, y1 - 4],
      [w / 2, x1 - margin, y0 + 4, y1 - 4],
      [-w / 2 + 3, w / 2 - 3, y0 + margin, -h / 2],
      [-w / 2 + 3, w / 2 - 3, h / 2, y1 - margin],
    ];
    for (const [a, b, c, d] of windows)
      if (b - a > 0.05 && d - c > 0.05)
        shape = k.cut(shape, k.block([a, c, -1], [b, d, 6]));
  }
  return addGridFeatures(shape, p, k);
}
// Rounded rectangular sections of the female stacking socket. The printed
// crown trims 0.6 mm from the theoretical 4.4 mm taper.
function boxCavity<S>(
  k: PresetKernel<S>,
  w: number,
  h: number,
  top: number,
  floor: number,
  stackable: boolean,
  wall: number,
) {
  if (!stackable)
    return k.prism(
      w - 2 * wall,
      h - 2 * wall,
      3.75 - wall,
      floor,
      top + 0.2 - floor,
    );
  return k.profile(socketProfile(w, h, top, floor, wall));
}
export function labelPosition(
  font: Font,
  label: LabelLettering,
  textSpan: Pt,
  shelfFront: number,
  shelfBack: number,
  z: number,
  cavityFloor: number,
) {
  const text = label.text.trim();
  for (const char of text) {
    if (!font.charToGlyphIndex(char))
      throw Error(
        `The label font has no glyph for “${char}”. Edit the label text.`,
      );
  }
  // OpenType measures down from the baseline. drawText maps that Y axis to -Y.
  const { x1, x2, y1, y2 } = font
    .getPath(text, 0, 0, label.fontSize)
    .getBoundingBox();
  // Glyph bounds omit surrounding spaces. Include their advance in the padded area.
  const start = label.text.indexOf(text);
  const leading = label.text.slice(0, start);
  const trailing = label.text.slice(start + text.length);
  const padding = label.padding ?? {};
  const left = textSpan[0] + (padding.left ?? 0) + font.getAdvanceWidth(leading, label.fontSize);
  const right = textSpan[1] - (padding.right ?? 0) - font.getAdvanceWidth(trailing, label.fontSize);
  const front = shelfFront + 1 + (padding.front ?? 0);
  const back = shelfBack - 1 - (padding.back ?? 0);
  if (x2 - x1 > right - left || y2 - y1 > back - front)
    throw Error(
      "The text is too large for the label tab. Reduce the padding or font size, or shorten the text.",
    );
  const x =
    label.align === "left"
      ? left - x1
      : label.align === "right"
        ? right - x2
        : (left + right - x1 - x2) / 2;
  const y = (front + back + y1 + y2) / 2;
  const raised = label.style === "raised";
  const thickness = shelfTipThickness + (y - y2 - shelfFront);
  if (!raised && z - thickness > cavityFloor && label.height >= thickness)
    throw Error(
      "The engraving would break through the label shelf. Reduce the text height.",
    );
  return { text, x, y };
}

function cutBottomRecess<S>(
  body: S, p: Params, k: PresetKernel<S>, interior: ReturnType<typeof boxInterior>,
) {
  const recess = p.bottomRecess;
  if (!recess?.enabled) return body;
  const { depth, ceilingZ, recessLayout, wallThickness: wall, maxRecessSize,
    minWidth, minLength, vertical, horizontal } = interior;
  const { size: width, center: dx } = recessLayout.width;
  const { length, frontLength: front, rear } = recessLayout;
  const { material } = recess;
  if (Math.min(width, front.size) < 1 || Math.max(width, length.size) > maxRecessSize)
    throw Error(`Bottom recess dimensions must be between 1 and ${maxRecessSize} mm.`);
  if (width < minWidth || front.size < minLength)
    throw Error(`This bottom support needs a recess at least ${minWidth} mm wide and ${minLength} mm long.`);

  const centers = cellCenters(p);
  // Build each distinct tool once and repeat it across its rows.
  const pattern = (build: (layout: typeof front) => S) => {
    const first = { tool: build(front), dy: front.center };
    if (centers.length === 1) return dx || first.dy ? k.translate(first.tool, dx, first.dy, 0) : first.tool;
    const rest = rear ? { tool: build(rear), dy: rear.center } : first;
    return k.group(centers.map(([x, y]) => {
      const { tool, dy } = y === centers[0][1] ? first : rest;
      return k.copyAt(tool, [x + dx, y + dy, 0]);
    }));
  };
  if (material !== "box") {
    const color = material === "transparent" ? transparentColor : recess.color;
    // Offset only the ceiling outline. The original opening leaves a supporting
    // ledge of uniform width along both the straight edges and rounded corners.
    const overlap = interior.ceilingOverlap;
    k.region?.("Recess ceiling", color, () => pattern(({ size, radius }) => k.prism(
      width + 2 * overlap, size + 2 * overlap, radius + overlap, depth, ceilingZ - depth,
    )));
  }
  const cutters = pattern(({ size, radius }) => {
    let cutter = k.prism(width, size, radius, -0.1, depth + 0.1);
    // Keep the ribs in the foot material, flush with the bed and touching the ceiling.
    const half = wall / 2;
    if (vertical) cutter = k.cut(cutter, k.block([-half, -size, -1], [half, size, depth + 1]));
    if (horizontal) cutter = k.cut(cutter, k.block([-width, -half, -1], [width, half, depth + 1]));
    return cutter;
  });
  return k.cut(body, cutters);
}

export function presetSolid<S>(p: Params, mode: Mode, k: PresetKernel<S>): S {
  if (mode === "grid") return baseGrid(p, k);
  const w = p.cols * pitch - 0.5,
    h = p.rows * pitch - 0.5,
    top = p.units * 7;
  const interior = boxInterior(p, mode);
  checkMountingClearance(p, interior);
  const {
    topEdge, surfaceZ: floor, lettering, ledge, cavityFloor, textBottom, baseZ,
    surfaceOffset, tabUnderside, wallThickness: wall, hasLabel, insert,
  } = interior;
  if (lettering && textBottom <= baseZ)
    throw Error("The text reaches the box base. Reduce the text height or increase the box height.");
  const stackable = topEdge === "stackable";
  let body = k.prism(
    w,
    h,
    3.75,
    shoulderZ,
    top - shoulderZ + (stackable ? stackingLipHeight : 0),
  );
  const feet = k.repeat(p, "feet", () => k.profile(footProfile(pitch, pitch)));
  body = k.fuse(body, feet);
  // Deep pockets extend beyond the foot shoulder into the box floor.
  for (const [part, { points, diameter, depth }] of [
    ["magnets", interior.magnet],
    ["screws", interior.screw],
  ] as const) {
    if (!p[part]) continue;
    const pilots = k.repeat(p, part, () => {
      const holes = points.map(([x, y]) => k.cylinder(diameter / 2, depth + 0.1, [x, y, -0.1]));
      return holes.length === 1 ? holes[0] : k.group(holes);
    });
    body = k.cut(body, pilots);
  }
  body = cutBottomRecess(body, p, k, interior);
  const edgeColor = p.colorTopEdge ? p.topEdgeColor ?? defaultTopEdgeColor : undefined;
  k.region?.("Top edge", edgeColor, () => {
    // A flat edge occupies one wall thickness around the perimeter, even on a flush insert.
    const bottom = stackable ? top : top - wall;
    const cap = k.block([-w, -h, bottom], [w, h, top + stackingLipHeight + 1]);
    if (stackable) return cap;
    const inner = k.prism(w - 2 * wall, h - 2 * wall, 3.75 - wall, bottom - 1, wall + stackingLipHeight + 3);
    return k.cut(cap, inner);
  });
  if (!stackable && floor === top && !hasLabel && !Object.keys(p.walls ?? {}).length) return body;
  const cavity = boxCavity(k, w, h, top, cavityFloor, stackable, wall);
  let voidShape = cavity;
  const front = -h / 2 + wall,
    back = -front;
  // Cover the whole center rib, keeping it aligned with a 50% divider.
  const overlap = p.centerRib ? wall / 2 : 0;
  const tabLeft = p.tabWidth === "right" ? -overlap : -w / 2 + wall;
  const tabRight = p.tabWidth === "left" ? overlap : w / 2 - wall;
  for (const partition of activePartitions(p)) {
    const partitionHeight = dividerHeight(partition, surfaceOffset, floor, tabUnderside);
    if (partitionHeight <= 0) continue;
    const dividerTop = floor + partitionHeight;
    const alongY = partition.direction === "front-back";
    // Divide the usable space after accounting for both sides and the divider.
    const available = partitionSpan(p, partition.direction);
    const center = available * (partition.position / 100 - 0.5);
    const low = center - wall / 2,
      high = center + wall / 2;
    let divider = alongY
      ? k.block([low, -h / 2, cavityFloor], [high, h / 2, dividerTop])
      : k.block([-w / 2, low, cavityFloor], [w / 2, high, dividerTop]);
    if (hasLabel && !insert && dividerTop > ledge) {
      // Terminate at the shelf surface so the label stays clear across its width.
      divider = k.cut(
        divider,
        k.block([tabLeft, back - labelReach, ledge], [tabRight, h, top + 1]),
      );
    }
    voidShape = k.cut(voidShape, divider);
  }
  if (interior.scoop > 0) {
    const r = interior.scoop;
    const pane = p.walls?.front;
    const area = wallArea(p, mode, "front");
    // A pane entirely above the curve leaves the scoop continuous.
    const gap = pane?.kind === "transparent" && paneFit(area, pane).bottom < floor + r
      ? fittedPaneWidth(area, pane) : 0;
    const span = gap > 0 ? (w - gap) / 2 : w;
    const curve = k.sidePrism(
      [
        [front - 0.2, floor - 0.2],
        [front + r, floor - 0.2],
        [front + r, floor],
        {
          end: [front, floor + r],
          center: [front + r, floor + r],
          mid: [front + r - r / Math.sqrt(2), floor + r - r / Math.sqrt(2)],
        },
        [front - 0.2, floor + r],
      ],
      -w / 2,
      span,
    );
    let scoop = gap > 0 ? k.group([curve, k.copyAt(curve, [span + gap, 0, 0])]) : curve;
    if (pane?.kind === "cutout") {
      // Clear the scoop separately so the cut doesn't reach into a nearby divider.
      const opening = k.sidePrism(cutoutPath(area, pane), front - 0.3, r + 0.4);
      scoop = k.cut(scoop, k.rotateZ(opening, 90));
    }
    voidShape = k.cut(voidShape, scoop);
  }
  if (insert?.kind === "rail") {
    const { left, right, reliefFront, reliefBottom, holder, slots, slotFront, slotBack, slotFloor } = insert;
    // Open a path through tall dividers and flush inserts before adding
    // the rail. Limit the ramp to the cavity so it cannot enter the feet.
    const relief = k.block([left, reliefFront, reliefBottom], [right, slotBack, top + 0.1]);
    voidShape = k.fuse(voidShape, relief);
    const rail = k.sidePrism(holder, left, right - left);
    const openings = slots.map(({ slotLeft, slotRight }) =>
      k.block([slotLeft, slotFront, slotFloor], [slotRight, slotBack, top + 1]));
    voidShape = k.cut(voidShape, k.cut(rail, openings.length === 1 ? openings[0] : k.group(openings)));
  } else if (hasLabel && !insert) {
    if (cavityFloor < floor) {
      // Restrict the relief on shallow inserts to the selected side of the shelf.
      const beneathSurface = k.cut(
        k.block([-w, -h, cavityFloor - 1], [w, h, floor]),
        k.block([tabLeft, back - labelReach - 1.2, cavityFloor - 2], [tabRight, h, floor + 1]),
      );
      voidShape = k.cut(voidShape, beneathSurface);
    }
    const shelfFront = back - labelReach;
    const underside = ledge - wall;
    const cap = () => k.block(
      [tabLeft, shelfFront, underside],
      [tabRight, back, ledge],
    );
    // Keep a short vertical tip on the rib so it anchors the first bridge paths.
    const wedge = (z: number, width: number, x = -width / 2) => k.sidePrism(
      [
        [back, z],
        [shelfFront, z],
        [shelfFront, z - shelfTipThickness],
        [back, z - labelReach - shelfTipThickness],
      ],
      x,
      width,
    );
    const tab = p.centerRib ? cap() : wedge(ledge, tabRight - tabLeft, tabLeft);
    const beforeTab = voidShape;
    const ribs: S[] = [];
    if (p.centerRib && underside > cavityFloor) {
      if (lettering && lettering.style !== "raised" && lettering.height >= wall)
        throw Error(`The text would cut through the tab. Use a depth below ${wall} mm or full-width support.`);
      // A rear opening can remove the base of a diagonal rib. Start it on the floor there.
      const rear = p.walls?.back;
      const openBack = rear?.kind === "window" || rear?.kind === "cutout" || (rear?.kind === "pattern" && rear.finish === "through");
      const rib = openBack
        ? k.block([-wall / 2, shelfFront, cavityFloor], [wall / 2, back, underside])
        : wedge(underside, wall);
      ribs.push(rib);
      if (p.sideRibs) {
        // The side ribs attach directly to the walls, even with a rear opening.
        const sideRib = openBack ? wedge(underside, wall) : rib;
        const offset = w / 2 - wall - wall / 2;
        if (p.tabWidth !== "right") ribs.push(k.copyAt(sideRib, [-offset, 0, 0]));
        if (p.tabWidth !== "left") ribs.push(k.copyAt(sideRib, [offset, 0, 0]));
      }
      for (const support of ribs) voidShape = k.cut(voidShape, support);
    }
    const tabMaterial = p.transparentTab ? transparentColor : p.tabColor ?? defaultTabColor;
    const tabColor = p.colorTab ? tabMaterial : undefined;
    k.region?.("Label tab", tabColor, () => {
      const surface = p.centerRib ? tab : k.intersect(tab, cap());
      return k.intersect(cavity, surface);
    });
    const supportColor = { box: undefined, tab: tabColor, edge: edgeColor }[p.supportColor ?? "box"];
    if (supportColor && underside > cavityFloor) {
      k.region?.("Tab support", supportColor, () => {
        // Only color the support material added inside the cavity, clear of any divider.
        const support = p.centerRib ? k.group(ribs) : k.cut(tab, cap());
        return k.intersect(beforeTab, support);
      });
    }
    voidShape = k.cut(voidShape, tab);
  }
  body = k.cut(body, voidShape);
  if (insert?.kind === "clip") {
    for (const { from, to, path, operation, seatSide } of insert.sections) {
      const span = seatSide ? insert.rear : insert.half;
      const start = from.anchor * span + from.offset;
      const end = to.anchor * span + to.offset;
      const prism = k.sidePrism(path, start, end - start);
      const tool = seatSide ? k.rotateZ(prism, -90) : prism;
      body = operation === "join" ? k.fuse(body, tool) : k.cut(body, tool);
    }
  }
  if (lettering && !insert)
    body = k.letter(
      body,
      lettering,
      // Keep 1 mm clear of the straight end and the rounded box corners.
      [Math.max(tabLeft, -w / 2 + 3.75) + 1, Math.min(tabRight, w / 2 - 3.75) - 1],
      back - labelReach,
      h / 2 - (stackable ? seatInset : wall),
      ledge,
      cavityFloor,
    );
  for (const side of ["front", "right", "back", "left"] as const) {
    const feature = p.walls?.[side];
    if (feature) body = applyWallFeature(body, p, mode, side, feature, k);
  }
  return body;
}
