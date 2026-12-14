import type { ShapeMesh } from "replicad";

export type Vec = [number, number, number];
export type Pt = [number, number];
export const gridPitch = 42;
export type Mode = "grid" | "box" | "custom";
export type Side = "left" | "right" | "front" | "back";
export const wallPatterns = {
  hexagon: "Hexagons",
  diamond: "Diamonds",
} as const;
export const patternSizes = { small: 4, medium: 3, large: 2 } as const;
export type WallFeature =
  | {
      kind: "pattern";
      pattern: keyof typeof wallPatterns;
      finish: "engraved" | "through";
      size?: keyof typeof patternSizes;
    }
  | {
      kind: "window" | "transparent";
      width: number;
      // Older projects may have an unused "height" field. Only opt in explicitly.
      paneHeight?: number;
      fixedEdge?: "bottom" | "top";
      verticalOffset?: number;
      thickness?: number;
      aboveScoop?: boolean;
      scoopGap?: number;
    };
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
export type LabelFont = (typeof labelFonts)[number];
export const defaultFont: LabelFont = "Barlow";
export const textAlignments = ["left", "center", "right"] as const;
export type TextAlignment = (typeof textAlignments)[number];
export const bodyColor = "#e37b42";
export const defaultTabColor = "#f3ce80";
export const defaultTopEdgeColor = "#397a78";
export const defaultInlayColor = "#25394a";
export type LabelLettering = {
  text: string;
  height: number;
  fontSize: number;
  font?: LabelFont;
  align: TextAlignment;
  padding?: Partial<Record<Side, number>>;
  style: "engraved" | "raised" | "colored";
  material?: "box" | "transparent" | "color";
  color?: string;
};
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
export type Partition = {
  enabled: boolean;
  direction: "front-back" | "left-right";
  position: number;
  heightMode?: "full" | "custom" | "tab";
  height?: number;
};
export const defaultPartition: Partition = {
  enabled: false,
  direction: "front-back",
  position: 50,
};
export type BottomRecess = {
  enabled: boolean;
  width: number;
  length: number;
  depth?: number;
  crossSupport?: boolean;
  support?: "none" | "cross" | "vertical" | "horizontal";
  matchSides?: boolean;
  matchScoop?: boolean;
  widthFrom?: "front" | "back" | "manual";
  lengthFrom?: "left" | "right" | "manual";
  material: "box" | "transparent" | "color";
  color: string;
};
export const defaultBottomRecess: BottomRecess = {
  enabled: false,
  width: 16,
  length: 16,
  material: "box",
  color: "#397a78",
};
export type Params = {
  baseName?: string;
  boxFeatures?: import("./boxFeatures").BoxFeature[];
  gridFeatures?: import("./gridFeatures").GridFeature[];
  cols: number;
  rows: number;
  units: number;
  wallThickness?: number;
  offsets: Record<Side, number>;
  fill: "solid" | "edge";
  linkedOffsets?: boolean;
  magnets: boolean;
  screws: boolean;
  label: boolean;
  tabWidth?: "full" | "left" | "right";
  centerRib?: boolean;
  sideRibs?: boolean;
  supportColor?: "box" | "tab" | "edge";
  colorTab?: boolean;
  transparentTab?: boolean;
  colorTopEdge?: boolean;
  tabColor?: string;
  topEdgeColor?: string;
  lettering?: LabelLettering;
  scoop: boolean;
  partition?: Partition;
  bottomRecess?: BottomRecess;
  walls?: Partial<Record<Side, WallFeature>>;
  topEdge?: "flat" | "stackable";
  surfaceOffset?: number;
};
export type Segment =
  | {
      kind: "line";
      length: number;
      angle: number;
      constraint: "angle" | "horizontal" | "vertical";
    }
  | { kind: "arc"; radius: number; angle: number; sweep: number };
export type Entity = {
  id: string;
  x: number;
  y: number;
  construction?: boolean;
  projection?: { edge: number; type: string };
} & (
  | { kind: "rect" | "ellipse"; width: number; height: number }
  | { kind: "circle"; radius: number }
  | { kind: "polygon"; radius: number; sides: number; angle: number }
  | {
      kind: "text";
      text: string;
      size: number;
      font?: LabelFont;
      align?: TextAlignment;
    }
  | { kind: "path"; segments: Segment[] }
);
// An isolated straight line can drive dimensions and tangency without
// contributing an open contour to a pocket or extrusion.
export const canFormProfile = (e: Entity) =>
  e.kind !== "path" || e.segments.length > 1 || e.segments[0]?.kind === "arc";
export const isProfile = (e: Entity) => !e.construction && canFormProfile(e);
export type FaceRef = {
  index: number;
  origin: Vec;
  normal: Vec;
  surface?: string;
  boxSurface?: boolean;
  surfaceZ?: number;
  center?: Vec;
};
export type EdgeRef = {
  index: number;
  midpoint: Vec;
  length?: number;
  direction?: Vec;
  radius?: number;
  type: string;
  surfaceZ?: number;
};
export type PointRef = { entity: string; handle: string };
export type CurveRef = { entity: string; curve: number };
export type Boundary = {
  index: number;
  type: string;
  points: Pt[];
  arc?: { center: Pt; radius: number; start: number; sweep: number };
};
export type EdgeTarget = CurveRef | { edge: number; type: string };
export type DimensionTarget = PointRef | EdgeTarget;
export type DistanceMode = "direct" | "horizontal" | "vertical";
export type CenterlineRef = { axis: "horizontal" | "vertical" };
export type SymmetryAxis = CenterlineRef | CurveRef;
export type SketchTarget = DimensionTarget | CenterlineRef;
export type SketchVariable = { name: string; expression: string };
export type Relation = { id: string; name?: string; expression?: string } & (
  | { kind: "spaceX" | "spaceY"; a: PointRef; rest: PointRef[] }
  | {
      kind: "distance";
      a: PointRef;
      b: DimensionTarget;
      value: number;
      mode?: DistanceMode;
    }
  | { kind: "xPosition"; a: PointRef; value: number }
  | { kind: "yPosition"; a: PointRef; value: number }
  | { kind: "centerline"; a: PointRef; b: CenterlineRef }
  | { kind: "pointOnLine"; a: PointRef; b: CurveRef }
  | { kind: "pointOnCurve" | "midpoint"; a: PointRef; b: CurveRef }
  | { kind: "fix"; a: PointRef; position: Pt }
  | { kind: "fix"; a: { entity: string }; shape: Entity }
  | { kind: "equal" | "concentric"; a: CurveRef; b: CurveRef }
  | { kind: "gap"; a: CurveRef; b: CurveRef; value: number }
  | { kind: "circleGap"; a: CurveRef; b: EdgeTarget; side: number; value: number }
  | { kind: "collinear"; a: CurveRef; b: CurveRef }
  | {
      kind: "symmetric";
      a: PointRef | CurveRef;
      b: PointRef | CurveRef;
      axis: SymmetryAxis;
      reverse?: boolean;
    }
  | { kind: "radius" | "diameter" | "lineAngle"; a: CurveRef; value: number }
  | {
      kind: "angle";
      a: CurveRef;
      b: CurveRef;
      value: number;
      side: number;
      reverseA?: boolean;
      reverseB?: boolean;
    }
  | { kind: "horizontal" | "vertical" | "coincident"; a: PointRef; b: PointRef }
  | { kind: "parallel"; a: CurveRef; b: CurveRef }
  | { kind: "perpendicular"; a: CurveRef; b: EdgeTarget; endpoint?: 0 | 1 }
  | { kind: "tangent"; a: CurveRef; b: EdgeTarget; side: number }
);
export function relationRefs(r: Relation) {
  return [
    r.a,
    ...("rest" in r ? r.rest : []),
    ...("b" in r ? [r.b] : []),
    ...(r.kind === "symmetric" ? [r.axis] : []),
  ];
}
export type SketchGenerator = { id: string; sources: string[] } & (
  | { kind: "offset"; distance: string; guide: boolean }
  | {
      kind: "linear";
      count: string;
      spacing: string;
      angle: string;
      rows: string;
      rowSpacing: string;
    }
  | {
      kind: "circular";
      count: string;
      sweep: string;
      centerX: string;
      centerY: string;
      rotate: boolean;
    }
);
export type SketchImage = {
  // Keep the immutable image shared across revisions in IndexedDB.
  source: { name: string; dataUrl: string; aspect: number };
  // Fractions from the image's top left, independent of placement and scale.
  calibration?: [Pt, Pt];
  // The angle lock is relative to the source, before rotation and flips.
  calibrationAngle?: number;
  rotation?: number;
  flipX?: boolean;
  flipY?: boolean;
  opacity: number;
  width: number;
  x: number;
  y: number;
};
export type Sketch = {
  name?: string;
  suppressed?: boolean;
  id: string;
  kind: "sketch";
  face: FaceRef;
  entities: Entity[];
  outline: number[][];
  referenceImage?: SketchImage;
  boundary?: Boundary[];
  mirrorAxis?: CenterlineRef["axis"];
  relations?: Relation[];
  variables?: SketchVariable[];
  generators?: SketchGenerator[];
};
export function hasSketchProfile(s: Pick<Sketch, "entities" | "generators">) {
  return (
    s.entities.some(isProfile) ||
    !!s.generators?.some(
      (g) =>
        g.kind === "offset" &&
        !g.guide &&
        s.entities.some(
          (e) =>
            g.sources.includes(e.id) &&
            (e.kind !== "path" || e.segments.length > 1) &&
            !e.projection,
        ),
    )
  );
}
export type Operation = {
  name?: string;
  suppressed?: boolean;
  id: string;
  kind: "cut" | "extrude";
  sketch: string;
  depth: number;
};
export type Finish = {
  name?: string;
  suppressed?: boolean;
  id: string;
  kind: "fillet" | "chamfer";
  edge: EdgeRef;
  size: number;
};
export type PushPull = {
  kind: "push"; id: string; name?: string; suppressed?: boolean;
  face: FaceRef; distance: number; snap?: number; snapFaces?: boolean;
};
export type Pattern = {
  kind: "pattern"; id: string; name?: string; suppressed?: boolean;
  source: string; layout: "linear" | "circular" | "mirror";
  axis: 0 | 1 | 2; count: number; spacing: number; sweep: number; center: Vec;
};
export type Step = Sketch | Operation | Finish | PushPull | Pattern;
export type ModelVariable = SketchVariable & { target?: { id: string; label: string } };
export type Project = {
  mode: Mode;
  presets: Record<Mode, Params>;
  steps: Step[];
  moduleSteps?: Partial<Record<Mode, Step[]>>;
  parameters?: Partial<Record<Mode, ModelVariable[]>>;
};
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
  supports: Record<string,string>;
};
export type ModelMesh = ShapeMesh & {
  features?: FeatureGeometry;
  panes?: SurfaceMesh[];
  // Exact face picking uses the assembled solid even when the frame is rendered separately.
  frame?: SurfaceMesh;
  coloredParts?: (SurfaceMesh & { name: string; color: string })[];
  lines: number[];
  edgeGroups: { start: number; count: number; edgeId: number }[];
  faces: Record<number, FaceRef>;
  faceEdges?: Record<number, number[]>;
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
export const rad = (n: number) => (n * Math.PI) / 180;
export function segmentAt(start: Pt, s: Segment) {
  const a = rad(s.angle);
  if (s.kind === "line") {
    const direction =
      s.constraint === "horizontal"
        ? Math.cos(a) < 0
          ? Math.PI
          : 0
        : s.constraint === "vertical"
          ? Math.sin(a) < 0
            ? -Math.PI / 2
            : Math.PI / 2
          : a;
    const end: Pt = [
      start[0] + s.length * Math.cos(direction),
      start[1] + s.length * Math.sin(direction),
    ];
    return { end, mid: start };
  }
  const point = (fraction: number): Pt => [
    start[0] + s.radius * (Math.cos(a + rad(s.sweep) * fraction) - Math.cos(a)),
    start[1] + s.radius * (Math.sin(a + rad(s.sweep) * fraction) - Math.sin(a)),
  ];
  return { end: point(1), mid: point(0.5) };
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
