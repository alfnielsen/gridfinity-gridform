import { activeFloor, cornerTabs, hardwareLayout, seatDepth } from "../gridHardware";
import { gridOffset, socketBase } from "../gridFeatures";
import { rounded } from "./rounded";
import { gridPitch, type Side, type Pt } from "../model";
import { horizontal, Profile } from "./design";
import type { Parameters } from "./parameters";

// Place holes on the floor, before any walls or rails are added. Pattern a
// single socket for "all" so a change to Columns or Rows also adds pockets.
export function buildHardware(
  params: Parameters,
  deck: string,
  base: string,
  thickness: string,
  cols: string,
  rows: string,
  feetHeight: string,
) {
  const { design, project } = params;
  const p = project.presets.grid;
  const openings = new Profile();
  for (const [col, row] of activeFloor(p)?.openCells ?? []) {
    if (col >= p.cols || row >= p.rows) continue;
    rounded(
      ...socketBase,
      String(socketBase[0]),
      String(socketBase[1]),
      String(socketBase[2]),
      [(col - (p.cols - 1) / 2) * gridPitch, (row - (p.rows - 1) / 2) * gridPitch],
      `(${col} - (${cols} - 1)/2)*gridPitch`,
      `(${row} - (${rows} - 1)/2)*gridPitch`,
      openings,
    );
  }
  if (openings.curves.length) {
    const id = design.feature("sketch", "Open cells", { plane: horizontal(deck), sketch: openings });
    design.extrude("Floor openings", id, "cut", thickness, true);
  }
  for (const { feature: f, points, error, skipped, tabCenters } of hardwareLayout(p)) {
    if (error) throw Error(error);
    if (!points.length) continue;
    const prefix = { magnets: "Magnet", mounts: "Mount", feet: "Foot" }[f.kind];
    const dim = (label: string, value: number) =>
      design.parameter(prefix + label.split(" ")[0], params.field(f.id, label, value));
    const diameter = dim("Diameter", f.diameter);
    const repeat = f.placement === "all" && !skipped;
    const tabs = f.kind === "mounts" && f.layout === "tabs" ? cornerTabs(f) : undefined;
    const pitch = f.kind === "magnets" ? dim("Pitch", f.pitch) : tabs ? String(2 * tabs.offset) : "";
    if (tabs) {
      const windows = new Profile();
      for (const pos of tabCenters) {
        const [x, y] = pos.map((v, axis) => {
          const index = Math.round(v / gridPitch + ((axis ? p.rows : p.cols) - 1) / 2);
          const n = axis ? rows : cols;
          const i = f.placement === "corners" && index > 0 ? n + " - 1" : index;
          return `(${i} - (${n} - 1)/2)*gridPitch`;
        });
        tabWindow(windows, pos, tabs.offset, tabs.radius, x, y);
      }
      const sketch = design.feature("sketch", "Corner tabs", { plane: horizontal(deck), sketch: windows });
      design.extrude("Mount openings", sketch, "cut", thickness, true);
    }
    const inset = f.kind === "feet" && f.placement === "corners" ? dim("Inset", f.inset) : "";
    const offsets =
      f.kind !== "magnets" && !tabs && !inset ? [dim("X offset", f.x ?? 0), dim("Y offset", f.y ?? 0)] : [];
    const holes = points.map((pos) => {
      const indices = pos.map((v, axis) => Math.round(v / gridPitch + ((axis ? p.rows : p.cols) - 1) / 2));
      const [x, y] = indices.map((index, axis) => {
        const count = axis ? p.rows : p.cols;
        const n = axis ? rows : cols;
        const indexExpr = f.placement === "corners" && index > 0 ? n + " - 1" : String(index);
        const center = `(${indexExpr} - (${n} - 1)/2)*gridPitch`;
        const sign = pos[axis] < (index - (count - 1) / 2) * gridPitch ? " - " : " + ";
        if (pitch) return center + sign + pitch + "/2";
        if (inset) return center + sign + "(gridPitch/2 - " + inset + ")";
        return center + " + " + offsets[axis];
      });
      return { pos, x, y, first: indices.every((i) => i === 0) };
    });
    function holesAt(
      name: string,
      dia: string,
      value: number,
      z: string,
      depth: string,
      down = true,
      taper = 0,
      join = false,
    ) {
      const sketch = new Profile();
      for (const { pos, x, y, first } of holes) {
        if (repeat && !first) continue;
        const c = sketch.point(pos, { x, y });
        const i = sketch.curve("circle", { c, r: value / 2 });
        sketch.constrain("diameter", { c: i, value, param: design.dimensionParam(dia) });
      }
      const id = design.feature("sketch", name + " profile", { plane: horizontal(z), sketch });
      const cut = design.extrude(name, id, join ? "join" : "cut", depth, down, taper);
      if (repeat)
        design.feature("pattern", name + " array", {
          features: [cut],
          pattern: {
            type: "rectangular",
            count1: cols,
            count2: rows,
            spacing1: "gridPitch",
            spacing2: "gridPitch",
            dir1: [1, 0, 0],
            dir2: [0, 1, 0],
          },
        });
    }
    if (f.kind === "magnets") holesAt("Magnet pockets", diameter, f.diameter, deck, dim("Depth", f.depth));
    if (f.kind === "feet") {
      if (f.style === "printed")
        holesAt("Printed feet", diameter, f.diameter, base, feetHeight, true, 0, true);
      else holesAt("Foot recesses", diameter, f.diameter, base, dim("Depth", f.depth), false);
    }
    if (f.kind === "mounts") {
      holesAt("Mounting holes", diameter, f.diameter, deck, thickness);
      if (f.seat !== "plain") {
        const head = dim("Head", f.head);
        const sink = f.seat === "countersink";
        holesAt(
          "Screw seats",
          head,
          f.head,
          deck,
          sink ? `(${head} - ${diameter})/2` : dim("Depth", seatDepth(f)),
          true,
          sink ? -45 : 0,
        );
      }
    }
  }
}

// Trace the center opening between the four rounded mounting pads.
function tabWindow(s: Profile, [x, y]: Pt, offset: number, r: number, cx: string, cy: string) {
  const half = socketBase[0] / 2;
  const a = offset - r,
    b = offset;
  const corners: { start: number; to: number }[] = [];
  for (const [i, j] of [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ]) {
    const point = (u: number, v: number) =>
      s.point([x + i * u - j * v, y + j * u + i * v], {
        x: cx + " + (" + (i * u - j * v) + ")",
        y: cy + " + (" + (j * u + i * v) + ")",
      });
    const start = point(half, -a),
      end = point(half, a),
      c = point(b, b);
    const from = point(b, a),
      to = point(a, b);
    s.curve("line", { a: start, b: end });
    s.curve("line", { a: end, b: from });
    s.curve("arc", { a: to, b: from, c });
    corners.push({ start, to });
  }
  corners.forEach(({ to }, i) => s.curve("line", { a: to, b: corners[(i + 1) % 4].start }));
}

export function gridWindows(params: Parameters, pad: Record<Side, string>, z: string) {
  const { design, project } = params;
  const { offsets } = gridOffset(project.presets.grid);
  for (const side of ["left", "right", "front", "back"] as const) {
    if (offsets[side] <= 2.45) continue;
    const alongX = side === "front" || side === "back";
    const gap = pad[side] + " - 2.4";
    const x = side === "left" ? "-binWidth/2 - (" + gap + ")" : "binWidth/2";
    const y = side === "front" ? "-binDepth/2 - (" + gap + ")" : "binDepth/2";
    design.feature("box", side + " edge opening", {
      operation: "cut",
      length: alongX ? "binWidth - 6" : gap,
      width: alongX ? gap : "binDepth + " + pad.front + " + " + pad.back + " - 8",
      height: "binHeight",
      corner: [alongX ? "-binWidth/2 + 3" : x, alongX ? y : "-binDepth/2 - " + pad.front + " + 4", z],
    });
  }
}
