import { boxFeatureList, boxId, isSuppressed } from "../boxFeatures";
import { gridBounds, gridCorner, gridOffset, gridRise, socketHeight, socketBase } from "../gridFeatures";
import { activeFloor } from "../gridHardware";
import { buildRails } from "./stacking";
import { buildHardware, gridWindows } from "./hardware";
import { footProfile, stackableBottom } from "../gridStacking";
import { gridPitch, stackingLipHeight, type Pt } from "../model";
import { boxInterior, seatInset, shoulderZ, wallProfile } from "../wallFeatures";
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

  const cells: number[] = [];
  const center: Pt = [((1 - p.cols) * gridPitch) / 2, ((1 - p.rows) * gridPitch) / 2];
  const cx = `(1 - ${cols}) * gridPitch/2`,
    cy = `(1 - ${rows}) * gridPitch/2`;
  function cellStack(sections: number[][], operation: "join" | "cut", lift = "0") {
    for (let i = 1; i < sections.length; i++) {
      const [width, depth, r, z] = sections[i - 1];
      const [, , endRadius, end] = sections[i];
      const sketch = rounded(width, depth, r, String(width), String(depth), String(r), center, cx, cy);
      const taper = Math.sign(endRadius - r) * 45;
      cells.push(
        layer(
          (grid ? "Socket " : "Foot ") + i,
          sketch,
          lift + " + " + z,
          String(Number((z - end).toFixed(6))),
          operation,
          taper,
          true,
        ),
      );
    }
  }
  function pattern() {
    design.feature("pattern", grid ? "Socket array" : "Foot array", {
      features: cells,
      pattern: {
        type: "rectangular",
        count1: cols,
        count2: rows,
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
    const base = stackableBottom(p)
      ? feetHeight === "0"
        ? String(shoulderZ)
        : `max(${shoulderZ},${feetHeight})`
      : feetHeight;
    const thickness = floor
      ? add("FloorThickness", params.field(floor.id, "Thickness", floor.thickness))
      : "0";
    const lift = floor ? base + " + " + thickness : base;
    const cap = layer("Base grid", outline(), lift, "binHeight", "new_body");
    cellStack(
      [
        [41.9, 41.9, 3.95, socketHeight],
        [37.6, 37.6, 1.8, 2.5],
        [37.6, 37.6, 1.8, 0.7],
        [...socketBase, 0],
      ],
      "cut",
      lift,
    );
    pattern();
    if (pad.fill === "edge") gridWindows(params, { left, right, front, back }, lift);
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
      buildHardware(params, lift, base, thickness, cols, rows, feetHeight);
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

  const { topEdge, surfaceOffset, surfaceZ, wallThickness, tabUnderside } = boxInterior(p, mode);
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
  cellStack(footProfile(gridPitch, gridPitch).reverse(), "join");
  for (const [enabled, name, radius, depth] of [
    [p.magnets, "Magnet pockets", 3.25, 2.4],
    [p.screws, "Screw holes", 1.5, 6],
  ] as const) {
    if (!enabled) continue;
    const holes = new Profile();
    for (const x of [-13, 13])
      for (const y of [-13, 13]) {
        const c = holes.point([center[0] + x, center[1] + y], { x: cx + " + " + x, y: cy + " + " + y });
        holes.curve("circle", { c, r: radius });
      }
    cells.push(layer(name, holes, "0", String(depth), "cut"));
  }
  pattern();

  const features = boxFeatureList(p, mode).filter((f) => !isSuppressed(f));
  const key = (kind: "edge" | "walls") => boxId(features.find((f) => f.kind === kind) ?? { kind });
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
      const drop = p.units * 7 - tabUnderside - (p.centerRib ? wallThickness : 0);
      partitionHeight += " - " + Number(drop.toFixed(6)) + (p.centerRib ? " - " + wall : "");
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
