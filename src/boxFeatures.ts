import type { BoxFeature, BoxKind } from "./gridform-model";
export type { BoxFeature, BoxKind } from "./gridform-model";
import {
  defaultBottomRecess,
  defaultPartition,
  uid,
  type Params,
  type Partition,
  type Side,
  type WallFeature,
} from "./model";
import { defaultWallThickness, nextPartitionPosition } from "./wallFeatures";

export type BoxMode = "box" | "custom";
export const wallSides = ["front", "right", "back", "left"] as const;
export const isWallSide = (kind: string): kind is Side =>
  wallSides.some((side) => side === kind);
const shared = [
  "edge",
  "walls",
  ...wallSides,
  "label",
  "partition",
  "recess",
  "magnets",
  "screws",
  "scoop",
] as const;
export function boxKinds(_mode: BoxMode): readonly BoxKind[] {
  return shared;
}

function legacyList(p: Params, mode: BoxMode): BoxFeature[] {
  // Saved presets from before the library have no explicit feature list.
  const configured: Record<BoxKind, boolean> = {
    edge:
      !!p.colorTopEdge ||
      !!p.topEdgeColor ||
      (p.topEdge !== undefined &&
        p.topEdge !== (mode === "box" ? "stackable" : "flat")) ||
      (mode === "box" ? p.surfaceOffset !== undefined : !!p.surfaceOffset),
    walls:
      !!Object.keys(p.walls ?? {}).length ||
      (p.wallThickness !== undefined &&
        p.wallThickness !== defaultWallThickness),
    front: false,
    right: false,
    back: false,
    left: false,
    label: p.label,
    partition: !!p.partition?.enabled,
    recess: !!p.bottomRecess?.enabled,
    magnets: p.magnets,
    screws: p.screws,
    scoop: p.scoop,
  };
  return boxKinds(mode)
    .filter((k) => configured[k])
    .map((kind) => ({ kind }));
}

// Original entries predate instance IDs. Their kind remains a stable key.
export const boxId = (feature: BoxFeature) => feature.id ?? feature.kind;
export const isSuppressed = (f: BoxFeature) =>
  !!f.saved || f.partition?.enabled === false;

export function boxFeatureList(p: Params, mode: BoxMode): BoxFeature[] {
  const list = p.boxFeatures ?? legacyList(p, mode);
  // Read old revisions without mutating them. Split grouped wall edits into
  // stable side entries, including the contents of any suppressed versions.
  const result: BoxFeature[] = [];
  for (const f of list) {
    if (f.kind === "partition" && !f.partition) {
      const partition = f.saved?.partition ?? p.partition ?? defaultPartition;
      result.push({
        ...f,
        saved: undefined,
        partition:
          partition.enabled === !f.saved
            ? partition
            : { ...partition, enabled: !f.saved },
      });
    } else if (f.kind === "walls" && f.saved?.walls) {
      const { walls, ...saved } = f.saved;
      result.push({ ...f, saved });
      for (const side of wallSides) {
        if (walls[side])
          result.push({
            kind: side,
            id: boxId(f) + "-" + side,
            name: f.name ? f.name + " · " + side : undefined,
            saved: { walls: { [side]: walls[side] } },
          });
      }
    } else result.push(f);
  }
  for (const side of wallSides) {
    if (p.walls?.[side] && !result.some((f) => f.kind === side && !f.saved)) {
      result.push({ kind: side });
    }
  }
  return result;
}

export function addPartition(
  p: Params,
  mode: BoxMode,
  source?: Partition,
  name?: string,
): Partial<Params> {
  const list = boxFeatureList(p, mode);
  const template = source ?? defaultPartition;
  const direction = template.direction;
  const position = nextPartitionPosition(p, direction);
  const partition: Partition = {
    ...template,
    enabled: position !== undefined,
    position: position ?? template.position,
  };
  const existing = list.filter((f) => f.kind === "partition");
  let number = existing.length + 1;
  while (list.some((f) => f.name === "Partition " + number)) number++;
  const f: BoxFeature = existing.length
    ? {
        kind: "partition",
        id: uid(),
        name: name ?? "Partition " + number,
        partition,
      }
    : { kind: "partition", partition };
  return { partition: undefined, boxFeatures: [...list, f] };
}

export function editPartition(
  p: Params,
  mode: BoxMode,
  id: string,
  partition: Partition,
): Partial<Params> {
  return {
    partition: undefined,
    boxFeatures: boxFeatureList(p, mode).map((f) =>
      boxId(f) === id && f.kind === "partition" ? { ...f, partition } : f,
    ),
  };
}

function wallDelta(p: Params, side: Side, wall?: WallFeature): Partial<Params> {
  const walls = { ...p.walls };
  if (wall) walls[side] = wall;
  else delete walls[side];
  return { walls };
}

export function duplicateWall(
  p: Params,
  mode: BoxMode,
  source: BoxFeature,
  copyId: string,
  name: string,
) {
  const side = source.kind;
  if (!isWallSide(side)) return;
  const list = boxFeatureList(p, mode);
  const opposite = {
    front: "back",
    back: "front",
    left: "right",
    right: "left",
  } as const;
  const target = [opposite[side], ...wallSides].find(
    (s) => !list.some((f) => f.kind === s),
  );
  const wall = structuredClone((source.saved ?? p).walls?.[side]);
  if (target)
    return {
      ...wallDelta(p, target, wall),
      boxFeatures: [...list, { kind: target, id: copyId }],
    };
  return {
    boxFeatures: [
      ...list,
      { kind: side, id: copyId, name, saved: { walls: { [side]: wall } } },
    ],
  };
}

// A change to the shared dimension must neither add a timeline entry nor
// reactivate a suppressed wall customization on the other preset.
export function shareWallThickness(
  p: Params,
  mode: BoxMode,
  wallThickness: number,
): Params {
  const boxFeatures = boxFeatureList(p, mode);
  const versions = boxFeatures.filter((f) => f.kind === "walls");
  const walls = versions.find((f) => !f.saved) ?? versions[0];
  // When every alternate is suppressed, none owns the shared dimension.
  if (walls?.saved && versions.length > 1) return p;
  if (!walls?.saved) return { ...p, boxFeatures, wallThickness };
  return {
    ...p,
    boxFeatures: boxFeatures.map((f) =>
      f === walls ? { ...f, saved: { ...f.saved, wallThickness } } : f,
    ),
  };
}

function enable(
  p: Params,
  kind: Exclude<BoxKind, "partition">,
): Partial<Params> {
  if (isWallSide(kind)) return {};
  switch (kind) {
    case "edge":
    case "walls":
      return {};

    case "recess":
      return {
        bottomRecess: {
          ...(p.bottomRecess ?? defaultBottomRecess),
          enabled: true,
        },
      };
    default:
      return { [kind]: true };
  }
}

// Reset just the settings owned by this feature. The standard box keeps its
// inherent rim and plain walls when their customizations are removed.
function defaults(kind: BoxKind, mode: BoxMode): Partial<Params> {
  switch (kind) {
    case "edge":
      return {
        topEdge: mode === "box" ? "stackable" : "flat",
        surfaceOffset: mode === "box" ? undefined : 0,
        topEdgeColor: undefined,
        colorTopEdge: undefined,
      };
    case "walls":
      return { wallThickness: undefined };
    case "label":
      return {
        label: false,
        labelStyle: undefined,
        labelHooks: undefined,
        labelSupport: undefined,
        labelSlotWidth: undefined,
        additionalLabels: undefined,
        labelAngle: undefined,
        labelHeight: undefined,
        labelClearance: undefined,
        hideLabelInsert: undefined,
        tabWidth: undefined,
        centerRib: undefined,
        sideRibs: undefined,
        supportColor: undefined,
        colorTab: undefined,
        transparentTab: undefined,
        tabColor: undefined,
        lettering: undefined,
      };
    case "partition":
      return { partition: undefined };
    case "recess":
      return { bottomRecess: undefined };
    case "magnets":
      return { magnets: false, magnetCount: undefined, magnetDiameter: undefined, magnetDepth: undefined, magnetPitch: undefined };
    case "screws":
      return { screws: false, screwCount: undefined, screwDiameter: undefined, screwDepth: undefined, screwPitch: undefined };
    default:
      return { [kind]: false };
  }
}

export function boxSettingsSnapshot(p: Params, mode: BoxMode, kind: BoxKind) {
  if (isWallSide(kind)) return { walls: { [kind]: p.walls?.[kind] } };
  return Object.fromEntries(
    (Object.keys(defaults(kind, mode)) as (keyof Params)[]).map((key) => [
      key,
      p[key],
    ]),
  );
}

export function boxEditorParams(
  p: Params,
  mode: BoxMode,
  feature?: BoxFeature,
) {
  if (feature?.partition) return { ...p, partition: feature.partition };
  if (feature?.saved && isWallSide(feature.kind))
    return {
      ...p,
      ...wallDelta(p, feature.kind, feature.saved.walls?.[feature.kind]),
    };
  // Clear missing optional fields too, including after a JSON round trip.
  return feature?.saved
    ? { ...p, ...defaults(feature.kind, mode), ...feature.saved }
    : p;
}

export function boxFeatureChange(
  p: Params,
  mode: BoxMode,
  id: string,
  action: "add" | "delete" | "toggle",
): Partial<Params> {
  const list = boxFeatureList(p, mode);
  if (action === "add") {
    const kind = boxKinds(mode).find((k) => k === id);
    if (kind === "partition") return addPartition(p, mode);
    if (!kind || list.some((f) => f.kind === kind)) return {};
    return { ...enable(p, kind), boxFeatures: [...list, { kind }] };
  }
  const feature = list.find((f) => boxId(f) === id);
  if (!feature) return {};
  const { kind, saved } = feature;
  if (feature.partition) {
    if (action === "delete")
      return {
        partition: undefined,
        boxFeatures: list.filter((f) => f !== feature),
      };
    return editPartition(p, mode, id, {
      ...feature.partition,
      enabled: !feature.partition.enabled,
    });
  }
  const reset = isWallSide(kind) ? wallDelta(p, kind) : defaults(kind, mode);
  if (action === "delete")
    return {
      ...(saved ? {} : reset),
      boxFeatures: list.filter((f) => f !== feature),
    };
  return {
    ...(isWallSide(kind)
      ? wallDelta(p, kind, saved?.walls?.[kind])
      : { ...reset, ...saved }),
    boxFeatures: list.map((f) => {
      if (f === feature && saved) return { ...f, saved: undefined };
      if (f.kind === kind && !f.saved)
        return { ...f, saved: boxSettingsSnapshot(p, mode, kind) };
      return f;
    }),
  };
}
