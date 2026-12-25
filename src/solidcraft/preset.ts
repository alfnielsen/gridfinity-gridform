import { boxFeatureList, boxId, isSuppressed } from "../boxFeatures";
import {
  gridBounds, gridCorner, gridOffset, gridRise, gridWall, minimalFilament, railProfile,
  socketHeight, gridSocket, gridJunctions,
} from "../gridFeatures";
import { activeFloor } from "../gridHardware";
import { buildRails } from "./stacking";
import { buildHardware, gridWindows, junctionWindow, pocketCoordinate } from "./hardware";
import { footProfile, hasWallFoot, stackableBottom, stackingBorder } from "../gridStacking";
import { defaultRailThickness, gridPitch, stackingLipHeight, type Pt } from "../model";
import { boxInterior, checkMountingClearance, seatInset, shoulderZ, wallProfile } from "../wallFeatures";
import { horizontal, Profile } from "./design";
import type { Parameters } from "./parameters";
import { recesses } from "./boxDetails";
import { buildBoxAccessories } from "./boxAccessories";
import { rounded } from "./rounded";
import { buildGridAccessories } from "./gridAccessories";

export function nativePreset(params: Parameters) {
  const { design, project, defaults } = params;
  const { mode } = project,
    p = project.presets[mode];
  const grid = mode === "grid";
  const add = (name: string, expr: string | number) => design.parameter(name, expr);
  const cols = add("Columns", params.field("base", "Columns", p.cols));
  const rows = add("Rows", params.field("base", "Rows", p.rows));
  const pitch = add("gridPitch", gridPitch);
  const gap = grid ? "" : " - 0.5";
  add("binWidth", cols + " * " + pitch + gap);
  add("binDepth", rows + " * " + pitch + gap);
  const { binWidth: w, binDepth: h } = defaults;

  function layer(
    name: string,
    sketch: Profile,
    z: string,
    depth: string,
    operation: "new_body" | "join" | "cut",
    taper = 0,
    down = false,
  ) {
    const id = design.feature("sketch", name + " profile", { sketch, plane: horizontal(z) });
    return design.extrude(
      name,
      id,
      operation,
      depth,
      down,
      taper,
      operation === "new_body" ? { body: name } : {},
    );
  }

  const center: Pt = [((1 - p.cols) * gridPitch) / 2, ((1 - p.rows) * gridPitch) / 2];
  const cx = `(1 - ${cols}) * gridPitch/2`,
    cy = `(1 - ${rows}) * gridPitch/2`;
  function cellStack(sections: number[][], operation: "join" | "cut", lift = "0", wall?: string) {
    const cells: number[] = [];
    for (let i = 1; i < sections.length; i++) {
      const [width, depth, r, z] = sections[i - 1];
      const [, , endRadius, end] = sections[i];
      const [w, h, radius] = wall ? gridSocket[sections.length - i] : sections[i - 1];
      const sketch = rounded(width, depth, r, wall ? w + " + 2*" + wall : String(w),
        wall ? h + " + 2*" + wall : String(h), wall ? radius + " + " + wall : String(radius), center, cx, cy);
      const taper = Math.sign(endRadius - r) * 45;
      cells.push(
        layer(
          (grid ? operation === "join" ? "Socket wall " : "Socket " : "Foot ") + i,
          sketch,
          lift + " + " + z,
          String(Number((z - end).toFixed(6))),
          operation,
          taper,
          true,
        ),
      );
    }
    return cells;
  }
  function pattern(features: number[], count1 = cols, count2 = rows, name = grid ? "Socket array" : "Foot array") {
    design.feature("pattern", name, {
      features,
      pattern: {
        type: "rectangular",
        count1,
        count2,
        spacing1: pitch,
        spacing2: pitch,
        dir1: [1, 0, 0],
        dir2: [0, 1, 0],
      },
    });
  }

  if (grid) {
    add("binHeight", socketHeight);
    const pad = gridOffset(p);
    const extent = gridBounds(p);
    const offsetId = "id" in pad ? pad.id : "offset";
    const linked = pad.linkedOffsets ? params.field(offsetId, "Linked offset", pad.offsets.right) : null;
    const side = (s: keyof typeof pad.offsets) =>
      linked ?? params.field(offsetId, s[0].toUpperCase() + s.slice(1), pad.offsets[s]);
    const left = side("left"),
      right = side("right"),
      front = side("front"),
      back = side("back");
    const outline = () =>
      rounded(
        extent.width,
        extent.depth,
        gridCorner,
        `binWidth + ${left} + ${right}`,
        `binDepth + ${front} + ${back}`,
        String(gridCorner),
        [extent.cx, extent.cy],
        `(${right} - ${left})/2`,
        `(${back} - ${front})/2`,
      );
    const floor = activeFloor(p);
    const feet = p.gridFeatures?.find((f) => !f.suppressed && f.kind === "feet");
    const feetHeight =
      feet?.kind === "feet" && feet.style === "printed"
        ? add("FootHeight", params.field(feet.id, "Height", feet.height))
        : "0";
    const stacked = hasWallFoot(gridWall(p));
    const base = stackableBottom(p) && !stacked
      ? feetHeight === "0"
        ? String(shoulderZ)
        : `max(${shoulderZ},${feetHeight})`
      : feetHeight;
    const thickness = floor
      ? add("FloorThickness", params.field(floor.id, "Thickness", floor.thickness))
      : "0";
    const lift = floor ? base + " + " + thickness : base;
    const cap = layer("Base grid", outline(), lift, "binHeight", "new_body");
    const slim = minimalFilament(p);
    const rail = slim && railProfile(slim);
    const wall = slim ? add("RailThickness", params.field(slim.id, "Wall thickness", slim.thickness ?? defaultRailThickness)) : "";
    const radius = slim ? add("RailEnvelopeRadius", "12 - 2*" + wall) : "";
    const junctions = slim ? gridJunctions(p) : [];
    function diamonds(inFloor: boolean) {
      if (!rail) return;
      // Repeat the first interior junction in both directions. Each pair of
      // opposite edges shares one sketch repeated along its single axis.
      for (const [alongX, alongY] of [[true, true], [true, false], [false, true]]) {
        const seeds = junctions.filter(([i, j]) =>
          (alongX ? i === 1 && i < p.cols : i === 0 || i === p.cols) &&
          (alongY ? j === 1 && j < p.rows : j === 0 || j === p.rows));
        if (!seeds.length) continue;
        const coord = (i: number, n: number, span: string) =>
          i === n ? span + "/2" : i === 0 ? "-" + span + "/2" : "gridPitch - " + span + "/2";
        const sketch = new Profile();
        for (const [i, j] of seeds) {
          junctionWindow(sketch, [(i - p.cols / 2) * gridPitch, (j - p.rows / 2) * gridPitch],
            coord(i, p.cols, "binWidth"), coord(j, p.rows, "binDepth"), inFloor, rail, wall, radius);
        }
        const cut = inFloor
          ? layer("Floor diamonds", sketch, base, thickness, "cut")
          : layer("Junction diamonds", sketch, lift, "binHeight", "cut");
        pattern([cut], alongX ? cols + " - 1" : "1", alongY ? rows + " - 1" : "1", "Junction array");
      }
    }
    if (rail && junctions.length) {
      // Restore the offset socket profiles inside the rail openings before
      // cutting the sockets themselves. Clip the expanded mouths at the rim.
      diamonds(false);
      const walls = cellStack([...rail.socketEnvelope].reverse(), "join", lift, wall);
      pattern(walls, cols, rows, "Socket wall array");
      layer("Perimeter", outline(), lift, "binHeight", "new_body");
      design.feature("combine", "Trim socket walls", {
        target: "Base grid", operation: "intersect", tools: ["Perimeter"], keep_tools: false,
      });
    }
    function reinforce(z: string, height: string) {
      const border = outline();
      const loops = border.curves.map(c => String(c.id));
      const span = 2 * stackingBorder, r = gridCorner - stackingBorder;
      rounded(extent.width - span, extent.depth - span, r,
        `binWidth + ${left} + ${right} - ${span}`, `binDepth + ${front} + ${back} - ${span}`, String(r),
        [extent.cx, extent.cy], `(${right} - ${left})/2`, `(${back} - ${front})/2`, border);
      const sketch = design.feature("sketch", "Stacking border profile", { sketch: border, plane: horizontal(z) });
      design.extrude("Stacking border", sketch, "join", height, false, 0, { outline: loops });
    }
    const cutSockets = () => cellStack([...gridSocket].reverse(), "cut", lift);
    const sockets = stacked && rail ? [] : cutSockets();
    if (rail) {
      const size = pitch + " - 2*" + wall;
      const relief = rounded(rail.reliefWidth, rail.reliefWidth, rail.reliefRadius, size, size,
        radius + " - " + wall, center, cx, cy);
      sockets.push(layer("Slim rails", relief, lift, "binHeight", "cut"));
    }
    pattern(sockets);
    if (stacked && rail) {
      reinforce(lift, "binHeight");
      pattern(cutSockets());
    }
    if (pad.fill === "edge") gridWindows(params, { left, right, front, back }, lift, stacked ? stackingBorder : 2.4);
    if (floor) {
      const slab = () =>
        floor.includeOffsets
          ? outline()
          : rounded(w, h, gridCorner, "binWidth", "binDepth", String(gridCorner));
      const bevel = params.field(
        floor.id,
        "Chamfer",
        Math.min(floor.chamfer, floor.thickness - 0.1, gridCorner - 0.1),
      );
      layer("Floor", slab(), lift, thickness + " - " + bevel, "join", 0, true);
      if (floor.chamfer > 0) layer("Floor bevel", slab(), base + " + " + bevel, bevel, "join", -45, true);
      if (junctions.length) diamonds(true);
      buildHardware(params, lift, base, thickness, cols, rows, feetHeight);
      if (stacked && (floor.chamfer || !floor.includeOffsets)) reinforce(base, thickness);
    }
    buildRails(params, cols, rows, base);
    buildGridAccessories(params, { left, right, front, back }, lift, base);
    return {
      body: "Base grid",
      cap,
      z: lift + " + binHeight",
      height: gridRise(p) + (floor?.thickness ?? 0) + socketHeight,
    };
  }

  const interior = boxInterior(p, mode);
  checkMountingClearance(p, interior);
  const { topEdge, surfaceOffset, surfaceZ, wallThickness, tabUnderside, magnet } = interior;
  const features = boxFeatureList(p, mode).filter((f) => !isSuppressed(f));
  const key = (kind: "edge" | "walls" | "magnets" | "screws") => boxId(features.find((f) => f.kind === kind) ?? { kind });
  const stack = topEdge === "stackable";
  const units = add("HeightUnits", params.field("base", "Height", p.units));
  const top = add("NominalHeight", units + " * 7");
  add("binHeight", stack ? top + " + " + stackingLipHeight : top);
  const cap = layer(
    "Box body",
    rounded(w, h, 3.75, "binWidth", "binDepth", "3.75"),
    String(shoulderZ),
    "binHeight - " + shoulderZ,
    "new_body",
  );
  const stock = { body: "Box body", cap, z: "binHeight", height: defaults.binHeight };
  const feet = cellStack(footProfile(gridPitch, gridPitch).reverse(), "join");
  for (const [part, name, prefix, { points, diameter, depth, pitch: holePitch }] of [
    ["magnets", "Magnet pockets", "Magnet", magnet],
    ["screws", "Screw holes", "Screw", interior.screw],
  ] as const) {
    if (!p[part]) continue;
    const id = key(part);
    const dia = add(prefix + "Diameter", params.field(id, "Diameter", diameter));
    const distance = add(prefix + "Depth", params.field(id, "Depth", depth));
    const spacing = points.length > 1 ? add(prefix + "Pitch", params.field(id, "Pitch", holePitch)) : "";
    const holes = new Profile();
    for (const [x, y] of points) {
      const c = holes.point([center[0] + x, center[1] + y], {
        x: pocketCoordinate(cx, x, spacing),
        y: pocketCoordinate(cy, y, spacing),
      });
      const i = holes.curve("circle", { c, r: diameter / 2 });
      holes.constrain("diameter", { c: i, value: diameter, param: design.dimensionParam(dia) });
    }
    feet.push(layer(name, holes, "0", distance, "cut"));
  }
  pattern(feet);

  const offset = params.field(
    key("edge"),
    "Surface offset",
    mode === "box" && p.surfaceOffset === undefined ? top + " - 6.8" : surfaceOffset,
  );
  const floor = add("SurfaceZ", top + " - (" + offset + ")");
  if (
    !stack &&
    !surfaceOffset &&
    !p.label &&
    !Object.keys(p.walls ?? {}).length &&
    !p.bottomRecess?.enabled
  )
    return stock;
  const wall = add("WallThickness", params.field(key("walls"), "Thickness", wallThickness));

  recesses(
    params,
    mode,
    boxId(features.find((f) => f.kind === "recess") ?? { kind: "recess" }),
    wall,
    cols,
    rows,
  );
  // Work downwards from the crown. Each tapered cut starts on the floor
  // exposed by the previous one, avoiding enclosed voids during the rebuild.
  const sections =
    !stack && !surfaceOffset ? [] : wallProfile(surfaceZ, p.units * 7, stack, wallThickness).reverse();
  function level(z: number, i: number) {
    if (i === 0) return "binHeight";
    if (i === sections.length - 1) return floor;
    return z < p.units * 7
      ? top + " - " + seatInset + " + " + wall
      : top + " + " + Number((z - p.units * 7).toFixed(6));
  }
  for (let i = 0; i < sections.length - 1; i++) {
    const [inset, z] = sections[i],
      [endInset, end] = sections[i + 1];
    const t = z < p.units * 7 || !stack ? wall : String(inset);
    const sketch = rounded(
      w - 2 * inset,
      h - 2 * inset,
      3.75 - inset,
      "binWidth - 2*" + t,
      "binDepth - 2*" + t,
      "3.75 - " + t,
    );
    layer(
      z > p.units * 7 ? "Stacking lip" : "Cavity",
      sketch,
      level(z, i),
      `(${level(z, i)}) - (${level(end, i + 1)})`,
      "cut",
      Math.sign(inset - endInset) * 45,
      true,
    );
  }
  for (const f of features) {
    if (!f.partition?.enabled || !surfaceOffset) continue;
    const part = f.partition,
      id = boxId(f);
    // A partition linked to the label ends below the shelf, even if the
    // nominal box height changes in SolidCraft.
    let partitionHeight: string | number = top + " - " + floor;
    if (part.heightMode === "custom")
      partitionHeight = Math.min(part.height ?? surfaceOffset, surfaceOffset);
    if (part.heightMode === "tab" && tabUnderside !== undefined) {
      if (tabUnderside <= surfaceZ) continue;
      const rib = p.centerRib && !interior.insert;
      const drop = p.units * 7 - tabUnderside - (rib ? wallThickness : 0);
      partitionHeight += " - " + Number(drop.toFixed(6)) + (rib ? " - " + wall : "");
    }
    const vertical = part.direction === "front-back";
    const span = vertical ? "binWidth" : "binDepth";
    const at = add("PartitionPosition", params.field(id, "Position", part.position));
    const center = `(${span} - 3*${wall}) * ((${at})/100 - 0.5)`;
    const height = add("PartitionHeight", params.field(id, "Height", partitionHeight));
    design.feature("box", f.name || "Partition", {
      operation: "join",
      centred: true,
      height,
      length: vertical ? wall : "binWidth",
      width: vertical ? "binDepth" : wall,
      corner: [vertical ? center : "0", vertical ? "0" : center, floor + " + (" + height + ")/2"],
    });
  }
  buildBoxAccessories(params, mode, top, floor, wall);
  return stock;
}
