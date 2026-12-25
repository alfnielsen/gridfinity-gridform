import { unpackMesh } from "./meshData";
import { clearanceRange, insertAngleRange, insertHeightRange, minSlotWidth } from "./removableLabel";
import { z } from "zod";
import type { GridformModelFile } from "./gridform-model";
import { footHoleDepthRange, footHoleDiameterRange, gridPitch, labelFonts, magnetPatternNames, holePitchRange, railThicknessRange, textAlignments } from "./model";
import { normalizeTags } from "./modelTags";

// Validate inactive presets too, before any
// imported data reaches the editor, geometry workers or local storage.
const num = z.number();
const bool = z.boolean();
const str = z.string();
const id = str.min(1);
const pt = z.tuple([num, num]);
const vec = z.tuple([num, num, num]);
const side = z.enum(["left", "right", "front", "back"]);
const offsets = z.record(side, num);
const fill = z.enum(["solid", "edge"]);
const color = str.regex(/^#[0-9a-f]{6}$/i);
const material = z.enum(["box", "transparent", "color"]);
const font = z.enum(labelFonts);
const align = z.enum(textAlignments);
const feature = { id, name: str.optional(), suppressed: bool.optional() };
const hardware = {
  placement: z.enum(["all", "corners", "custom"]),
  cells: pt.array().optional(), diameter: num, depth: num,
};
const gridFeature = z.discriminatedUnion("kind", [
  z.object({ ...feature, kind: z.literal("offset"), offsets, fill, linkedOffsets: bool.optional() }),
  z.object({ ...feature, kind: z.literal("minimal-filament"),
    thickness: num.min(railThicknessRange[0]).max(railThicknessRange[1]).optional() }),
  z.object({ ...feature, kind: z.literal("floor"), thickness: num, includeOffsets: bool,
    chamfer: num, color: color.optional(), openCells: pt.array().optional() }),
  z.object({ ...feature, kind: z.literal("stackable-bottom"),
    style: z.enum(["full-edges", "corners-only", "box-fitting"]), sectionLength: num.optional() }),
  z.object({ ...feature, kind: z.literal("wall"), stackable: bool.optional(), cornerLayerHolder: bool.optional(),
    holderFit: z.enum(["stackable", "flat", "wall"]).optional(),
    holderHeight: num.optional(), holderReach: z.union([num, z.record(side, num)]).optional(),
    sides: side.array(), height: num, thickness: num, radius: num }),
  z.object({ ...feature, kind: z.literal("handle"), side, width: num, height: num, offset: num, radius: num,
    style: z.enum(["grip", "tee", "cutout", "ring", "disc", "vee", "hooks", "pull"]),
    thickness: num.optional(), matchWallThickness: bool.optional(), baseThickness: num.optional(),
    stemWidth: num.optional(), barRadius: num.optional(), fillet: num.optional(),
    diameter: num.optional(), vWidth: num.optional(), vHeight: num.optional(),
    hookWidth: num.optional(), hookHeight: num.optional(), curlRadius: num.optional(),
    arcAngle: num.optional(), bendRadius: num.optional(), bendAngle: num.optional(),
    curveOut: bool.optional(), curveAngle: num.optional(), topTab: bool.optional(),
    tabLength: num.optional(), tabThickness: num.optional(), matchHandleThickness: bool.optional() }),
  z.object({ ...feature, ...hardware, kind: z.literal("magnets"),
    pattern: z.enum([...magnetPatternNames, "opposite"]), pitch: num }),
  z.object({ ...feature, ...hardware, kind: z.literal("mounts"),
    layout: z.enum(["single", "tabs"]).optional(),
    seat: z.enum(["plain", "countersink", "counterbore"]), head: num, x: num, y: num }),
  z.object({ ...feature, ...hardware, kind: z.literal("feet"), style: z.enum(["recess", "printed"]),
    height: num, inset: num, x: num.optional(), y: num.optional() }),
]);

const partition = z.object({
  enabled: bool, direction: z.enum(["front-back", "left-right"]), position: num,
  heightMode: z.enum(["full", "custom", "tab"]).optional(), height: num.optional(),
});
const wall = z.union([
  z.object({ kind: z.literal("open"), cornerRadius: num.nonnegative().optional() }),
  z.object({ kind: z.literal("cutout"), width: num.positive(), depth: num.positive().optional(),
    offset: num.optional(), bottomOffset: num.nonnegative().optional(),
    angle: num.min(0).max(60).optional(), topRadius: num.nonnegative(), bottomRadius: num.nonnegative() }),
  z.object({ kind: z.literal("pattern"), pattern: z.enum(["hexagon", "diamond"]),
    finish: z.enum(["engraved", "through"]), size: z.enum(["small", "medium", "large"]).optional() }),
  z.object({ kind: z.enum(["window", "transparent"]), width: num, paneHeight: num.optional(),
    fixedEdge: z.enum(["bottom", "top"]).optional(), verticalOffset: num.optional(),
    thickness: num.optional(), aboveScoop: bool.optional(), scoopGap: num.optional() }),
]);
const maxCells = 12;
const cells = z.int().min(1).max(maxCells);
const slotWidth = num.min(minSlotWidth).max(maxCells * gridPitch).optional();
const settings = z.object({
  cols: cells, rows: cells, units: z.int().min(1).max(24), offsets, fill,
  magnets: bool, screws: bool, label: bool, scoop: bool,
  magnetCount: z.int().min(1).max(9).optional(),
  magnetPitch: num.min(holePitchRange[0]).max(holePitchRange[1]).optional(),
  magnetDiameter: num.min(footHoleDiameterRange[0]).max(footHoleDiameterRange[1]).optional(),
  magnetDepth: num.min(footHoleDepthRange[0]).max(footHoleDepthRange[1]).optional(),
  screwCount: z.int().min(1).max(9).optional(),
  screwPitch: num.min(holePitchRange[0]).max(holePitchRange[1]).optional(),
  screwDiameter: num.min(footHoleDiameterRange[0]).max(footHoleDiameterRange[1]).optional(),
  screwDepth: num.min(footHoleDepthRange[0]).max(footHoleDepthRange[1]).optional(),
  baseName: str.optional(), wallThickness: num.optional(), linkedOffsets: bool.optional(),
  labelStyle: z.enum(["fixed", "removable", "clip"]).optional(),
  labelHooks: z.enum(["left", "right", "both"]).optional(),
  labelSupport: z.enum(["none", "center", "full"]).optional(),
  labelSlotWidth: slotWidth,
  additionalLabels: z.array(z.object({ text: str, slotWidth })).optional(),
  labelAngle: num.min(insertAngleRange[0]).max(insertAngleRange[1]).optional(),
  labelHeight: num.min(insertHeightRange[0]).max(insertHeightRange[1]).optional(),
  labelClearance: num.min(clearanceRange[0]).max(clearanceRange[1]).optional(),
  hideLabelInsert: bool.optional(),
  tabWidth: z.enum(["full", "left", "right"]).optional(),
  centerRib: bool.optional(), sideRibs: bool.optional(), supportColor: z.enum(["box", "tab", "edge"]).optional(),
  colorTab: bool.optional(), transparentTab: bool.optional(), colorTopEdge: bool.optional(),
  tabColor: color.optional(), topEdgeColor: color.optional(),
  lettering: z.object({ text: str, height: num, fontSize: num, font: font.optional(), align,
    padding: z.partialRecord(side, num).optional(), style: z.enum(["engraved", "raised", "colored"]),
    material: material.optional(), color: color.optional() }).optional(),
  partition: partition.optional(),
  bottomRecess: z.object({ enabled: bool, width: num, length: num, depth: num.optional(),
    ceilingOverlap: num.nonnegative().optional(),
    crossSupport: bool.optional(), support: z.enum(["none", "cross", "vertical", "horizontal"]).optional(),
    matchSides: bool.optional(), matchScoop: bool.optional(), widthFrom: z.enum(["front", "back", "manual"]).optional(),
    lengthFrom: z.enum(["left", "right", "manual"]).optional(), material, color }).optional(),
  walls: z.partialRecord(side, wall).optional(), topEdge: z.enum(["flat", "stackable"]).optional(),
  surfaceOffset: num.optional(),
});
const preset = settings.extend({
  gridFeatures: gridFeature.array().optional(),
  boxFeatures: z.object({
    kind: z.enum(["edge", "walls", "front", "right", "back", "left", "label", "partition",
      "recess", "magnets", "screws", "scoop"]),
    id: id.optional(), name: str.optional(), partition: partition.optional(), saved: settings.partial().optional(),
  }).array().optional(),
});

const projection = z.object({ edge: num, type: str });
const segment = z.union([
  z.object({ kind: z.literal("line"), length: num, angle: num, constraint: z.enum(["angle", "horizontal", "vertical"]) }),
  z.object({ kind: z.literal("arc"), radius: num, angle: num, sweep: num }),
]);
const shape = { id, x: num, y: num, construction: bool.optional(), projection: projection.optional() };
const entity = z.discriminatedUnion("kind", [
  z.object({ ...shape, kind: z.enum(["rect", "ellipse"]), width: num, height: num }),
  z.object({ ...shape, kind: z.literal("circle"), radius: num }),
  z.object({ ...shape, kind: z.literal("polygon"), radius: num, sides: z.int().min(3).max(64), angle: num }),
  z.object({ ...shape, kind: z.literal("text"), text: str, size: num, font: font.optional(), align: align.optional() }),
  z.object({ ...shape, kind: z.literal("path"), segments: segment.array(), standalone: bool.optional() }),
]);
const axis = z.enum(["horizontal", "vertical"]);
const centerline = z.object({ axis });
const point = z.object({ entity: id, handle: str });
const curve = z.object({ entity: id, curve: num });
const edgeTarget = z.union([curve, projection]);
const relation = z.object({ id, name: str.optional(), expression: str.optional() }).and(z.union([
  z.object({ kind: z.enum(["spaceX", "spaceY"]), a: point, rest: point.array() }),
  z.object({ kind: z.literal("distance"), a: point, b: z.union([point, edgeTarget]), value: num,
    mode: z.enum(["direct", "horizontal", "vertical"]).optional() }),
  z.object({ kind: z.enum(["xPosition", "yPosition"]), a: point, value: num }),
  z.object({ kind: z.literal("centerline"), a: point, b: centerline }),
  z.object({ kind: z.enum(["pointOnLine", "pointOnCurve", "midpoint"]), a: point, b: curve }),
  z.object({ kind: z.literal("fix"), a: point, position: pt }),
  z.object({ kind: z.literal("fix"), a: z.object({ entity: id }), shape: entity }),
  z.object({ kind: z.enum(["equal", "concentric", "collinear", "parallel"]), a: curve, b: curve }),
  z.object({ kind: z.literal("gap"), a: curve, b: curve, value: num }),
  z.object({ kind: z.literal("circleGap"), a: curve, b: edgeTarget, side: num, value: num }),
  z.object({ kind: z.literal("symmetric"), a: z.union([point, curve]), b: z.union([point, curve]),
    axis: z.union([centerline, curve]), reverse: bool.optional() }),
  z.object({ kind: z.enum(["radius", "diameter", "lineAngle"]), a: curve, value: num }),
  z.object({ kind: z.literal("angle"), a: curve, b: curve, value: num, side: num,
    reverseA: bool.optional(), reverseB: bool.optional() }),
  z.object({ kind: z.enum(["horizontal", "vertical", "coincident"]), a: point, b: point }),
  z.object({ kind: z.literal("perpendicular"), a: curve, b: edgeTarget, endpoint: z.literal([0, 1]).optional() }),
  z.object({ kind: z.literal("tangent"), a: curve, b: edgeTarget, side: num }),
]));
const variable = z.object({ name: str, expression: str });
const generator = z.object({ id, sources: id.array() }).and(z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("offset"), distance: str, guide: bool }),
  z.object({ kind: z.literal("linear"), count: str, spacing: str, angle: str, rows: str, rowSpacing: str }),
  z.object({ kind: z.literal("circular"), count: str, sweep: str, centerX: str, centerY: str, rotate: bool }),
]));
const face = z.object({ index: num, origin: vec, normal: vec, surface: str.optional(),
  boxSurface: bool.optional(), surfaceZ: num.optional(), center: vec.optional() });
const edge = z.object({ index: num, midpoint: vec, length: num.optional(), direction: vec.optional(),
  radius: num.optional(), type: str, surfaceZ: num.optional() });
const image = z.object({
  source: z.object({ name: str, dataUrl: str.regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/), aspect: num.positive() }),
  calibration: z.tuple([pt, pt]).optional(), calibrationAngle: num.optional(),
  rotation: num.optional(), flipX: bool.optional(), flipY: bool.optional(),
  opacity: num, width: num, x: num, y: num,
});
const steps = z.discriminatedUnion("kind", [
  z.object({ ...feature, kind: z.literal("sketch"), face, entities: entity.array(), outline: num.array().array(),
    referenceImage: image.optional(), boundary: z.object({ index: num, type: str, points: pt.array(),
      arc: z.object({ center: pt, radius: num, start: num, sweep: num }).optional() }).array().optional(),
    mirrorAxis: axis.optional(), relations: relation.array().optional(), variables: variable.array().optional(),
    generators: generator.array().optional() }),
  z.object({ ...feature, kind: z.enum(["cut", "extrude"]), sketch: id, depth: num,
    pocket: z.object({
      cutAngle: num.min(1).max(90).optional(),
      cutDirection: num.min(0).max(360).optional(),
      floorAngle: num.min(-89).max(89).optional(),
      floorDirection: num.min(0).max(360).optional(),
      clearAbove: bool.optional(),
    }).optional() }),
  z.object({ ...feature, kind: z.enum(["fillet", "chamfer"]), edge, additionalEdges: edge.array().optional(), size: num }),
  z.object({ ...feature, kind: z.literal("push"), face, distance: num, snap: num.optional(), snapFaces: bool.optional() }),
  z.object({ ...feature, kind: z.literal("pattern"), source: id, layout: z.enum(["linear", "circular", "mirror"]),
    axis: z.literal([0, 1, 2]), count: z.int().min(2).max(64), spacing: num, sweep: num, center: vec }),
]).array();
const mode = z.enum(["grid", "box", "custom"]);
const parameter = variable.extend({ target: z.object({ id, label: str }).optional() });
const mm = num.positive().max(10000);
const opening = z.object({
  columns: z.int().min(1).max(64), rows: z.int().min(1).max(64),
  pitch: mm, rowPitch: mm, y: num, width: mm, depth: mm, radius: num.nonnegative(),
});
const stock = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("imported"), format: z.enum(["step", "stl", "3mf"]),
    source: z.object({ geometryData: str.min(1) }), position: vec, rotation: vec,
    scale: num.positive(), color: color.optional() }).refine(({ format, source }) => {
    if (format === "step") return /^\s*CASCADE Topology V\d+,/.test(source.geometryData);
    try { unpackMesh(source.geometryData); return true; }
    catch { return false; }
  }, "Invalid imported geometry"),
  z.object({ kind: z.enum(["plate", "tray"]), width: mm, depth: mm, height: mm,
    radius: num.nonnegative(), wall: mm.optional(), openings: opening.array() }),
  z.object({ kind: z.literal("cup"), diameter: mm, height: mm, wall: mm }),
  z.object({ kind: z.literal("collar"), diameter: mm, height: mm, bore: mm }),
  z.object({ kind: z.literal("axle"), diameter: mm, length: mm, flat: num.nonnegative() }),
  z.object({ kind: z.literal("carousel"), diameter: mm, height: mm, wall: mm,
    bore: mm, hub: mm, hubHeight: mm, shelf: mm }),
]);
const body = z.object({
  mode, presets: z.record(mode, preset), steps, stock: stock.optional(),
  moduleSteps: z.partialRecord(mode, steps).optional(),
  parameters: z.partialRecord(mode, parameter.array()).optional(),
}).refine(value => !value.stock || value.mode === "grid", "Invalid stock timeline")
  .refine(({ stock, moduleSteps }) => stock?.kind !== "imported" || stock.format === "step" ||
    !moduleSteps?.grid?.length, "Triangle meshes cannot contain CAD features");
const part = z.object({ id, name: str.trim().min(1), body });
const file = z.object({
  format: z.literal("gridform-model"), version: z.literal(1), name: str.trim().min(1),
  tags: str.array().transform(normalizeTags).optional(),
  timestamp: z.iso.datetime({ offset: true }).optional(),
  project: body.safeExtend({
    parts: part.array().refine(parts => new Set(parts.map(p => p.id)).size === parts.length,
      "Part IDs must be unique").optional(),
    partNotes: str.optional(),
  }),
});

export function parseModel(json: string): GridformModelFile {
  let value;
  try { value = JSON.parse(json); }
  catch { throw Error("Couldn’t read this file. Choose a valid JSON file."); }
  return validateModel(value);
}

export function validateModel(value: unknown): GridformModelFile {
  if (!value || typeof value !== "object" || !("format" in value) || value.format !== "gridform-model")
    throw Error("Choose a Gridform model exported as JSON.");
  if (!("version" in value) || value.version !== 1)
    throw Error("Unsupported Gridform file version. Expected version 1.");
  const result = file.safeParse(value);
  if (!result.success) {
    const path = result.error.issues[0].path.join(".");
    throw Error("Invalid Gridform model" + (path ? " at " + path : "") + ".");
  }
  return result.data;
}
