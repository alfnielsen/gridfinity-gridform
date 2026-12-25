import { gridBounds, gridCorner, gridWall } from "../gridFeatures";
import {
  bevelHeight,
  cornerLength,
  flatGridClearance,
  footProfile,
  hasWallFoot,
  holderEnd,
  holderFit,
  holderInset,
  holderOpening,
  holderSocket,
  joinedSectionLength,
  railDepth,
  sectionLength,
  wallStackProfile,
  stackableBottom,
  taperedEnd,
} from "../gridStacking";
import { stackingLipHeight } from "../model";
import { shoulderZ } from "../wallFeatures";
import { horizontal, Profile } from "./design";
import type { Parameters } from "./parameters";
import { rounded } from "./rounded";

function profiles({ design }: Parameters) {
  return (name: string, shape: Profile, z: string) =>
    design.feature("sketch", name + " profile", { plane: horizontal(z), sketch: shape });
}

// Build the continuous foot first, then open the spans between bearing
// surfaces. Each section break cuts both parallel rails in the same pass.
export function buildRails(params: Parameters, cols: string, rows: string, base: string) {
  const {
    project,
    design,
    defaults: { binWidth: w, binDepth: d },
  } = params;
  const p = project.presets.grid,
    stack = stackableBottom(p);
  if (!stack || hasWallFoot(gridWall(p))) return;
  const low = base + " - " + shoulderZ;
  const profile = profiles(params);
  const levels = footProfile(w, d).reverse();
  for (let i = 1; i < levels.length; i++) {
    const [width, depth, r, z] = levels[i - 1];
    const end = levels[i];
    const inset = Number((w - width).toFixed(6));
    const section = rounded(width, depth, r, "binWidth - " + inset, "binDepth - " + inset, String(r));
    const sketch = profile("Stacking rail", section, low + " + " + z);
    design.extrude("Stacking rail", sketch, "join", String(z - end[3]), true, Math.sign(end[2] - r) * 45);
  }
  const span = 2 * railDepth;
  const inside = rounded(w - span, d - span, 1.5, "binWidth - " + span, "binDepth - " + span, "1.5");
  design.extrude("Rail opening", profile("Rail opening", inside, low), "cut", String(shoulderZ));
  if (stack.style === "full-edges") return;
  const length = sectionLength(stack);
  const size =
    stack.style === "box-fitting"
      ? design.parameter("SectionLength", params.field(stack.id, "Section length", length))
      : "";
  for (const horizontal of [true, false]) {
    const axis = horizontal ? "binWidth" : "binDepth";
    function gap(at: string, width: string) {
      const cross = (horizontal ? "binDepth" : "binWidth") + " + 2";
      return design.feature("box", "Rail gap", {
        operation: "cut",
        centred: true,
        length: horizontal ? width : cross,
        width: horizontal ? cross : width,
        height: String(shoulderZ),
        corner: [horizontal ? at : "0", horizontal ? "0" : at, low + " + " + shoulderZ / 2],
      });
    }
    if (!size) {
      gap("0", axis + " - " + 2 * cornerLength);
      continue;
    }
    if (length < joinedSectionLength) {
      const width = `(gridPitch - ${size})/2 - ${cornerLength}`;
      for (const sign of [-1, 1]) gap(`${sign}*(${axis}/2 - ${cornerLength} - (${width})/2)`, width);
    }
    const count = horizontal ? p.cols : p.rows;
    if (count < 2) continue;
    const id = gap("gridPitch - " + axis + "/2", "gridPitch - " + size);
    design.feature("pattern", "Rail gaps", {
      features: [id],
      pattern: {
        type: "rectangular",
        count1: (horizontal ? cols : rows) + " - 1",
        count2: "1",
        spacing1: "gridPitch",
        spacing2: "gridPitch",
        dir1: horizontal ? [1, 0, 0] : [0, 1, 0],
        dir2: horizontal ? [0, 1, 0] : [1, 0, 0],
      },
    });
  }
}

export function buildWallStack(
  params: Parameters,
  base: string,
  z: string,
  t: string,
  radius: string,
  w: string,
  d: string,
  x: string,
  y: string,
) {
  const { project, design } = params;
  const p = project.presets.grid,
    wall = gridWall(p);
  if (!wall) return;
  const { width, depth, cx, cy } = gridBounds(p);
  const wallW = w + " + 2*" + t, wallD = d + " + 2*" + t;
  const arc = `max(4, ${radius})`;
  const profile = profiles(params);
  if (hasWallFoot(wall)) {
    const size = wallStackProfile(width, depth, wall);
    // Cut away the outside of each section while leaving the sockets intact.
    const levels = footProfile(size.width, size.depth, size.radius).reverse();
    for (let i = 1; i < levels.length; i++) {
      const [sw, sd, r, high] = levels[i - 1];
      const [, , next, low] = levels[i];
      const inset = Number((size.width - sw).toFixed(6));
      const frame = rounded(size.width + 12, size.depth + 12, 4,
        wallW + " + 12", wallD + " + 12", "4", [cx, cy], x, y);
      const outline = frame.curves.map(c => String(c.id));
      rounded(sw, sd, r, wallW + " - " + inset, wallD + " - " + inset,
        arc + " - " + inset / 2, [cx, cy], x, y, frame);
      const sketch = profile("Wall taper", frame, base + " + " + high);
      design.extrude("Wall taper", sketch, "cut", String(high - low), true, Math.sign(r - next) * 45, { outline });
    }
  }
  if (
    !wall.cornerLayerHolder ||
    !wall.sides.some((s) => s === "front" || s === "back") ||
    !wall.sides.some((s) => s === "left" || s === "right")
  )
    return;
  const fit = holderFit(width, depth, wall);
  const height = design.parameter("HolderHeight", params.field(wall.id, "Holder height", fit.height));
  const top = z + " + " + height;
  const seat = top + " - " + stackingLipHeight;
  const stock = rounded(
    width + 2 * wall.thickness,
    depth + 2 * wall.thickness,
    Math.min(wall.radius, gridCorner + wall.thickness),
    wallW,
    wallD,
    radius,
    [cx, cy],
    x,
    y,
  );
  design.extrude("Corner stock", profile("Corner stock", stock, z), "join", height);

  if (wall.holderFit === "flat") {
    const span = 2 * flatGridClearance;
    const r = gridCorner + flatGridClearance;
    const pocket = rounded(
      width + span, depth + span, r, w + " + " + span, d + " + " + span, String(r), [cx, cy], x, y,
    );
    design.extrude("Flat grid seat", profile("Flat grid seat", pocket, top), "cut", String(stackingLipHeight), true);
  } else {
    // The receiving lip shares its section dimensions with a Gridfinity box.
    const outside = wall.holderFit === "wall";
    const sections = holderSocket(width, depth, wall, 0)
      .slice(0, -1)
      .reverse();
    for (let i = 1; i < sections.length; i++) {
      const [sw, sd, r, a] = sections[i - 1],
        [, , next, b] = sections[i];
      const inset = Number((width + (outside ? 2 * wall.thickness : 0) - sw).toFixed(6));
      const section = rounded(sw, sd, r, (outside ? wallW : w) + " - " + inset,
        (outside ? wallD : d) + " - " + inset, outside ? arc + " - " + inset / 2 : String(r), [cx, cy], x, y);
      const sketch = profile("Receiving lip", section, seat + " + " + a);
      design.extrude(
        "Receiving lip",
        sketch,
        "cut",
        String(Number((a - b).toFixed(6))),
        true,
        Math.sign(next - r) * 45,
      );
    }
  }
  // The two corner radii change independently of the rail inset. A loft
  // preserves both rounded sections as the holder height changes.
  const lower = () => rounded(width, depth, gridCorner, w, d, String(gridCorner), [cx, cy], x, y);
  const span = 2 * railDepth;
  const upper = rounded(
    width - span,
    depth - span,
    1.5,
    w + " - " + span,
    d + " - " + span,
    "1.5",
    [cx, cy],
    x,
    y,
  );
  const start = fit.seat > bevelHeight ? seat + " - " + bevelHeight : z;
  if (fit.seat > bevelHeight)
    design.extrude(
      "Wall extension",
      profile("Wall extension", lower(), z),
      "cut",
      height + " - " + (bevelHeight + stackingLipHeight),
    );
  const sketches = [profile("Support base", lower(), start), profile("Support shelf", upper, seat)];
  design.feature("loft", "Support bevel", {
    operation: "cut",
    sections: sketches.map((sketch) => ({ sketch, profiles: { type: "all" } })),
  });

  const linked = fit.linked
    ? design.parameter("CornerReach", params.field(wall.id, "Corner reach", fit.reach.front))
    : "";
  const sides = ["front", "back", "left", "right"] as const;
  const reaches = {} as Record<(typeof sides)[number], string>;
  const present = (s: (typeof sides)[number]) => wall.sides.includes(s);
  for (const side of [...sides].sort((a, b) => Number(present(a)) - Number(present(b)))) {
    const prefix = side[0].toUpperCase() + side.slice(1);
    const reach =
      linked ||
      design.parameter(prefix + "Reach", params.field(wall.id, prefix + " reach", fit.reach[side]));
    reaches[side] = reach;
    const alongX = side === "front" || side === "back";
    const length = (alongX ? w : d) + (present(side) ? " - 2*" + reach : " + 2*" + t + " + 2");
    const wide = `((${alongX ? d : w})/2 + ${t} + 1)`;
    const sign = side === "front" || side === "left" ? " - " : " + ";
    design.feature("box", prefix + " clearance", {
      operation: "cut",
      centred: true,
      length: alongX ? length : wide,
      width: alongX ? wide : length,
      height,
      corner: [
        x + (alongX ? "" : sign + wide + "/2"),
        y + (alongX ? sign + wide + "/2" : ""),
        z + " + " + height + "/2",
      ],
    });
  }

  const opening = new Profile();
  const inset = holderInset(wall);
  const end = wall.holderFit === "wall" ? `max(${holderEnd}, ${taperedEnd} - ${t})` : String(inset);
  const expressions = holderOpening(reaches, end);
  const points = holderOpening(fit.reach, inset).map(([sx, sy, dx, dy], i) => {
    const [, , ex, ey] = expressions[i];
    return opening.point([cx + sx * (width / 2 - dx), cy + sy * (depth / 2 - dy)], {
      x: `(${x}) + ${sx} * ((${w})/2 - (${ex}))`,
      y: `(${y}) + ${sy} * ((${d})/2 - (${ey}))`,
    });
  });
  points.forEach((a, i) => opening.curve("line", { a, b: points[(i + 1) % points.length] }));
  design.extrude("Holder chamfers", profile("Holder chamfers", opening, z), "cut", height);
}
