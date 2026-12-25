/** One editable Gridform model, encoded as UTF-8 JSON. */
export interface GridformModelFile {
  format: "gridform-model";
  version: 1;
  /** Non-empty display name, independent of the filename and local storage ID. */
  name: string;
  /** Free-form, searchable labels. Older v1 files may omit them. */
  tags?: string[];
  /** ISO 8601 creation time with time zone. Older v1 files may omit it. */
  timestamp?: string;
  /** The current committed revision. Local history, view state and preview meshes are excluded. */
  project: GridformProject;
}

export interface GridformProject extends GridformBody {
  /** The root body stays at the original v1 location. Each additional body has its own timeline. */
  parts?: ModelPart[];
  partNotes?: string;
}

export interface ModelPart {
  id: string;
  name: string;
  body: GridformBody;
}

/** Repeated through holes, centered in X, with a Y offset from the stock center. */
export type OpeningPattern = {
  columns: number; rows: number; pitch: number; rowPitch: number; y: number;
  width: number; depth: number; radius: number;
};

/** File coordinates in mm. Scale and rotate XYZ about the origin, then translate. */
export type ImportedStock = {
  kind: "imported";
  format: "step" | "stl" | "3mf";
  /** OpenCascade BRep for STEP, or base64 indexed triangle data for meshes. */
  source: { geometryData: string };
  position: Vec;
  rotation: Vec;
  scale: number;
  color?: string;
};

/** Independent stock in millimeters, before any face or sketch operations. */
export type PartStock =
  | ImportedStock
  | { kind: "plate" | "tray"; width: number; depth: number; height: number; radius: number;
      wall?: number; openings: OpeningPattern[] }
  | { kind: "cup"; diameter: number; height: number; wall: number }
  | { kind: "collar"; diameter: number; height: number; bore: number }
  | { kind: "axle"; diameter: number; length: number; flat: number }
  | { kind: "carousel"; diameter: number; height: number; wall: number; bore: number;
      hub: number; hubHeight: number; shelf: number };

export interface GridformBody {
  /** Replaces the grid base with a free-standing solid. Uses the grid operation timeline. */
  stock?: PartStock;
  /** The preset selected on open. */
  mode: Mode;
  /** All three presets, including gridFeatures and boxFeatures in timeline order. */
  presets: Record<Mode, Params>;
  /** Cut-out sketches and solid operations in timeline order. */
  steps: Step[];
  /** Base grid and Box operations. Cut-out uses steps above. */
  moduleSteps?: Partial<Record<Mode, Step[]>>;
  /** Named expressions and optional feature dimension bindings, keyed by preset. */
  parameters?: Partial<Record<Mode, ModelVariable[]>>;
}

export type Vec = [number, number, number];
export type Pt = [number, number];
export type Mode = "grid" | "box" | "custom";
export type Side = "left" | "right" | "front" | "back";

/** Box walls, lettering, partitions and the bottom recess. */
export type WallFeature =
  | {
      kind: "open";
      /** Radius on the exposed upper corners of the neighboring walls. Omit for square ends. */
      cornerRadius?: number;
    }
  | {
      kind: "cutout";
      /** Overall opening at the rim, including the two upper arcs. */
      width: number;
      /** From the usable center, positive to the right when facing this wall. */
      offset?: number;
      /** Measured down from the rim. Omit both vertical settings for full depth. */
      depth?: number;
      /** Sill height above the inside floor, or the shoulder on a flush insert. */
      bottomOffset?: number;
      /** Degrees from vertical on each side. Omit for straight sides. */
      angle?: number;
      topRadius: number;
      bottomRadius: number;
    }
  | {
      kind: "pattern";
      pattern: "hexagon" | "diamond";
      finish: "engraved" | "through";
      size?: "small" | "medium" | "large";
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
export type LabelFont = "Barlow" | "Barlow Bold" | "IBM Plex Mono" | "IBM Plex Mono Bold";
export type TextAlignment = "left" | "center" | "right";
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
export type RemovableLabel = {
  text: string;
  /** Opening width along the rail in mm. Omit to share the remaining space. */
  slotWidth?: number;
};
export type Partition = {
  enabled: boolean;
  direction: "front-back" | "left-right";
  position: number;
  heightMode?: "full" | "custom" | "tab";
  height?: number;
};
export type BottomRecess = {
  enabled: boolean;
  width: number;
  length: number;
  depth?: number;
  /** Transparent ceiling overlap per side in mm. Omit to follow wall thickness. */
  ceilingOverlap?: number;
  crossSupport?: boolean;
  support?: "none" | "cross" | "vertical" | "horizontal";
  matchSides?: boolean;
  matchScoop?: boolean;
  widthFrom?: "front" | "back" | "manual";
  lengthFrom?: "left" | "right" | "manual";
  material: "box" | "transparent" | "color";
  color: string;
};

/** Preset dimensions use 42 mm cells and 7 mm height units. */
export type Params = {
  baseName?: string;
  boxFeatures?: BoxFeature[];
  gridFeatures?: GridFeature[];
  cols: number;
  rows: number;
  units: number;
  wallThickness?: number;
  offsets: Record<Side, number>;
  fill: "solid" | "edge";
  linkedOffsets?: boolean;
  magnets: boolean;
  /** Pockets per foot, from 1 to 9. Defaults to four corners. */
  magnetCount?: number;
  /** Center spacing across the outer rows and columns, in mm. Defaults to 26. */
  magnetPitch?: number;
  magnetDiameter?: number;
  magnetDepth?: number;
  screws: boolean;
  /** Screw holes per foot, from 1 to 9. Defaults to four corners. */
  screwCount?: number;
  screwDiameter?: number;
  /** Measured from the underside, including any magnet pocket at the same center. */
  screwDepth?: number;
  screwPitch?: number;
  label: boolean;
  labelStyle?: "fixed" | "removable" | "clip";
  labelHooks?: "left" | "right" | "both";
  labelSupport?: "none" | "center" | "full";
  /** The first insert uses lettering.text. All inserts share its typography. */
  labelSlotWidth?: number;
  additionalLabels?: RemovableLabel[];
  /** Removable face angle above horizontal in degrees. Defaults to 45. */
  labelAngle?: number;
  /** Height along the removable face in mm. Defaults to 8. */
  labelHeight?: number;
  /** Clearance per side of the removable label tongue, in mm. */
  labelClearance?: number;
  hideLabelInsert?: boolean;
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

/** Ordered preset features, including alternate and suppressed configurations. */
export type BoxKind =
  | Side | "edge" | "walls" | "label" | "partition" | "recess"
  | "magnets" | "screws" | "scoop";
export type BoxFeature = {
  kind: BoxKind;
  id?: string;
  name?: string;
  // Each divider owns its position, direction, height and enabled state.
  partition?: Partition;
  // Suppression puts the original settings aside so both kernels continue
  // to consume the same ordinary preset values.
  saved?: Partial<Omit<Params, "boxFeatures" | "gridFeatures">>;
};

type Placement = {
  placement: "all" | "corners" | "custom";
  // Custom selections persist when a row or column is temporarily removed.
  cells?: Pt[];
};
export type Hardware = Placement &
  (
    | {
        kind: "magnets";
        /** Two pockets use "diagonal" (matching the box) or "opposite". */
        pattern: "one" | "diagonal" | "opposite" | "three" | "four" | "five" | "six" | "seven" | "eight" | "nine";
        pitch: number;
        diameter: number;
        depth: number;
      }
    | {
        kind: "mounts";
        /** Omitted in older files. Tabs open the cell and carry four holes. */
        layout?: "single" | "tabs";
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

type Floor = {
  kind: "floor";
  thickness: number;
  includeOffsets: boolean;
  chamfer: number;
  color?: string;
  // Zero-based column and row from the front left. Hidden cells survive a resize.
  openCells?: [number, number][];
};
export type Wall = {
  kind: "wall";
  /** Taper all four walls flush with the grid underside. */
  stackable?: boolean;
  cornerLayerHolder?: boolean;
  /** Omitted on older walls, which have a tapered stacking socket. */
  holderFit?: "stackable" | "flat" | "wall";
  /** Height above the outer wall, including the stacking lip. */
  holderHeight?: number;
  /** Distance along each wall from its inner corner, linked or per side. */
  holderReach?: number | Record<Side, number>;
  sides: Side[];
  height: number;
  thickness: number;
  radius: number;
};
export type Handle = {
  kind: "handle";
  style: "grip" | "tee" | "cutout" | "ring" | "disc" | "vee" | "hooks" | "pull";
  side: Side;
  width: number;
  height: number;
  offset: number;
  radius: number;
  thickness?: number;
  matchWallThickness?: boolean;
  baseThickness?: number;
  stemWidth?: number;
  barRadius?: number;
  fillet?: number;
  diameter?: number;
  vWidth?: number;
  vHeight?: number;
  hookWidth?: number;
  hookHeight?: number;
  curlRadius?: number;
  arcAngle?: number;
  bendRadius?: number;
  bendAngle?: number;
  curveOut?: boolean;
  curveAngle?: number;
  topTab?: boolean;
  tabLength?: number;
  tabThickness?: number;
  matchHandleThickness?: boolean;
};
export type GridFeature = {
  name?: string;
  id: string;
  suppressed?: boolean;
} & (
  | ({ kind: "offset" } & Pick<Params, "offsets" | "fill" | "linkedOffsets">)
  | { kind: "minimal-filament"; thickness?: number }
  | Floor
  | {
      kind: "stackable-bottom";
      style: "full-edges" | "corners-only" | "box-fitting";
      sectionLength?: number;
    }
  | Wall
  | Handle
  | Hardware
);

/** Sketch geometry and constraints. Coordinates and lengths are in millimeters. */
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
  | {
      kind: "path";
      segments: Segment[];
      /** A single editable edge. Ordinary paths retain their implicit closing line. */
      standalone?: boolean;
    }
);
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

/** Angles in degrees. Directions run from sketch +X towards +Y. */
export type PocketSettings = {
  /** From the sketch plane, 90 for a perpendicular cut. */
  cutAngle?: number;
  cutDirection?: number;
  /** Positive slopes descend in floorDirection about the displaced profile center. */
  floorAngle?: number;
  floorDirection?: number;
  clearAbove?: boolean;
};

/** Solid operations refer to earlier steps by ID. */
export type Operation = {
  name?: string;
  suppressed?: boolean;
  id: string;
  kind: "cut" | "extrude";
  sketch: string;
  depth: number;
  pocket?: PocketSettings;
};
export type Finish = {
  name?: string;
  suppressed?: boolean;
  id: string;
  kind: "fillet" | "chamfer";
  edge: EdgeRef;
  additionalEdges?: EdgeRef[];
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
