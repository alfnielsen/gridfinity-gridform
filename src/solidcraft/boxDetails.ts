import { gridPitch, planeX, type Side, type Vec, type Pt } from "../model";
import {
  boxInterior,
  defaultGlassThickness,
  fittedPaneWidth,
  glassClearance,
  glassWindowFit,
  guideSkin,
  openEndFit,
  openEndInset,
  paneFit,
  seatInset,
  wallArea,
} from "../wallFeatures";
import { Profile, horizontal, plane } from "./design";
import { rounded } from "./rounded";
import type { Parameters } from "./parameters";

type Mode = "custom" | "box";
export function recesses(
  params: Parameters,
  mode: Mode,
  id: string,
  wall: string,
  cols: string,
  rows: string,
) {
  const { design, project } = params,
    p = project.presets[mode];
  if (!p.bottomRecess?.enabled) return;
  const { depth, recessLayout, vertical, horizontal: across } = boxInterior(p, mode);
  const { width, length, frontLength } = recessLayout;
  const dim = (label: string, key: string, v: number) =>
    design.parameter("Recess" + key, params.field(id, label, v));
  const w = dim("Width", "Width", width.size);
  const h = dim(frontLength.size < length.size ? "Full length" : "Length", "Length", length.size);
  const z = dim("Depth", "Depth", depth);
  const cut = new Profile();
  for (let row = 0; row < p.rows; row++) {
    const layout = row === 0 ? frontLength : length;
    const d = h + " - " + (length.size - layout.size);
    for (let col = 0; col < p.cols; col++) {
      const x = `(${col} - (${cols} - 1)/2)*gridPitch + (${width.center})`;
      const y = `(${row} - (${rows} - 1)/2)*gridPitch + (${layout.center})`;
      const center: Pt = [
        (col - (p.cols - 1) / 2) * gridPitch + width.center,
        (row - (p.rows - 1) / 2) * gridPitch + layout.center,
      ];
      rounded(
        width.size,
        layout.size,
        Math.min(2, width.size / 4, layout.size / 4),
        w,
        d,
        `min(2,min(${w},${d})/4)`,
        center,
        x,
        y,
        cut,
      );
    }
  }
  const sketch = design.feature("sketch", "Recess profiles", { plane: horizontal("0"), sketch: cut });
  design.extrude("Bottom recesses", sketch, "cut", z);
  for (const axis of ["vertical", "horizontal"]) {
    if (axis === "vertical" ? !vertical : !across) continue;
    for (let row = 0; row < p.rows; row++)
      for (let col = 0; col < p.cols; col++) {
        const layout = row === 0 ? frontLength : length;
        const x = `(${col} - (${cols} - 1)/2)*gridPitch + (${width.center})`;
        const y = `(${row} - (${rows} - 1)/2)*gridPitch + (${layout.center})`;
        design.feature("box", "Recess support", {
          centred: true,
          operation: "join",
          height: z,
          length: axis === "vertical" ? wall : w,
          width: axis === "vertical" ? h + " - " + (length.size - layout.size) : wall,
          corner: [x, y, z + "/2"],
        });
      }
  }
}

// Wall-local U runs from right to left when viewed from outside, and the
// normal points into the box. This matches the cut-out and grid layouts.
export function wallDetails(
  params: Parameters,
  mode: Mode,
  id: string,
  side: Side,
  n: Vec,
  top: string,
  wall: string,
  floor: string,
) {
  const { design, project } = params,
    p = project.presets[mode],
    f = p.walls?.[side];
  if (!f) return;
  const prefix = side[0].toUpperCase() + side.slice(1);
  const area = wallArea(p, mode, side);
  const along = planeX(n);
  const span = n[0] ? "binDepth" : "binWidth";
  const outer = n[0] ? "-binWidth/2" : "-binDepth/2";
  const center = (area.left + area.right) / 2;
  const dim = (label: string, key: string, v: number) =>
    design.parameter(prefix + key, params.field(id, label, v));
  const depth = area.stackable ? String(seatInset) : wall;
  function block(
    name: string,
    width: string,
    low: string,
    high: string,
    from: string,
    to: string,
    op = "cut",
    at = center,
  ) {
    const thickness = `(${to}) - (${from})`;
    const corner = [0, 1].map((i) => `${along[i] * at} + ${n[i]}*(${outer} + ((${from}) + (${to}))/2)`);
    design.feature("box", prefix + " " + name, {
      operation: op,
      centred: true,
      length: n[0] ? thickness : width,
      width: n[0] ? width : thickness,
      height: `(${high}) - (${low})`,
      corner: [...corner, `((${low}) + (${high}))/2`],
    });
  }
  function across(name: string, s: Profile, at: string, width: string) {
    const profile = design.feature("sketch", prefix + " " + name + " profile", {
      plane: { type: "offset", base: plane([0, 0, 0], [n[1], -n[0], 0]), distance: at },
      sketch: s,
    });
    design.extrude(prefix + " " + name, profile, "cut", width);
  }
  if (f.kind === "pattern") {
    if (f.finish === "through" && area.needsRelief)
      block(
        "relief",
        String(area.right - area.left),
        String(area.patternBottom),
        "binHeight + 0.1",
        depth,
        depth + " + 1",
      );
    return;
  }
  if (f.kind === "cutout") return;
  if (f.kind === "open") {
    const fit = openEndFit(p, mode, side);
    if (fit.surfaceZ >= area.top) return;
    block("open end", span + " + 0.2", floor, "binHeight + 0.1", "-0.1", String(openEndInset), "cut", 0);
    if (!fit.radius) return;
    const r = dim("Corner radius", "EndRadius", fit.radius);
    for (const [i, present] of fit.ends.entries()) {
      if (!present) continue;
      const s = new Profile(),
        edge = outer + " + " + openEndInset;
      const x = area.outer + openEndInset,
        z = area.top;
      const a = s.point([x, z - fit.radius], { x: edge, y: "binHeight - " + r });
      const b = s.point([x + fit.radius, z], { x: edge + " + " + r, y: "binHeight" });
      const c = s.point([x + fit.radius, z - fit.radius], { x: edge + " + " + r, y: "binHeight - " + r });
      const e = s.point([x, z], { x: edge, y: "binHeight" });
      s.curve("arc", { a: b, b: a, c });
      s.curve("line", { a: b, b: e });
      s.curve("line", { a: e, b: a });
      across("end round", s, i === 0 ? span + "/2 - " + depth : "-" + span + "/2", depth);
    }
    return;
  }
  const width = dim("Pane width", "PaneWidth", fittedPaneWidth(area, f));
  const fit = paneFit(area, f);
  const h = dim("Pane height", "PaneHeight", fit.height);
  if (f.kind === "window") {
    const glass = dim("Glass", "Glass", f.thickness ?? defaultGlassThickness);
    const layout = glassWindowFit(area, f.thickness, f.paneHeight);
    const slot = width + " + " + 2 * glassClearance;
    const seat = top + " + (" + (layout.seatZ + fit.height - area.nominal) + ") - " + h;
    const guide = glass + " + " + 2 * (guideSkin + glassClearance);
    if (layout.bottom < area.nominal)
      block("guides", slot + " + 2", seat + " - " + guideSkin, top, "0", guide, "join");
    block(
      "window",
      width + " - 2",
      seat + " + 1",
      "binHeight + 0.1",
      "-0.1",
      "max(" + seatInset + "," + guide + ") + 0.1",
    );
    block(
      "glass groove",
      slot,
      seat,
      "binHeight + 0.1",
      String(guideSkin),
      glass + " + " + (guideSkin + 2 * glassClearance),
    );
    return;
  }
  // Transparent panes are a material region in Gridform. Preserve their
  // outline as a sketch and cut the stacking return behind an open top.
  const offset = dim("Vertical offset", "PaneOffset", fit.offset);
  const low =
    f.fixedEdge === "top" ? "binHeight - " + h + " - " + offset : String(area.bottom) + " + " + offset;
  const s = new Profile();
  const points = [
    [-1, 0],
    [1, 0],
    [1, 1],
    [-1, 1],
  ].map(([i, j]) =>
    s.point([center + (i * fittedPaneWidth(area, f)) / 2, fit.bottom + j * fit.height], {
      x: center + " + " + i + "*" + width + "/2",
      y: low + " + " + j + "*" + h,
    }),
  );
  points.forEach((a, i) => s.curve("line", { a, b: points[(i + 1) % 4] }));
  design.feature("sketch", prefix + " transparent pane", {
    plane: { type: "offset", base: plane([0, 0, 0], n), distance: outer },
    sketch: s,
  });
  if (fit.top < area.top) return;
  const trim = new Profile();
  const edge = outer + " + " + wall;
  const back = outer + " + " + seatInset + " + 0.1";
  const coordinates = [
    [edge, low],
    [back, low],
    [back, "binHeight"],
    [outer + " + 0.6", "binHeight"],
    [edge, "binHeight - " + wall + " + 0.6"],
  ];
  const a = area.outer + area.wallThickness,
    b = area.outer + seatInset + 0.1;
  const initial: Pt[] = [
    [a, fit.bottom],
    [b, fit.bottom],
    [b, area.top],
    [area.outer + 0.6, area.top],
    [a, area.top - area.wallThickness + 0.6],
  ];
  const indices = coordinates.map(([x, y], i) => trim.point(initial[i], { x, y }));
  indices.forEach((a, i) => trim.curve("line", { a, b: indices[(i + 1) % indices.length] }));
  across("pane clearance", trim, -center + " - " + width + "/2", width);
}
