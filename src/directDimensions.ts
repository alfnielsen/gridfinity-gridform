import { boxFeatureList, boxId, isSuppressed, isWallSide } from "./boxFeatures";
import {
  gridBounds,
  gridCorner,
  gridFeatureList,
  gridSides,
  handleFit,
  noOffset,
  setGridFeature,
  socketHeight,
  type GridFeature,
} from "./gridFeatures";
import { activeFloor, hardwareLayout } from "./gridHardware";
import {
  gridPitch,
  maxSurfaceOffset,
  round,
  dot,
  stepsFor,
  type Step,
  type ModelMesh,
  type Params,
  type Project,
  type Side,
  type Vec,
} from "./model";
import {
  boxInterior,
  defaultGlassThickness,
  dividerHeight,
  fittedPaneWidth,
  maxPaneWidth,
  minWallThickness,
  partitionSpan,
  seatInset,
  wallArea,
} from "./wallFeatures";

export type EditableStep = Exclude<Step, { kind: "sketch" }>;
export type DirectDimension = {
  label: string;
  unit: "mm" | "%" | "cells" | "U" | "instances" | "°";
  value: number;
  min: number;
  max: number;
  // Motion of the control point in model coordinates per unit of change.
  anchor: Vec;
  axis: Vec;
  snap?: number;
  stops?: number[];
  change: (value: number) => Partial<Params> | EditableStep;
};

const up: Vec = [0, 0, 1],
  down: Vec = [0, 0, -1];
const outward: Record<Side, Vec> = {
  front: [0, -1, 0],
  right: [1, 0, 0],
  back: [0, 1, 0],
  left: [-1, 0, 0],
};
const scale = (v: Vec, k: number): Vec => [v[0] * k, v[1] * k, v[2] * k];
function sidePoint(
  side: Side,
  distance: number,
  along: number,
  z: number,
): Vec {
  const [x, y] = outward[side];
  return [x * distance - y * along, y * distance + x * along, z];
}

export function dimensionValue(d: DirectDimension, raw: number, fine = false) {
  const step =
    d.unit === "cells" || d.unit === "U" || d.unit === "instances"
      ? 1
      : fine
        ? 0.01
        : d.unit === "%"
          ? 1
          : 0.1;
  return Math.min(d.max, Math.max(d.min, round(Math.round(raw / step) * step)));
}

export function directDimensions(
  doc: Project,
  id: string,
  mesh: ModelMesh | null,
  step?: EditableStep,
) {
  const { mode } = doc,
    p = doc.presets[mode];
  const result: DirectDimension[] = [];
  function add(
    label: string,
    value: number,
    min: number,
    max: number,
    anchor: Vec,
    axis: Vec,
    change: DirectDimension["change"],
    unit: DirectDimension["unit"] = "mm",
  ) {
    if (max > min)
      result.push({
        label,
        value: round(value),
        min: round(min),
        max: round(max),
        anchor,
        axis,
        change,
        unit,
      });
  }
  if (step && step.id === id) {
    if (step.suppressed) return result;
    if (step.kind === "push") {
      const { normal, origin } = step.face;
      const anchor = origin.map((v, i) => v + normal[i] * step.distance) as Vec;
      add(
        "Distance",
        step.distance,
        -1000,
        1000,
        anchor,
        normal,
        (distance) => ({ ...step, distance }),
      );
      result[0].snap = step.snap;
      if (step.snapFaces !== false && mesh)
        result[0].stops = Object.values(mesh.faces)
          .filter(
            (f) =>
              f.surface === "PLANE" &&
              Math.abs(dot(normal, f.normal)) > 0.99999,
          )
          .map((f) => round(dot(normal, f.origin) - dot(normal, origin)))
          .filter((n) => n !== 0 && n !== step.distance);
    } else if (step.kind === "pattern") {
      const axis: Vec = [0, 0, 0];
      axis[step.axis] = 1;
      const source = stepsFor(doc).find((s) => s.id === step.source);
      if (
        !source ||
        source.suppressed ||
        source.kind === "pattern" ||
        source.kind === "sketch"
      )
        return result;
      const control = directDimensions(doc, source.id, mesh, source)[0];
      if (!control) return result;
      const origin = control.anchor;
      if (step.layout === "mirror") {
        const anchor: Vec = [...origin];
        anchor[step.axis] = step.center[step.axis];
        add("Plane", step.center[step.axis], -1000, 1000, anchor, axis, (n) => {
          const center: Vec = [...step.center];
          center[step.axis] = n;
          return { ...step, center };
        });
      } else {
        if (step.layout === "linear") {
          const anchor: Vec = [...origin];
          anchor[step.axis] += step.spacing;
          add(
            "Spacing",
            step.spacing,
            -1000,
            1000,
            anchor,
            axis,
            (spacing) => ({ ...step, spacing }),
          );
        } else {
          const anchor: Vec = [...step.center];
          anchor[step.axis] = origin[step.axis];
          add(
            "Sweep",
            step.sweep,
            -360,
            360,
            anchor,
            [0, 0.15, 0],
            (sweep) => ({ ...step, sweep }),
            "°",
          );
        }
        add(
          "Count",
          step.count,
          2,
          64,
          origin,
          up,
          (count) => ({ ...step, count }),
          "instances",
        );
      }
    } else if ("depth" in step) {
      const source = stepsFor(doc).find((s) => s.id === step.sketch);
      if (source?.kind !== "sketch" || source.suppressed) return result;
      const face = mesh?.resolvedSketches?.[step.sketch]?.face ?? source.face;
      const axis = scale(face.normal, step.kind === "cut" ? -1 : 1);
      const lines = mesh?.features?.profiles[step.sketch] ?? [];
      const anchor: Vec = [...face.origin];
      if (lines.length) {
        const lo = [Infinity, Infinity, Infinity],
          hi = [-Infinity, -Infinity, -Infinity];
        lines.forEach((v, i) => {
          const a = i % 3;
          lo[a] = Math.min(lo[a], v);
          hi[a] = Math.max(hi[a], v);
        });
        for (let i = 0; i < 3; i++) anchor[i] = (lo[i] + hi[i]) / 2;
      }
      for (let i = 0; i < 3; i++) anchor[i] += step.depth * axis[i];
      add(
        "Depth",
        step.depth,
        0.05,
        Number.MAX_SAFE_INTEGER,
        anchor,
        axis,
        (n) => ({ ...step, depth: n }),
      );
    } else {
      add(
        step.kind === "fillet" ? "Radius" : "Distance",
        step.size,
        0.05,
        Number.MAX_SAFE_INTEGER,
        step.edge.midpoint,
        up,
        (n) => ({ ...step, size: n }),
      );
    }
    return result;
  }

  const w = p.cols * gridPitch,
    h = p.rows * gridPitch;
  const plans = mode === "grid" ? hardwareLayout(p) : [];
  const feet = plans.find(
    (plan) => plan.feature.kind === "feet" && plan.points.length,
  )?.feature;
  const rise =
    feet?.kind === "feet" && feet.style === "printed" ? feet.height : 0;
  if (id === "base") {
    const z =
      mode === "grid"
        ? rise + socketHeight + (activeFloor(p)?.thickness ?? 0)
        : p.units * 7;
    add(
      "Columns",
      p.cols,
      1,
      12,
      [w / 2, 0, z],
      [gridPitch / 2, 0, 0],
      (cols) => ({ cols }),
      "cells",
    );
    add(
      "Rows",
      p.rows,
      1,
      12,
      [0, h / 2, z],
      [0, gridPitch / 2, 0],
      (rows) => ({ rows }),
      "cells",
    );
    if (mode !== "grid")
      add(
        "Height",
        p.units,
        1,
        24,
        [-w / 2 + 4, h / 2 - 4, z],
        [0, 0, 7],
        (units) => ({ units }),
        "U",
      );
    return result;
  }
  if (mode === "grid") {
    const features = gridFeatureList(p);
    const f = features.find((item) => item.id === id);
    if (!f || f.suppressed) return result;
    const edit = (next: GridFeature) => ({
      ...noOffset,
      gridFeatures: setGridFeature(features, next),
    });
    const { width, depth, cx, cy } = gridBounds(p);
    const deck = rise + (activeFloor(p)?.thickness ?? 0),
      top = deck + socketHeight;
    function at(side: Side, z: number, along = 0, extra = 0): Vec {
      const distance =
        (side === "front" || side === "back" ? depth : width) / 2;
      const [x, y] = sidePoint(side, distance + extra, along, z);
      return [cx + x, cy + y, z];
    }
    if (f.kind === "offset") {
      for (const side of f.linkedOffsets ? ["right" as const] : gridSides) {
        add(
          f.linkedOffsets
            ? "Linked offset"
            : side[0].toUpperCase() + side.slice(1),
          f.offsets[side],
          0,
          500,
          at(side, top),
          outward[side],
          (n) =>
            edit({
              ...f,
              offsets: f.linkedOffsets
                ? { front: n, right: n, left: n, back: n }
                : { ...f.offsets, [side]: n },
            }),
        );
      }
    } else if (f.kind === "floor") {
      const x = f.includeOffsets ? cx + width / 2 : w / 2,
        y = f.includeOffsets ? cy : 0;
      add("Thickness", f.thickness, 0.4, 20, [x, y, deck], up, (n) =>
        edit({
          ...f,
          thickness: n,
          chamfer: Math.min(f.chamfer, round(n - 0.1)),
        }),
      );
      add(
        "Chamfer",
        f.chamfer,
        0,
        Math.min(round(f.thickness - 0.1), 2.4),
        [x - f.chamfer, y - 12, rise],
        [-1, 0, 0],
        (n) => edit({ ...f, chamfer: n }),
      );
    } else if (f.kind === "wall" && f.sides.length) {
      const side = f.sides[0],
        end = f.sides[1] ?? side;
      add("Height", f.height, 1, 200, at(side, top + f.height), up, (n) =>
        edit({ ...f, height: n }),
      );
      add(
        "Thickness",
        f.thickness,
        0.8,
        12,
        at(end, top + f.height * 0.45, 0, f.thickness),
        outward[end],
        (n) =>
          edit({
            ...f,
            thickness: n,
            radius: Math.min(f.radius, round(gridCorner + n)),
          }),
      );
      if (f.sides.length === 4)
        add(
          "Radius",
          f.radius,
          0.5,
          gridCorner + f.thickness,
          [
            cx - width / 2 - f.thickness + f.radius,
            cy + depth / 2 + f.thickness,
            top + f.height,
          ],
          [1, 0, 0],
          (n) => edit({ ...f, radius: n }),
        );
    } else if (f.kind === "handle") {
      const fit = handleFit(p, f);
      if (fit.issue) return result;
      const grip = f.style === "grip";
      const z =
        top +
        (fit.attached?.height ?? 0) * (grip ? 1 : 0.5) +
        (grip ? fit.border + fit.height / 2 : 0);
      const [x, y] = outward[f.side],
        axis: Vec = [-y, x, 0];
      const point = (along: number, dz: number) =>
        at(f.side, z + dz, fit.offset + along, fit.attached?.thickness ?? 3);
      add(
        "Width",
        fit.width,
        6,
        fit.maxWidth,
        point(fit.width / 2, 0),
        scale(axis, 0.5),
        (n) => edit({ ...f, width: n }),
      );
      add(
        "Height",
        fit.height,
        4,
        fit.maxHeight,
        point(0, fit.height / 2),
        scale(up, grip ? 1 : 0.5),
        (n) => edit({ ...f, height: n }),
      );
      add(
        "Offset",
        fit.offset,
        -fit.maxOffset,
        fit.maxOffset,
        point(0, -fit.height / 2),
        axis,
        (n) => edit({ ...f, offset: n }),
      );
      add(
        "Radius",
        fit.radius,
        0.5,
        Math.min(fit.width, fit.height) / 2 - 0.1,
        point(-fit.width / 2 + fit.radius, fit.height / 2),
        axis,
        (n) => edit({ ...f, radius: n }),
      );
    } else if (
      f.kind === "magnets" ||
      f.kind === "mounts" ||
      f.kind === "feet"
    ) {
      const point = plans.find((plan) => plan.feature.id === id)?.points[0];
      if (!point) return result;
      const [x, y] = point;
      add(
        "Diameter",
        f.diameter,
        f.kind === "feet" ? 2 : 1,
        f.kind === "magnets" ? 15 : f.kind === "feet" ? 30 : 14,
        [x + f.diameter / 2, y, f.kind === "feet" ? 0 : deck],
        [0.5, 0, 0],
        (n) =>
          edit(
            f.kind === "mounts"
              ? { ...f, diameter: n, head: Math.max(f.head, round(n + 0.5)) }
              : { ...f, diameter: n },
          ),
      );
      if (f.kind === "feet" && f.style === "printed")
        add("Height", f.height, 0.4, 15, [x, y, rise], up, (n) =>
          edit({ ...f, height: n }),
        );
      else if (f.kind !== "mounts" || f.seat === "counterbore")
        add(
          "Depth",
          f.depth,
          0.2,
          12,
          [x, y, f.kind === "feet" ? f.depth : deck - f.depth],
          f.kind === "feet" ? up : down,
          (n) => edit({ ...f, depth: n }),
        );
      if (f.kind === "magnets") {
        add(
          "Pitch",
          f.pitch,
          2,
          34,
          [x, y, deck],
          [-0.5, f.pattern === "opposite" ? 0.5 : -0.5, 0],
          (n) => edit({ ...f, pitch: n }),
        );
      } else if (f.kind === "feet" && f.placement === "corners") {
        add(
          "Inset",
          f.inset,
          4,
          20,
          [x, y, 0],
          [x < 0 ? 1 : -1, y < 0 ? 1 : -1, 0],
          (n) => edit({ ...f, inset: n }),
        );
      } else {
        const origin: Vec = [x, y, f.kind === "mounts" ? deck : 0];
        add("X offset", f.x ?? 0, -17, 17, origin, [1, 0, 0], (n) =>
          edit({ ...f, x: n }),
        );
        add("Y offset", f.y ?? 0, -17, 17, origin, [0, 1, 0], (n) =>
          edit({ ...f, y: n }),
        );
      }
      if (f.kind === "mounts" && f.seat !== "plain")
        add(
          "Head",
          f.head,
          f.diameter + 0.5,
          24,
          [x - f.head / 2, y, deck],
          [-0.5, 0, 0],
          (n) => edit({ ...f, head: n }),
        );
    }
    return result;
  }
  const f = boxFeatureList(p, mode).find((item) => boxId(item) === id);
  if (!f || isSuppressed(f)) return result;
  const interior = boxInterior(p, mode);
  const { surfaceZ: z, surfaceOffset, wallThickness, tabUnderside } = interior;
  if (f.partition && surfaceOffset > 0) {
    const part = f.partition;
    const span = partitionSpan(p, part.direction);
    const center = span * (part.position / 100 - 0.5);
    const vertical = part.direction === "front-back";
    const height = dividerHeight(part, surfaceOffset, z, tabUnderside);
    const point = (along: number): Vec =>
      vertical ? [center, along, z + height] : [along, center, z + height];
    add(
      "Position",
      part.position,
      10,
      90,
      point(0),
      vertical ? [span / 100, 0, 0] : [0, span / 100, 0],
      (n) => ({ partition: { ...part, position: n } }),
      "%",
    );
    if (part.heightMode !== "tab")
      add(
        "Height",
        height,
        Math.min(0.1, surfaceOffset),
        surfaceOffset,
        point(vertical ? h / 4 : -w / 4),
        up,
        (n) => ({ partition: { ...part, heightMode: "custom", height: n } }),
      );
  } else if (f.kind === "edge") {
    add(
      "Surface offset",
      surfaceOffset,
      0,
      maxSurfaceOffset(p.units),
      [0, 0, z],
      down,
      (n) => ({ surfaceOffset: n }),
    );
  } else if (f.kind === "walls") {
    add(
      "Thickness",
      wallThickness,
      minWallThickness,
      seatInset,
      [0, -h / 2 + 0.25 + wallThickness, p.units * 7],
      [0, 1, 0],
      (n) => ({ wallThickness: n }),
    );
  } else if (isWallSide(f.kind)) {
    const side = f.kind,
      pane = p.walls?.[side];
    if (pane && pane.kind !== "pattern") {
      const area = wallArea(p, mode, side),
        center = (area.left + area.right) / 2;
      const width = fittedPaneWidth(area, pane);
      const at = (u: number, z: number) =>
        sidePoint(side, -area.outer, center + u, z);
      const [x, y] = outward[side];
      add(
        "Pane width",
        width,
        3,
        maxPaneWidth(area, pane.kind === "window"),
        at(width / 2, (area.top + area.bottom) / 2),
        [-y / 2, x / 2, 0],
        (n) => ({ walls: { ...p.walls, [side]: { ...pane, width: n } } }),
      );
      if (pane.kind === "window")
        add(
          "Glass",
          pane.thickness ?? defaultGlassThickness,
          0.3,
          3,
          at(0, area.top),
          [-x, -y, 0],
          (n) => ({ walls: { ...p.walls, [side]: { ...pane, thickness: n } } }),
        );
      if (area.aboveScoop)
        add(
          "Gap",
          area.bottom - area.scoopTop,
          0,
          area.maxScoopGap,
          at(0, area.bottom),
          up,
          (n) => ({ walls: { ...p.walls, [side]: { ...pane, scoopGap: n } } }),
        );
    }
  } else if (f.kind === "recess" && p.bottomRecess) {
    const r = p.bottomRecess,
      { width, length } = interior.recessLayout;
    const x = (w - gridPitch) / 2 + width.center,
      y = -(h - gridPitch) / 2 + length.center;
    if (!width.side)
      add(
        "Width",
        r.width,
        interior.minWidth,
        interior.maxRecessSize,
        [x + r.width / 2, y, 0],
        [0.5, 0, 0],
        (n) => ({ bottomRecess: { ...r, width: n } }),
      );
    if (!length.side)
      add(
        "Length",
        r.length,
        interior.minLength,
        interior.maxRecessSize,
        [x, y + r.length / 2, 0],
        [0, 0.5, 0],
        (n) => ({ bottomRecess: { ...r, length: n } }),
      );
    if (r.material !== "transparent")
      add(
        "Depth",
        interior.depth,
        0.1,
        interior.maxDepth,
        [x, y, interior.depth],
        up,
        (n) => ({
          bottomRecess: { ...r, depth: n >= interior.maxDepth ? undefined : n },
        }),
      );
  } else if (f.kind === "label" && interior.lettering) {
    const text = interior.lettering;
    const x =
      p.tabWidth === "left" ? -w / 4 : p.tabWidth === "right" ? w / 4 : 0;
    add(
      "Font size",
      text.fontSize,
      0.1,
      10000,
      [x, h / 2 - 7, interior.ledge],
      [0, 1, 0],
      (n) => ({ lettering: { ...text, fontSize: n } }),
    );
    add(
      "Text height",
      text.height,
      0.05,
      10000,
      [x + 5, h / 2 - 7, interior.ledge],
      text.style === "raised" ? up : down,
      (n) => ({ lettering: { ...text, height: n } }),
    );
  }
  return result;
}

export function snapDrag(
  d: DirectDimension,
  raw: number,
  fine: boolean,
  pixels: number,
) {
  if (!fine) {
    const stop = d.stops?.reduce<number | undefined>(
      (best, n) =>
        Math.abs(n - raw) * pixels <= 5 &&
        (best === undefined || Math.abs(n - raw) < Math.abs(best - raw))
          ? n
          : best,
      undefined,
    );
    if (stop !== undefined && stop >= d.min && stop <= d.max) return stop;
    if (d.snap)
      return dimensionValue(d, Math.round(raw / d.snap) * d.snap, true);
  }
  return dimensionValue(d, raw, fine);
}
