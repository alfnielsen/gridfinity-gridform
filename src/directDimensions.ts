import { insertAngleRange, insertFit, insertHeightRange, insertThickness } from "./removableLabel";
import { boxFeatureList, boxId, isSuppressed, isWallSide } from "./boxFeatures";
import {
  gridBounds,
  gridRise,
  gridCorner,
  gridFeatureList,
  gridSides,
  gripBaseRange,
  gripThicknessRange,
  handleFit,
  noOffset,
  setGridFeature,
  socketHeight,
  type GridFeature,
} from "./gridFeatures";
import { activeFloor, hardwareLayout } from "./gridHardware";
import {
  holderFit, holderHeightRange, minHolderReach, sectionLength, sectionLengthRange,
} from "./gridStacking";
import {
  footHoleDepthRange,
  footHoleDiameterRange,
  holePitchRange,
  defaultRailThickness,
  gridPitch,
  railThicknessRange,
  maxSurfaceOffset,
  round,
  dot,
  pocketTravel,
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
  cutoutFit,
  defaultGlassThickness,
  dividerHeight,
  fittedPaneWidth,
  maxPaneWidth,
  minWallThickness,
  openEndFit,
  openEndInset,
  paneFit,
  partitionSpan,
  seatInset,
  shoulderZ,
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
  anchorAt?: (value: number) => Vec;
  axis: Vec;
  // Keep the label outside this horizontal span when there is room.
  labelSpan?: Vec[];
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
      const axis = step.kind === "cut" ? pocketTravel(face.normal, step.pocket) : face.normal;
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
  const rise = gridRise(p, plans);
  if (id === "base" && doc.stock) return [];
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
    if (f.kind === "minimal-filament") {
      const t = f.thickness ?? defaultRailThickness;
      add("Wall thickness", t, ...railThicknessRange,
        [(gridPitch - w) / 2, -h / 2 + t, deck + 1.5], [0, 1, 0],
        thickness => edit({ ...f, thickness }));
    } else if (f.kind === "offset") {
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
    } else if (f.kind === "stackable-bottom" && f.style === "box-fitting") {
      const length = sectionLength(f);
      const alongY = p.cols === 1 && p.rows > 1;
      const x = w / 2 - (alongY ? 4 : gridPitch / 2 - length / 2);
      const y = -h / 2 + (alongY ? gridPitch / 2 + length / 2 : 4);
      add("Section length", length, ...sectionLengthRange,
        [x, y, rise - shoulderZ], alongY ? [0, 0.5, 0] : [0.5, 0, 0],
        (n) => edit({ ...f, sectionLength: n }));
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
      if (f.cornerLayerHolder) {
        const fit = holderFit(width, depth, f);
        const z = top + f.height + fit.height;
        // Walk each wall from the first end with an adjoining wall.
        const ends: Record<Side, Side[]> = {
          front: ["left", "right"], right: ["front", "back"],
          back: ["right", "left"], left: ["back", "front"],
        };
        let placedHeight = false;
        for (const s of gridSides) {
          if (!f.sides.includes(s)) continue;
          const index = ends[s].findIndex(neighbor => f.sides.includes(neighbor));
          if (index < 0) continue;
          const sign = index === 0 ? 1 : -1;
          const half = (s === "front" || s === "back" ? width : depth) / 2;
          const anchor = (distance: number) => at(s, z, sign * (distance - half), f.thickness / 2);
          if (!placedHeight) {
            add("Holder height", fit.height, ...holderHeightRange, anchor(gridCorner), up,
              (n) => edit({ ...f, holderHeight: n }));
            placedHeight = true;
          }
          const [x, y] = outward[s];
          add(fit.linked ? "Corner reach" : s[0].toUpperCase() + s.slice(1) + " reach",
            fit.reach[s], minHolderReach, fit.linked ? fit.sharedMax : fit.max[s],
            anchor(fit.reach[s]), [-y * sign, x * sign, 0],
            (n) => edit({ ...f, holderReach: fit.changeReach(s, n) }));
          if (fit.linked) break;
        }
      }
    } else if (f.kind === "handle") {
      const fit = handleFit(p, f);
      if (fit.issue) return result;
      const grip = f.style === "grip";
      const tee = f.style === "tee";
      const vee = f.style === "vee";
      const hook = fit.hook;
      const pull = fit.pull;
      // Short sweeps end before the side or crown of the full circle.
      // Keep dimension leaders on the end cap in that case.
      const hookSide = hook && (hook.turn > 0
        ? hook.tipAt(hook.angle)
        : [hook.center[0] + hook.bend, hook.center[1]]);
      const hookTop = hook && (hook.turn > Math.PI / 2
        ? hook.tipAt(hook.angle)
        : [hook.center[0], hook.center[1] + hook.bend]);
      const shoulder = fit.height / 2;
      const headTop = shoulder + fit.headHeight;
      const tip = (fit.width - fit.border) / 2;
      const z = top + fit.openingBottom + fit.height / 2;
      const [x, y] = outward[f.side],
        axis: Vec = [-y, x, 0];
      const point = (along: number, dz: number) =>
        at(f.side, z + dz, fit.offset + along, pull ? fit.border : fit.depthOut);
      add(
        fit.hasStem ? fit.widthLabel : "Width",
        fit.width,
        fit.minWidth,
        fit.maxWidth,
        hookSide
          ? point(hookSide[0] + fit.border / 2, shoulder + hookSide[1])
          : point(fit.width / 2, vee ? headTop - fit.border / 2 : fit.hasStem ? shoulder + fit.headHeight / 2 : 0),
        scale(axis, 0.5),
        (n) => edit({ ...f, [fit.widthKey]: n }),
      );
      add(
        pull ? "Straight height" : fit.hasStem ? "Stem height" : "Height",
        fit.height,
        4,
        fit.maxHeight,
        point(tee ? (fit.stemWidth + fit.width) / 4 : 0, fit.height / 2),
        scale(up, f.style === "cutout" ? 0.5 : 1),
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
      if (pull && fit.curveOut) {
        const anchorAt = (angle: number) => {
          const [out, height] = pull.tipAt(angle);
          return at(f.side, z - shoulder + height, fit.offset, pull.half + out);
        };
        const travel = pull.bend * Math.PI / 180;
        const along = travel * Math.sin(pull.turn);
        add(
          "Bend angle", pull.angle, 0, pull.maxAngle, anchorAt(pull.angle),
          [x * along, y * along, -travel * Math.cos(pull.turn)],
          (n) => edit({ ...f, bendAngle: n }), "°",
        );
        const angle = result[result.length - 1];
        angle.anchorAt = anchorAt;
        angle.stops = [45, 90, 135, 180];
        const a = Math.min(90, pull.angle) * Math.PI / 180;
        const out = 1 - Math.cos(a);
        add(
          "Bend radius", fit.bendRadius, 1, 80,
          at(f.side, z + shoulder + fit.bendRadius * Math.sin(a),
            fit.offset - fit.width / 4, fit.border + fit.bendRadius * out),
          a ? [x * out, y * out, Math.sin(a)] : up,
          (n) => edit({ ...f, bendRadius: n }),
        );
      }
      if (pull && fit.wallThickness === undefined) {
        add(
          "Thickness", fit.border, ...gripThicknessRange,
          point(-fit.width / 4, 0), outward[f.side],
          (n) => edit({ ...f, thickness: n }),
        );
      } else if (!pull && (!fit.hasStem || tee)) add(
        "Radius",
        fit.radius,
        tee ? 0 : 0.5,
        fit.maxRadius,
        tee
          ? point(-fit.width / 2, fit.height / 2 + fit.radius)
          : point(-fit.width / 2 + fit.radius, fit.height / 2),
        tee ? up : axis,
        (n) => edit({ ...f, [tee ? "barRadius" : "radius"]: n }),
      );
      if (fit.hasStem) {
        add(
          "Stem width",
          fit.stemWidth,
          2,
          fit.maxStemWidth,
          point(-fit.stemWidth / 2, 0),
          scale(axis, -0.5),
          (n) => edit({ ...f, stemWidth: n }),
        );
        if (vee || hook) add(
          "V height",
          fit.headHeight,
          fit.minVHeight,
          80,
          hookTop
            ? point(hookTop[0], shoulder + hookTop[1] + fit.border / 2)
            : point(tip, headTop),
          up,
          (n) => edit({ ...f, [fit.heightKey]: n }),
        );
        if (hook && hookTop) {
          const anchorAt = (angle: number) => {
            const [along, height] = hook.tipAt(angle);
            return point(along, shoulder + height);
          };
          const travel = hook.bend * Math.PI / 180;
          const along = travel * Math.sin(hook.turn);
          add(
            "Arc angle",
            hook.angle,
            0,
            hook.maxAngle,
            anchorAt(hook.angle),
            [axis[0] * along, axis[1] * along, -travel * Math.cos(hook.turn)],
            (n) => edit({ ...f, arcAngle: n }),
            "°",
          );
          const angle = result[result.length - 1];
          angle.anchorAt = anchorAt;
          angle.stops = [90, 180, 270];
          add(
            "Curl radius",
            fit.curlRadius,
            1,
            fit.maxCurl,
            point(hookTop[0], shoulder + hookTop[1] - hook.half),
            scale(axis, -1),
            (n) => edit({ ...f, curlRadius: n }),
          );
        }
        if (f.style !== "disc" && fit.wallThickness === undefined) add(
          fit.thicknessLabel,
          fit.border,
          gripThicknessRange[0],
          fit.maxThickness,
          tee ? point(0, headTop)
            : hookSide ? point(-hookSide[0], shoulder + hookSide[1])
            : vee ? point(0, headTop - fit.border)
            : point(-fit.width / 2 + fit.border, shoulder + fit.width / 2),
          tee ? up : hook ? [axis[0], axis[1], -1] : vee ? down : axis,
          (n) => edit({ ...f, thickness: n }),
        );
      }
      if (grip) {
        // When the side is at the grid limit, only the top can grow freely.
        const atLimit = fit.offset === -fit.maxOffset;
        if (fit.wallThickness === undefined) add(
          "Thickness",
          fit.border,
          ...gripThicknessRange,
          atLimit
            ? point(-fit.width / 4, fit.height / 2 + fit.border)
            : point(-fit.outerWidth / 2, 0),
          atLimit ? up : scale(axis, -1),
          (n) => edit({ ...f, thickness: n }),
        );
        add(
          "Base thickness",
          fit.baseThickness,
          ...gripBaseRange,
          point(-(fit.width / 2 - fit.radius) / 2, -fit.height / 2),
          up,
          (n) => edit({ ...f, baseThickness: n }),
        );
      }
      if (fit.maxFillet > 0)
        add(
          "Fillet",
          fit.fillet,
          0,
          fit.maxFillet,
          f.style === "cutout" ? at(f.side, top + fit.attached!.height, fit.offset, fit.depthOut)
            : pull ? point(-fit.width / 2 + fit.fillet, shoulder) : hookTop
            ? point(-hookTop[0], shoulder + hookTop[1] + fit.border / 2 - fit.fillet)
            : point(vee ? -tip : fit.circular ? 0 : -fit.width / 4, headTop - fit.fillet),
          pull ? axis : down,
          (n) => edit({ ...f, fillet: n }),
        );
      const { bend, tab } = fit;
      const joint = top + (fit.attached?.height ?? 0);
      if (bend && f.style !== "cutout") {
        const pivot = at(f.side, joint, fit.offset, bend.pivot);
        const rotate = (p: Vec, origin: Vec): Vec => {
          const out = x * (p[0] - origin[0]) + y * (p[1] - origin[1]);
          const height = p[2] - origin[2];
          const delta = out * (bend.cos - 1) + height * bend.sin;
          return [p[0] + x * delta, p[1] + y * delta, origin[2] + height * bend.cos - out * bend.sin];
        };
        for (const d of result) {
          d.anchor = rotate(d.anchor, pivot);
          d.axis = rotate(d.axis, [0, 0, 0]);
          const anchorAt = d.anchorAt;
          if (anchorAt) d.anchorAt = n => rotate(anchorAt(n), pivot);
        }
      }
      if (fit.curveOut && !pull) {
        const angle = fit.curveAngle * Math.PI / 180;
        const r = fit.bendRadius;
        const travel = r * Math.PI / 180;
        const anchorAt = (degrees: number) => {
          const a = degrees * Math.PI / 180;
          return at(f.side, joint + r * Math.sin(a), fit.offset, fit.depthOut + r * (1 - Math.cos(a)));
        };
        const sine = Math.sin(angle), out = 1 - Math.cos(angle);
        add("Bend angle", fit.curveAngle, 0, 90, anchorAt(fit.curveAngle),
          [x * sine * travel, y * sine * travel, Math.cos(angle) * travel],
          (n) => edit({ ...f, curveAngle: n }), "°");
        const control = result[result.length - 1];
        control.anchorAt = anchorAt;
        control.stops = [0, 30, 45, 60, 90];
        add("Bend radius", r, 1, 80,
          at(f.side, joint + r * sine, fit.offset - (bend?.width ?? fit.width) / 4, fit.depthOut + r * out),
          angle ? [x * out, y * out, sine] : up, (n) => edit({ ...f, bendRadius: n }));
      }
      if (tab) {
        add("Tab length", tab.length, 2, 80,
          at(f.side, top + tab.low + tab.thickness / 2, fit.offset + tab.centers[0], tab.outer),
          outward[f.side], (n) => edit({ ...f, tabLength: n }));
        if (!tab.matched) add("Tab thickness", tab.thickness, gripThicknessRange[0], tab.maxThickness,
          at(f.side, top + tab.low, fit.offset - tab.centers[0], tab.outer - tab.length / 2),
          down, (n) => edit({ ...f, tabThickness: n }));
      }
      if (fit.hasStem || grip || pull || bend || tab) {
        const span: Vec[] = [
          point(-fit.outerWidth / 2, 0), point(fit.outerWidth / 2, 0),
        ];
        if (pull) {
          for (const edge of [-fit.width / 2, fit.width / 2])
            span.push(at(f.side, z, fit.offset + edge, fit.depthOut));
        }
        if (bend || tab) span.push(...result.map(d => d.anchor));
        for (const dimension of result) dimension.labelSpan = span;
      }
    } else if (
      f.kind === "magnets" ||
      f.kind === "mounts" ||
      f.kind === "feet"
    ) {
      const point = plans.find((plan) => plan.feature.id === id)?.points[0];
      if (!point) return result;
      const [x, y] = point;
      const padZ = f.kind === "feet" && f.style === "printed" ? rise - f.height : rise;
      add(
        "Diameter",
        f.diameter,
        f.kind === "feet" ? 2 : 1,
        f.kind === "magnets" ? 15 : f.kind === "feet" ? 30 : 14,
        [x + f.diameter / 2, y, f.kind === "feet" ? padZ : deck],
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
          [x, y, f.kind === "feet" ? rise + f.depth : deck - f.depth],
          f.kind === "feet" ? up : down,
          (n) => edit({ ...f, depth: n }),
        );
      if (f.kind === "magnets") {
        if (f.pattern === "one") return result;
        add(
          "Pitch",
          f.pitch,
          ...holePitchRange,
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
          [x, y, padZ],
          [x < 0 ? 1 : -1, y < 0 ? 1 : -1, 0],
          (n) => edit({ ...f, inset: n }),
        );
      } else if (f.kind !== "mounts" || f.layout !== "tabs") {
        const origin: Vec = [x, y, f.kind === "mounts" ? deck : padZ];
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
  } else if (f.kind === "magnets" || f.kind === "screws") {
    const screws = f.kind === "screws";
    const { diameter, depth, pitch, points } = screws ? interior.screw : interior.magnet;
    const [dx, dy] = points[0];
    const x = (1 - p.cols) * gridPitch / 2 + dx;
    const y = (1 - p.rows) * gridPitch / 2 + dy;
    add("Diameter", diameter, ...footHoleDiameterRange,
      [x + diameter / 2, y, 0], [0.5, 0, 0], n => screws ? { screwDiameter: n } : { magnetDiameter: n });
    add("Depth", depth, ...footHoleDepthRange,
      [x, y, depth], up, n => screws ? { screwDepth: n } : { magnetDepth: n });
    if (points.length > 1)
      add("Pitch", pitch, ...holePitchRange,
        [x, y, 0], [-0.5, -0.5, 0], n => screws ? { screwPitch: n } : { magnetPitch: n });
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
      // The wall prism's local Y axis runs opposite the handle's positive direction.
      const at = (u: number, z: number) =>
        sidePoint(side, -area.outer, u - center, z);
      const [x, y] = outward[side];
      if (pane.kind === "open") {
        const { radius, maxRadius, ends, half, top } = openEndFit(p, mode, side);
        if (radius > 0) add(
          "Corner radius", radius, 0, maxRadius,
          sidePoint(side, -area.outer - openEndInset - radius, ends[0] ? half : -half, top),
          [-x, -y, 0],
          (cornerRadius) => ({ walls: { ...p.walls, [side]: { ...pane, cornerRadius } } }),
        );
        return result;
      }
      if (pane.kind === "cutout") {
        const cut = cutoutFit(area, pane);
        add(
          "Cut-out width", cut.width, 3, cut.maxWidth,
          at(cut.offset + cut.width / 2, area.top), [-y / 2, x / 2, 0],
          (width) => ({ walls: { ...p.walls, [side]: { ...pane, width } } }),
        );
        if (pane.bottomOffset !== undefined) add(
          "Bottom offset", cut.bottomOffset, 0, cut.maxBottomOffset,
          at(cut.offset, cut.bottom), up,
          (bottomOffset) => ({ walls: { ...p.walls, [side]: { ...pane, bottomOffset } } }),
        );
        else add(
          "Cut-out depth", cut.depth, cut.minDepth, cut.maxDepth,
          at(cut.offset, cut.bottom), down,
          (depth) => ({ walls: { ...p.walls, [side]: { ...pane, depth } } }),
        );
        add(
          "Horizontal offset", cut.offset, -cut.maxOffset, cut.maxOffset,
          at(cut.offset - cut.width / 2, area.top), [-y, x, 0],
          (offset) => ({ walls: { ...p.walls, [side]: { ...pane, offset } } }),
        );
        return result;
      }
      const width = fittedPaneWidth(area, pane);
      const fit = paneFit(area, pane);
      add(
        "Pane width",
        width,
        3,
        maxPaneWidth(area, pane.kind === "window"),
        at(width / 2, (fit.top + fit.bottom) / 2),
        [-y / 2, x / 2, 0],
        (n) => ({ walls: { ...p.walls, [side]: { ...pane, width: n } } }),
      );
      if (pane.paneHeight !== undefined) {
        const fixedTop = pane.kind === "window" || pane.fixedEdge === "top";
        add(
          "Pane height",
          fit.height,
          fit.minHeight,
          fit.maxHeight,
          at(-width / 4, fixedTop ? fit.bottom : fit.top),
          fixedTop ? down : up,
          (n) => ({ walls: { ...p.walls, [side]: { ...pane, paneHeight: n } } }),
        );
        if (pane.kind === "transparent" && fit.maxOffset > 0)
          add(
            "Vertical offset",
            fit.offset,
            0,
            fit.maxOffset,
            at(width / 4, fixedTop ? fit.top : fit.bottom),
            fixedTop ? down : up,
            (n) => ({ walls: { ...p.walls, [side]: { ...pane, verticalOffset: n } } }),
          );
      }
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
      { width, length, frontLength } = interior.recessLayout;
    const x = (w - gridPitch) / 2 + width.center,
      y = -(h - gridPitch) / 2 + frontLength.center;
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
        frontLength.size < length.size ? "Full length" : "Length",
        r.length,
        interior.minLength,
        interior.maxRecessSize,
        [x, y + frontLength.size / 2, 0],
        [0, 0.5, 0],
        (n) => ({ bottomRecess: { ...r, length: n } }),
      );
    if (r.material === "transparent")
      add(
        "Body overlap",
        interior.ceilingOverlap,
        0,
        interior.recessLayout.maxOverlap,
        [x - width.size / 2 - interior.ceilingOverlap, y, interior.ceilingZ],
        [-1, 0, 0],
        (n) => ({ bottomRecess: { ...r, ceilingOverlap: n } }),
      );
    else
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
  } else if (f.kind === "label") {
    const { insert, lettering: text } = interior;
    if (insert?.kind === "rail") {
      const { x, y, z, width, height, sin, cos } = insert;
      const offset = width / 2 - 1;
      const anchorAt = (labelAngle: number): Vec => {
        const face = insertFit({ ...p, labelAngle }, seatInset, wallThickness);
        return [x - offset, face.y - face.height * face.cos, face.z - face.height * face.sin];
      };
      const travel = height * Math.PI / 180;
      add("Face angle", insert.angle, ...insertAngleRange, anchorAt(insert.angle),
        [0, sin * travel, -cos * travel], labelAngle => ({ labelAngle }), "°");
      const angle = result[result.length - 1];
      angle.anchorAt = anchorAt;
      angle.stops = [0, 15, 30, 45, 60, 75];
      add("Face height", height, insertHeightRange[0], insert.maxHeight,
        [x + offset, y - height * cos, z - height * sin], [0, -cos, -sin],
        labelHeight => ({ labelHeight }));
    }
    if (text) {
      const x = insert?.x ?? (p.tabWidth === "left" ? -w / 4 : p.tabWidth === "right" ? w / 4 : 0);
      const y = insert ? insert.y - insert.height * insert.cos / 2 : h / 2 - 7;
      const faceZ = insert ? insert.z - insert.height * insert.sin / 2 : interior.ledge;
      const raised = text.style === "raised";
      const normal: Vec = insert ? [0, -insert.sin, insert.cos] : up;
      const offset = insert ? insert.width / 2 - 1 : 0;
      add(
        "Font size",
        text.fontSize,
        0.1,
        10000,
        [x - offset, y, faceZ],
        insert ? [0, insert.cos, insert.sin] : [0, 1, 0],
        (n) => ({ lettering: { ...text, fontSize: n } }),
      );
      add(
        "Text height",
        text.height,
        0.05,
        insert ? (raised ? insertThickness : insertThickness - 0.01) : 10000,
        [x + (insert ? offset : 5), y, faceZ],
        raised ? normal : scale(normal, -1),
        (n) => ({ lettering: { ...text, height: n } }),
      );
    }
    if (insert) {
      const { x, y, z, width, height, sin, cos } = insert;
      const span: Vec[] = [];
      for (const edge of [x - width / 2, x + width / 2])
        span.push([edge, y, z], [edge, y - height * cos, z - height * sin]);
      for (const dimension of result) dimension.labelSpan = span;
    }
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
