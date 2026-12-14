import { gridPitch, type Params, type Pt } from "./model";
import type { PresetKernel } from "./presetSolid";
import type { GridFeature } from "./gridFeatures";

type Placement = {
  placement: "all" | "corners" | "custom";
  // Custom selections persist when a row or column is temporarily removed.
  cells?: Pt[];
};
export type Hardware = Placement &
  (
    | {
        kind: "magnets";
        pattern: "four" | "diagonal" | "opposite";
        pitch: number;
        diameter: number;
        depth: number;
      }
    | {
        kind: "mounts";
        diameter: number;
        seat: "plain" | "countersink" | "counterbore";
        head: number;
        depth: number;
        x: number;
        y: number;
      }
    | {
        kind: "feet";
        style: "recess" | "printed";
        diameter: number;
        depth: number;
        height: number;
        inset: number;
        x?: number;
        y?: number;
      }
  );
export type HardwareFeature = GridFeature & Hardware;
export function isHardware(f: GridFeature): f is HardwareFeature {
  return f.kind === "magnets" || f.kind === "mounts" || f.kind === "feet";
}
export const screwSizes = {
  M3: { diameter: 3.4, head: 6.4, depth: 3 },
  M4: { diameter: 4.5, head: 8.4, depth: 4 },
  M5: { diameter: 5.5, head: 10.4, depth: 5 },
};

export const hardwareDefaults = {
  magnets: {
    kind: "magnets",
    placement: "all",
    pattern: "four",
    pitch: 26,
    diameter: 6.5,
    depth: 2.4,
  },
  mounts: {
    kind: "mounts",
    placement: "corners",
    seat: "countersink",
    ...screwSizes.M3,
    x: 0,
    y: 0,
  },
  feet: {
    kind: "feet",
    placement: "corners",
    style: "recess",
    diameter: 8,
    depth: 1.2,
    height: 2,
    inset: 14.5,
  },
} satisfies Record<Hardware["kind"], Hardware>;

export function seatDepth(f: Extract<Hardware, { kind: "mounts" }>) {
  if (f.seat === "plain") return 0;
  return f.seat === "countersink" ? (f.head - f.diameter) / 2 : f.depth;
}

export function requiredThickness(f: Hardware) {
  const depth =
    f.kind === "mounts"
      ? seatDepth(f)
      : f.kind === "feet" && f.style === "printed"
        ? 0
        : f.depth;
  return Math.ceil((depth + 0.8) * 100 - 1e-8) / 100;
}

export function activeFloor(p: Params) {
  return p.gridFeatures?.find(
    (f): f is Extract<GridFeature, { kind: "floor" }> =>
      f.kind === "floor" && !f.suppressed,
  );
}

export function hardwareCells(
  p: Params,
  placement: Placement["placement"],
  cells: Pt[] = [],
): Pt[] {
  if (placement === "custom")
    return cells.filter(([x, y]) => x < p.cols && y < p.rows);
  const selected: Pt[] = [];
  for (let y = 0; y < p.rows; y++)
    for (let x = 0; x < p.cols; x++) {
      if (
        placement === "all" ||
        ((x === 0 || x === p.cols - 1) && (y === 0 || y === p.rows - 1))
      )
        selected.push([x, y]);
    }
  return selected;
}

// Offsets from the socket center. A single row or column still gets two ends.
function offsets(f: Hardware, p: Params, col: number, row: number): Pt[] {
  if (f.kind === "mounts") return [[f.x, f.y]];
  if (f.kind === "magnets") {
    const d = f.pitch / 2;
    if (f.pattern === "diagonal")
      return [
        [-d, -d],
        [d, d],
      ];
    if (f.pattern === "opposite")
      return [
        [-d, d],
        [d, -d],
      ];
    return [
      [-d, -d],
      [d, d],
      [-d, d],
      [d, -d],
    ];
  }
  if (f.placement !== "corners") return [[f.x ?? 0, f.y ?? 0]];
  const d = gridPitch / 2 - f.inset;
  const ends = (i: number, n: number) =>
    n === 1 ? [-d, d] : [i === 0 ? -d : d];
  return ends(col, p.cols).flatMap((x) =>
    ends(row, p.rows).map((y): Pt => [x, y]),
  );
}

// A recess on the underside can share XY space with a top pocket if
// enough material remains between them. The screw shaft always goes through.
type Zone = { radius: number; low: number; high: number };
function clearanceZones(f: Hardware, t: number): Zone[] {
  const radius = f.diameter / 2;
  if (f.kind === "feet")
    return [
      { radius, low: -f.height, high: f.style === "printed" ? 0 : f.depth },
    ];
  if (f.kind === "magnets") return [{ radius, low: t - f.depth, high: t }];
  const zones = [{ radius, low: 0, high: t }];
  if (f.seat !== "plain")
    zones.push({ radius: f.head / 2, low: t - seatDepth(f), high: t });
  return zones;
}

export type HardwarePlan = {
  feature: HardwareFeature;
  points: Pt[];
  skipped: number;
  error?: string;
};

export function printedFeetRise(plans: HardwarePlan[]) {
  const feet = plans.find(
    (plan) => plan.feature.kind === "feet" && plan.points.length,
  )?.feature;
  return feet?.kind === "feet" && feet.style === "printed" ? feet.height : 0;
}

export function hardwareLayout(p: Params): HardwarePlan[] {
  const floor = activeFloor(p);
  const entries: HardwarePlan[] = [];
  const occupied = new Map<
    string,
    { x: number; y: number; zones: Zone[]; plan: HardwarePlan }[]
  >();
  for (const f of p.gridFeatures ?? []) {
    if (f.suppressed || !isHardware(f)) continue;
    const plan: HardwarePlan = { feature: f, points: [], skipped: 0 };
    entries.push(plan);
    if (!floor) continue;
    const zones = clearanceZones(f, floor.thickness);
    const r = Math.max(...zones.map((z) => z.radius));
    for (const [col, row] of hardwareCells(p, f.placement, f.cells)) {
      if (floor.openCells?.some(([x, y]) => x === col && y === row)) {
        plan.skipped++;
        continue;
      }
      const key = col + "," + row;
      const used = occupied.get(key) ?? [];
      for (const [x, y] of offsets(f, p, col, row)) {
        if (Math.max(Math.abs(x), Math.abs(y)) + r > 17.5)
          plan.error =
            "Reduce the diameter or move the pattern closer to the socket center.";
        const hit = used.find((o) => {
          const distance = Math.hypot(x - o.x, y - o.y);
          return zones.some((a) =>
            o.zones.some(
              (b) =>
                a.low < b.high + 0.5 - 1e-8 &&
                b.low < a.high + 0.5 - 1e-8 &&
                distance < a.radius + b.radius + 0.5 - 1e-8,
            ),
          );
        });
        if (hit) {
          const names = {
            magnets: "magnet pockets",
            mounts: "mounting holes",
            feet: "feet",
          };
          const conflict =
            hit.plan === plan
              ? names[f.kind]
              : names[hit.plan.feature.kind] + " and " + names[f.kind];
          const message =
            "Leave 0.5 mm between " +
            conflict +
            " in column " +
            (col + 1) +
            ", row " +
            (row + 1) +
            ".";
          plan.error = hit.plan.error = message;
        }
        used.push({ x, y, zones, plan });
        plan.points.push([
          (col - (p.cols - 1) / 2) * gridPitch + x,
          (row - (p.rows - 1) / 2) * gridPitch + y,
        ]);
      }
      occupied.set(key, used);
    }
    if (plan.points.length && requiredThickness(f) > floor.thickness)
      plan.error =
        "Increase floor thickness to at least " + requiredThickness(f) + " mm.";
  }
  return entries;
}

export function applyHardware<S>(
  panel: S,
  thickness: number,
  plans: HardwarePlan[],
  k: PresetKernel<S>,
) {
  let rise = 0;
  for (const { feature: f, points, error } of plans) {
    if (error) throw Error(error);
    if (!points.length) continue;
    const r = f.diameter / 2;
    const repeat = (tool: S) => {
      const copies = points.map(([x, y]) => k.copyAt(tool, [x, y, 0]));
      return copies.length === 1 ? copies[0] : k.group(copies);
    };
    if (f.kind === "magnets") {
      panel = k.cut(
        panel,
        repeat(k.cylinder(r, f.depth + 0.1, [0, 0, thickness - f.depth])),
      );
    } else if (f.kind === "mounts") {
      let cutter = k.cylinder(r, thickness + 0.2, [0, 0, -0.1]);
      if (f.seat !== "plain") {
        const depth = seatDepth(f);
        const z = thickness - depth;
        const seat =
          f.seat === "counterbore"
            ? k.cylinder(f.head / 2, depth + 0.1, [0, 0, z])
            : k.frustum(r, f.head / 2 + 0.1, depth + 0.1, z);
        cutter = k.fuse(cutter, seat);
      }
      panel = k.cut(panel, repeat(cutter));
    } else if (f.style === "recess") {
      panel = k.cut(panel, repeat(k.cylinder(r, f.depth + 0.1, [0, 0, -0.1])));
    } else {
      rise = f.height;
      panel = k.fuse(panel, repeat(k.cylinder(r, rise, [0, 0, -rise])));
    }
  }
  return { panel, rise };
}
