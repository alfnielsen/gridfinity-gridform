import { wallDetails } from "./boxDetails";
import { buildLabel } from "./label";
import { boxFeatureList, boxId, isSuppressed, wallSides } from "../boxFeatures";
import type { Pt, Side, Vec } from "../model";
import { boxInterior, cutoutFit, cutoutPath, patternLayout, seatInset, wallArea } from "../wallFeatures";
import { plane, Profile } from "./design";
import type { Parameters } from "./parameters";

type BoxMode = "box" | "custom";

const inward: Record<Side, Vec> = {
  front: [0, 1, 0],
  right: [-1, 0, 0],
  back: [0, -1, 0],
  left: [1, 0, 0],
};

function close(profile: Profile, points: number[]) {
  points.forEach((a, i) => profile.curve("line", { a, b: points[(i + 1) % points.length] }));
}

export function buildBoxAccessories(
  params: Parameters,
  mode: BoxMode,
  top: string,
  floor: string,
  wall: string,
) {
  const { design, project, defaults } = params;
  const p = project.presets[mode];
  const { binWidth: w, binDepth: d } = defaults;
  const { surfaceZ, wallThickness: t, hasLabel, scoop } = boxInterior(p, mode);
  const features = boxFeatureList(p, mode).filter((f) => !isSuppressed(f));
  const add = (name: string, expr: string | number) => design.parameter(name, expr);
  function sideExtrude(
    name: string,
    sketch: Profile,
    normal: Vec,
    distance: string,
    length: string,
    operation: "join" | "cut",
  ) {
    const id = design.feature("sketch", name + " profile", {
      plane: { type: "offset", base: plane([0, 0, 0], normal), distance },
      sketch,
    });
    design.extrude(name, id, operation, length);
  }
  const span = "binWidth - 2*" + wall;
  const left = "-binWidth/2 + " + wall;
  let radius = "";
  if (scoop > 0.1) {
    const s = new Profile();
    radius = add("ScoopRadius", `min(14, (${top} - ${floor})*0.72)`);
    const y = -d / 2 + t,
      front = "-binDepth/2 + " + wall;
    const a = s.point([y, surfaceZ], { x: front, y: floor });
    const b = s.point([y + scoop, surfaceZ], { x: front + " + " + radius, y: floor });
    const c = s.point([y + scoop, surfaceZ + scoop], {
      x: front + " + " + radius,
      y: floor + " + " + radius,
    });
    const e = s.point([y, surfaceZ + scoop], { x: front, y: floor + " + " + radius });
    s.curve("line", { a, b });
    s.curve("arc", { a: e, b, c });
    s.curve("line", { a: e, b: a });
    sideExtrude("Scoop", s, [1, 0, 0], left, span, "join");
  }
  if (hasLabel)
    buildLabel(
      params,
      mode,
      boxId(features.find((f) => f.kind === "label") ?? { kind: "label" }),
      top,
      wall,
    );
  for (const side of wallSides) {
    const feature = p.walls?.[side];
    if (!feature) continue;
    const key = boxId(features.find((f) => f.kind === side) ?? { kind: side });
    wallDetails(params, mode, key, side, inward[side], top, wall, floor);
    const prefix = side[0].toUpperCase() + side.slice(1);
    const area = wallArea(p, mode, side);
    const distance = (inward[side][0] ? "-binWidth" : "-binDepth") + "/2 - 0.1";
    const depth = area.stackable ? String(seatInset) : wall;
    const s = new Profile();
    if (feature.kind === "pattern") {
      const { centers, polygon } = patternLayout(area, feature);
      const r = polygon[0][1];
      const size = add(prefix + "CellRadius", r);
      const gap = add(prefix + "CellSpacing", r * 1.22 * (polygon.length === 6 ? Math.sqrt(3) : 2));
      const center = (area.left + area.right) / 2;
      const bottom = Math.min(...centers.map((c) => c[1]));
      const margin = bottom - area.patternBottom - r;
      const low =
        (area.needsRelief ? String(area.patternBottom) : floor) +
        (side === "front" && radius && !area.needsRelief ? " + " + radius : "") +
        " + " +
        size +
        " + " +
        margin;
      // Preserve the staggered layout. Top-row centers follow the crown
      // while the first row stays one cell radius above the floor margin.
      for (const [u, z] of centers) {
        const column = (u - center) / (r * 1.22 * (polygon.length === 6 ? Math.sqrt(3) : 2));
        const fraction = (area.top - z) / (area.top - bottom);
        const x = center + " + " + gap + "*(" + column + ")";
        const y = `binHeight - (binHeight - (${low}))*${fraction}`;
        close(
          s,
          polygon.map(([dx, dy]) =>
            s.point([u + dx, z + dy], {
              x: x + " + " + size + "*(" + Number((dx / r).toFixed(12)) + ")",
              y: y + " + " + size + "*(" + Number((dy / r).toFixed(12)) + ")",
            }),
          ),
        );
      }
      sideExtrude(
        prefix + " " + feature.pattern + " pattern",
        s,
        inward[side],
        distance,
        feature.finish === "through" ? depth + " + 0.1" : "0.5",
        "cut",
      );
    } else if (feature.kind === "cutout") {
      const fit = cutoutFit(area, feature);
      const dim = (label: string, suffix: string, value: number) =>
        add(prefix + suffix, params.field(key, label, value));
      const width = dim("Cut-out width", "Width", fit.width);
      const offset = dim("Horizontal offset", "Offset", fit.offset);
      const drop =
        feature.bottomOffset === undefined
          ? dim("Cut-out depth", "Depth", fit.depth)
          : add(
              prefix + "Depth",
              "binHeight - " + floor + " - " + dim("Bottom offset", "BottomOffset", fit.bottomOffset),
            );
      const angle = add(prefix + "Angle", fit.angle);
      const rt = add(prefix + "TopRadius", fit.topRadius),
        rb = add(prefix + "BottomRadius", fit.bottomRadius);
      const half = add(
        prefix + "HalfBase",
        `${width}/2 - ${drop}*tan(${angle}) - (${rt} + ${rb})*tan(45 - ${angle}/2)`,
      );
      const center = (area.left + area.right) / 2 + " - " + offset;
      // Use the fitted tangencies as initial points and keep the driving
      // dimensions in the sketch, including the two different arc radii.
      const path = cutoutPath(area, feature);
      const first = s.point(path[0] as Pt, { x: center + " - " + width + "/2", y: "binHeight + 0.1" });
      let previous = first,
        i = 1;
      for (const sign of [-1, 1]) {
        for (const upper of sign < 0 ? [true, false] : [false, true]) {
          const r = upper ? rt : rb;
          const x = center + " + (" + sign + ")*" + (upper ? width + "/2" : half);
          const y = upper ? "binHeight - " + rt : "binHeight - " + drop + " + " + rb;
          const horizontal = { x, y: y + (upper ? " + " : " - ") + r };
          const tangent = {
            x: x + " - (" + sign * (upper ? 1 : -1) + ")*" + r + "*cos(" + angle + ")",
            y: y + (upper ? " + " : " - ") + r + "*sin(" + angle + ")",
          };
          const startFlat = sign < 0 ? upper : !upper;
          const a = s.point(path[i++] as Pt, startFlat ? horizontal : tangent);
          s.curve("line", { a: previous, b: a });
          previous = a;
          if (upper ? fit.topRadius : fit.bottomRadius) {
            const arc = path[i++];
            if (Array.isArray(arc)) throw Error("Missing wall corner");
            const c = s.point(arc.center, { x, y });
            const b = s.point(arc.end, startFlat ? tangent : horizontal);
            s.curve("arc", upper ? { a: b, b: a, c } : { a, b, c });
            previous = b;
          }
        }
      }
      const last = s.point(path[i] as Pt, { x: center + " + " + width + "/2", y: "binHeight + 0.1" });
      s.curve("line", { a: previous, b: last });
      s.curve("line", { a: last, b: first });
      const length = side === "front" && radius ? wall + " + " + radius + " + 0.2" : depth + " + 0.1";
      sideExtrude(prefix + " cut-out", s, inward[side], distance, length, "cut");
    }
  }
}
