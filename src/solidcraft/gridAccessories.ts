import { gridBounds, gridCorner, gridRise, gridWall, handleFit, socketHeight } from "../gridFeatures";
import { activeFloor } from "../gridHardware";
import { planeX, type GridFeature, type Params, type Side, type Vec } from "../model";
import { horizontal, plane } from "./design";
import type { Parameters } from "./parameters";
import { hasWallFoot } from "../gridStacking";
import { buildWallStack } from "./stacking";
import { handleTools } from "./handles";
import { rounded } from "./rounded";

type Grip = Extract<GridFeature, { kind: "handle" }>;
type Offsets = Record<Side, string>;
const outward: Record<Side, Vec> = {
  front: [0, -1, 0],
  right: [1, 0, 0],
  back: [0, 1, 0],
  left: [-1, 0, 0],
};

export function buildGridAccessories(params: Parameters, pad: Offsets, lift: string, base: string) {
  const { design, project } = params;
  const p = project.presets.grid,
    wall = gridWall(p),
    floor = activeFloor(p);
  const { width, depth, cx, cy } = gridBounds(p);
  const bottom = hasWallFoot(wall) || (floor?.includeOffsets && !floor.chamfer) ? base : lift;
  const top = lift + " + binHeight";
  const centerX = `(${pad.right} - ${pad.left})/2`,
    centerY = `(${pad.back} - ${pad.front})/2`;
  const w = `binWidth + ${pad.left} + ${pad.right}`,
    d = `binDepth + ${pad.front} + ${pad.back}`;
  function dimension(id: string, label: string, key: string, value: number) {
    return design.parameter(key, params.field(id, label, value));
  }
  const wallHeight = wall ? dimension(wall.id, "Height", "WallHeight", wall.height) : "0";
  const wallThickness = wall ? dimension(wall.id, "Thickness", "WallThickness", wall.thickness) : "0";
  if (wall) {
    const name = wall.name || "Outer wall";
    const radius = Math.min(wall.radius, gridCorner + wall.thickness);
    const r = dimension(wall.id, "Radius", "WallRadius", radius);
    const ends: number[] = [],
      innerEnds: number[] = [];
    const sides = wall.sides;
    const rim = rounded(
      width + 2 * wall.thickness,
      depth + 2 * wall.thickness,
      radius,
      w + " + 2*" + wallThickness,
      d + " + 2*" + wallThickness,
      r,
      [cx, cy],
      centerX,
      centerY,
      undefined,
      { sides, inset: gridCorner + wall.thickness, expr: gridCorner + " + " + wallThickness, ends },
    );
    // Select only the outer loop for a ring. Partial walls instead have
    // closed ends across the thickness and need all the resulting regions.
    const outline = ends.length ? undefined : rim.curves.map((c) => String(c.id));
    rounded(width, depth, gridCorner, w, d, String(gridCorner), [cx, cy], centerX, centerY, rim, {
      sides,
      inset: gridCorner,
      expr: String(gridCorner),
      ends: innerEnds,
    });
    ends.forEach((a, i) => rim.curve("line", { a, b: innerEnds[i] }));
    const sketch = design.feature("sketch", name + " profile", { plane: horizontal(bottom), sketch: rim });
    design.extrude(name, sketch, "join", top + " + " + wallHeight + " - " + bottom, false, 0, { outline });
    buildWallStack(params, base, top + " + " + wallHeight, wallThickness, r, w, d, centerX, centerY);
  }
  for (const f of p.gridFeatures ?? []) {
    if (f.kind === "handle" && !f.suppressed) grip(f);
  }

  function grip(f: Grip) {
    const fit = handleFit(p, f);
    if (fit.issue) throw Error(fit.issue);
    const side = f.side,
      normal = outward[side],
      along = planeX(normal);
    const prefix = side[0].toUpperCase() + side.slice(1);
    const name = f.name || prefix + " handle";
    const param = (label: string, value: number) =>
      dimension(f.id, label, prefix + label.replace(/ (\w)/g, (_, letter) => letter.toUpperCase()), value);
    const openingWidth = param(fit.hasStem ? fit.widthLabel : "Width", fit.width),
      openingHeight = param(
        fit.pull ? "Straight height" : fit.hasStem ? "Stem height" : "Height",
        fit.height,
      );
    const radius = fit.hasStem || fit.pull ? "0" : param("Radius", fit.radius),
      offset = param("Offset", fit.offset);
    const sideX = normal[0] !== 0;
    const distance = (sideX ? "binWidth" : "binDepth") + "/2 + " + pad[side];
    const sketchPlane = { type: "offset", base: plane([0, 0, 0], normal), distance };
    const x = `${along[0] || along[1]} * (${sideX ? centerY : centerX}) + ${offset}`;
    const localX = along[0] * cx + along[1] * cy + fit.offset;
    const deck = gridRise(p) + socketHeight + (floor?.thickness ?? 0);
    const z = deck + fit.openingBottom + fit.height / 2;
    const t = fit.attached ? wallThickness : String(fit.depthOut);
    const border =
      f.style === "cutout"
        ? "4"
        : f.style === "disc"
          ? t
          : fit.wallThickness === undefined
            ? param(fit.hasStem ? fit.thicknessLabel : "Thickness", fit.border)
            : t;
    const seam = top + " + " + (fit.attached ? wallHeight : "0");
    const startBase = gridRise(p) + (bottom === base ? 0 : (floor?.thickness ?? 0));
    const tools = handleTools(
      design,
      f,
      fit,
      param,
      name,
      normal,
      x,
      distance,
      seam,
      bottom,
      deck - startBase,
      openingWidth,
      openingHeight,
      t,
      border,
    );
    tools.root();
    if (fit.hasStem || fit.pull) {
      tools.head();
      return;
    }
    if (f.style === "cutout") {
      const hole = rounded(
        fit.width,
        fit.height,
        fit.radius,
        openingWidth,
        openingHeight,
        radius,
        [localX, z],
        x,
        top + " + " + wallHeight + "/2",
      );
      const sketch = design.feature("sketch", name + " profile", { plane: sketchPlane, sketch: hole });
      design.extrude(name, sketch, "cut", wallThickness);
      tools.lip("0");
      return;
    }
    const padHeight = param("Base thickness", fit.baseThickness);
    const joint = fit.attached || fit.bend ? seam : bottom;
    const opening = top + " + " + (fit.attached ? wallHeight : "0") + " + " + padHeight;
    const high = opening + " + " + openingHeight + " + " + border;
    const rise = high + " - (" + joint + ") + " + border;
    const start = fit.attached || fit.bend ? deck + (fit.attached?.height ?? 0) : startBase;
    const end = deck + fit.outerTop;
    const h = end - start + fit.border;
    const frame = rounded(
      fit.outerWidth,
      h,
      fit.outerRadius,
      openingWidth + " + 2*" + border,
      rise,
      `min(${border}, ${radius} + 1)`,
      [localX, end - h / 2],
      x,
      high + " - (" + rise + ")/2",
    );
    const outline = frame.curves.map((c) => String(c.id));
    rounded(
      fit.width,
      fit.height,
      fit.radius,
      openingWidth,
      openingHeight,
      radius,
      [localX, z],
      x,
      opening + " + " + openingHeight + "/2",
      frame,
    );
    const sketch = design.feature("sketch", name + " profile", { plane: sketchPlane, sketch: frame });
    const body = prefix + " grip";
    const extrusion = design.extrude(name, sketch, "new_body", t, false, 0, { body, outline });

    // Round both face perimeters before trimming the feet. This preserves
    // the flat joint even when the opening starts exactly at the wall top.
    if (fit.fillet > 0) {
      const edges: Vec[] = [],
        edgeNames: string[] = [];
      const face = (sideX ? width : depth) / 2;
      // Each rounded loop starts along the bottom. Its third line is
      // the top edge. Persistent names keep the fillets on those edges
      // when a parameter edit moves them away from the original picks.
      for (const [line, height] of [
        [3, end],
        [7, z + fit.height / 2],
      ]) {
        for (const out of [0, fit.depthOut]) {
          edges.push([
            cx + normal[0] * (face + out) + along[0] * fit.offset,
            cy + normal[1] * (face + out) + along[1] * fit.offset,
            height,
          ]);
          edgeNames.push(`F${extrusion}:side:l${line}|F${extrusion}:${out ? "top" : "start"}`);
        }
      }
      design.feature("fillet", name + " edge rounds", {
        body,
        radius: tools.round,
        turn: "auto",
        edges,
        edge_names: edgeNames,
      });
    }
    design.feature("box", name + " flat joint", {
      operation: "cut",
      participants: [body],
      length: w + " + 2*(" + t + " + 1)",
      width: d + " + 2*(" + t + " + 1)",
      height: border + " + 1",
      corner: [
        "-binWidth/2 - " + pad.left + " - " + t + " - 1",
        "-binDepth/2 - " + pad.front + " - " + t + " - 1",
        joint + " - " + border + " - 1",
      ],
    });
    tools.tiltGrip(body);
    tools.lip(padHeight + " + " + openingHeight + " + " + border);
  }
}
