import { rad } from "./sketchProfiles";
export { rad, segmentAt, isStandalone, canFormProfile, isProfile, hasSketchProfile } from "./sketchProfiles";
import type { ShapeMesh } from "replicad";
import type {
  BottomRecess, EdgeRef, Entity, FaceRef, GridformProject as Project, LabelFont,
  LabelLettering, Params, Partition, PocketSettings, Pt, Relation, Sketch, Step, Vec,
} from "./gridform-model";
export type * from "./gridform-model";
export type { GridformProject as Project } from "./gridform-model";

export const gridPitch = 42;
export const defaultMagnetPocket = { diameter: 6.5, depth: 2.4 };
// The 35.6 mm foot and 26 mm pitch leave 0.5 mm at each edge with Ø8.6.
// The lowest standard floor is at 6.8 mm. Keep 0.8 mm above the pockets.
export const footHoleDiameterRange = [1, 8.6] as const;
export const footHoleDepthRange = [0.2, 6] as const;
// The pitch spans the two outer rows and columns, even on a nine-pocket foot.
export const defaultHolePitch = 26;
export const holePitchRange = [2, 34] as const;
const center: Pt = [0, 0];
const diagonal: Pt[] = [[-13, -13], [13, 13]];
const footCorners: Pt[] = [[-13, -13], [-13, 13], [13, -13], [13, 13]];
const columns: Pt[] = [...footCorners, [-13, 0], [13, 0]];
const perimeter: Pt[] = [...columns, [0, -13], [0, 13]];
export const magnetPatternNames = [
  "one", "diagonal", "three", "four", "five", "six", "seven", "eight", "nine",
] as const;
export const magnetPatterns: Record<typeof magnetPatternNames[number] | "opposite", Pt[]> = {
  one: [center],
  diagonal,
  opposite: [[-13, 13], [13, -13]],
  three: [...diagonal, center],
  four: footCorners,
  five: [...footCorners, center],
  six: columns,
  seven: [...columns, center],
  eight: perimeter,
  nine: [...perimeter, center],
};
export function holePoints(pattern: keyof typeof magnetPatterns, pitch: number): Pt[] {
  const points = magnetPatterns[pattern];
  if (pitch === defaultHolePitch || pattern === "one") return points;
  return points.map(([x, y]) => [Math.sign(x) * pitch / 2, Math.sign(y) * pitch / 2]);
}
function footHoleLayout(count = 4, pitch = defaultHolePitch) {
  const pattern = magnetPatternNames[count - 1];
  return { pattern, pitch, points: holePoints(pattern, pitch) };
}
export function boxMagnetPocket(p: Params) {
  return {
    ...footHoleLayout(p.magnetCount, p.magnetPitch),
    diameter: p.magnetDiameter ?? defaultMagnetPocket.diameter,
    depth: p.magnetDepth ?? defaultMagnetPocket.depth,
  };
}
export function boxScrewHoles(p: Params) {
  return {
    ...footHoleLayout(p.screwCount, p.screwPitch),
    diameter: p.screwDiameter ?? 3,
    depth: p.screwDepth ?? 6,
  };
}
export const defaultRailThickness = 0.8;
// At 1.71 mm the four offset arcs meet at the socket mouth.
export const railThicknessRange = [0.4, 1.6] as const;
export const wallPatterns = {
  hexagon: "Hexagons",
  diamond: "Diamonds",
} as const;
export const patternSizes = { small: 4, medium: 3, large: 2 } as const;
export const paneColor = "#99d7e5";
export const clearOpacity = 0.33;
// 3MF uses #RRGGBBAA for a translucent display color.
export const transparentColor =
  paneColor + Math.round(clearOpacity * 255).toString(16);
export const labelFonts = [
  "Barlow",
  "Barlow Bold",
  "IBM Plex Mono",
  "IBM Plex Mono Bold",
] as const;
export const defaultFont: LabelFont = "Barlow";
export const textAlignments = ["left", "center", "right"] as const;
export const bodyColor = "#e37b42";
export const defaultTabColor = "#f3ce80";
export const defaultTopEdgeColor = "#397a78";
export const defaultInlayColor = "#25394a";
export function textMaterial(label: LabelLettering) {
  return label.material ?? (label.style === "raised" ? "box" : "color");
}
export function letteringColor(label: LabelLettering) {
  const material = textMaterial(label);
  if (material === "transparent") return transparentColor;
  if (material === "box") return bodyColor;
  return label.color ?? defaultInlayColor;
}
export const defaultLettering: LabelLettering = {
  text: "",
  height: 0.6,
  fontSize: 5,
  font: defaultFont,
  align: "center",
  style: "engraved",
};
export const defaultPartition: Partition = {
  enabled: false,
  direction: "front-back",
  position: 50,
};
export const defaultBottomRecess: BottomRecess = {
  enabled: false,
  width: 16,
  length: 16,
  material: "box",
  color: "#397a78",
};
export function relationRefs(r: Relation) {
  return [
    r.a,
    ...("rest" in r ? r.rest : []),
    ...("b" in r ? [r.b] : []),
    ...(r.kind === "symmetric" ? [r.axis] : []),
  ];
}
// Legacy projects store only the Cut-out operations.
export function stepsFor(doc: Project): Step[] {
  return doc.mode === "custom" ? doc.steps : doc.moduleSteps?.[doc.mode] ?? [];
}
export function withSteps(doc: Project, steps: Step[]): Project {
  return doc.mode === "custom" ? {...doc,steps} :
    {...doc,moduleSteps:{...doc.moduleSteps,[doc.mode]:steps}};
}
export type SurfaceMesh = Pick<ShapeMesh, "vertices" | "triangles" | "normals">;
export type FeatureGeometry = {
  owners: Record<number,string>;
  profiles: Record<string,number[]>;
  profileEdges?: Record<string, string[]>;
  supports: Record<string,string | string[]>;
};
export type DisplayMesh = SurfaceMesh & {
  color?: string;
  lines: number[];
  panes?: SurfaceMesh[];
  // Exact face picking uses the assembled solid even when the frame is rendered separately.
  frame?: SurfaceMesh;
  coloredParts?: (SurfaceMesh & { name: string; color: string })[];
};
export type ModelMesh = ShapeMesh & DisplayMesh & {
  // Contiguous triangle index ranges for picking in the spaced parts view.
  layout?: { id: string; name: string; size: Vec; start: number; end: number; color?: string }[];
  features?: FeatureGeometry;
  edgeGroups: { start: number; count: number; edgeId: number }[];
  faces: Record<number, FaceRef>;
  faceEdges?: Record<number, number[]>;
  faceLoops?: Record<number, number[][]>;
  tangentEdges?: Record<number, number[]>;
  resolvedSketches?: Record<string, Sketch>;
  edges: Record<number, EdgeRef>;
  bounds: [Vec, Vec];
  volume: number;
};
export const titles = {
  grid: "Base grid",
  box: "Standard box",
  custom: "Cut-out box",
};
// Keep the full foot and a continuous floor above the screw pilots.
export const maxSurfaceOffset = (units: number) =>
  Number((7 * units - 6.8).toFixed(2));
export function boxSettings(p: Params, mode: "custom" | "box") {
  const max = maxSurfaceOffset(p.units);
  const surfaceOffset = Math.max(
    0,
    Math.min(max, p.surfaceOffset ?? (mode === "box" ? max : 0)),
  );
  return {
    topEdge: p.topEdge ?? (mode === "box" ? "stackable" : "flat"),
    surfaceOffset,
    surfaceZ: 7 * p.units - surfaceOffset,
  };
}
export function initialProject(): Project {
  const base: Params = {
    cols: 3,
    rows: 2,
    units: 3,
    offsets: { left: 0, right: 0, front: 0, back: 0 },
    fill: "solid",
    magnets: false,
    screws: false,
    label: false,
    scoop: false,
  };
  return {
    mode: "grid",
    presets: {
      grid: structuredClone(base),
      box: { ...structuredClone(base), cols: 2, topEdge: "stackable" },
      custom: {
        ...structuredClone(base),
        cols: 2,
        topEdge: "flat",
        surfaceOffset: 0,
      },
    },
    steps: [],
  };
}
export const uid = () => crypto.randomUUID();
export const round = (n: number) => Number(n.toFixed(2));

// Use the finished envelope so offsets, clearances and projecting features
// are reflected in the dimensions alongside the nominal cell counts.
export function modelSize([lo, hi]: ModelMesh["bounds"]): Vec {
  return [round(hi[0] - lo[0]), round(hi[1] - lo[1]), round(hi[2] - lo[2])];
}

export function footprintLabel([width, depth]: Vec) {
  return width + " × " + depth + " mm";
}
export function polygonPoints(e: Extract<Entity, { kind: "polygon" }>): Pt[] {
  return Array.from({ length: e.sides }, (_, i) => [
    e.x + e.radius * Math.cos(rad(e.angle) + (i * 2 * Math.PI) / e.sides),
    e.y + e.radius * Math.sin(rad(e.angle) + (i * 2 * Math.PI) / e.sides),
  ]);
}
export function planeX(normal: Vec): Vec {
  const [x, y, z] = normal;
  if (Math.abs(z) > 0.999999) return [1, 0, 0];
  const len = Math.hypot(x, y);
  return [-y / len, x / len, 0];
}
export const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function angledPocket(pocket?: PocketSettings) {
  return (pocket?.cutAngle ?? 90) !== 90 || !!pocket?.floorAngle;
}

// Travel in world coordinates per mm of depth normal to the sketch.
export function pocketTravel(normal: Vec, pocket?: PocketSettings): Vec {
  const u = planeX(normal), v = cross(normal, u);
  const direction = rad(pocket?.cutDirection ?? 0);
  const offset = Math.tan(rad(90 - (pocket?.cutAngle ?? 90)));
  return normal.map((n, i) =>
    offset * (u[i] * Math.cos(direction) + v[i] * Math.sin(direction)) - n,
  ) as Vec;
}
export const stackingLipHeight = 3.8;
export const stepName = (kind: Step["kind"]) =>
  ({
    push: "Push/Pull",
    pattern: "Pattern",
    sketch: "Sketch",
    cut: "Pocket cut",
    extrude: "Extrusion",
    fillet: "Fillet",
    chamfer: "Chamfer",
  })[kind];
