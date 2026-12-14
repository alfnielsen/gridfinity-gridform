import type { Entity, Relation } from "./model";

type CurvePointTool = "pointOnArc" | "pointOnCircle" | "pointOnEllipse";
type ConstraintKind =
  | Exclude<Relation["kind"], "pointOnCurve">
  | CurvePointTool;
export type RelationTool = Exclude<ConstraintKind, "spaceX" | "spaceY">;
export function isCurvePointTool(tool: string | null): tool is CurvePointTool {
  return (
    tool === "pointOnArc" ||
    tool === "pointOnCircle" ||
    tool === "pointOnEllipse"
  );
}

// The three tools share the same saved relation and solver equation.
export function constraintKind(
  r: Relation,
  entities: Entity[],
): ConstraintKind {
  if (r.kind !== "pointOnCurve") return r.kind;
  const target = entities.find((e) => e.id === r.b.entity);
  if (target?.kind === "circle") return "pointOnCircle";
  if (target?.kind === "ellipse") return "pointOnEllipse";
  return "pointOnArc";
}

export const relationNames: Record<ConstraintKind, string> = {
  spaceX: "Equal X spacing",
  spaceY: "Equal Y spacing",
  distance: "Distance",
  xPosition: "X position",
  yPosition: "Y position",
  gap: "Parallel gap",
  circleGap: "Circle / arc gap",
  fix: "Fix / Unfix",
  pointOnArc: "Point on arc",
  pointOnCircle: "Point on circle",
  pointOnEllipse: "Point on ellipse",
  midpoint: "Midpoint",
  equal: "Equal",
  collinear: "Collinear",
  concentric: "Concentric",
  symmetric: "Symmetric",
  radius: "Radius",
  diameter: "Diameter",
  lineAngle: "Line angle",
  angle: "Angle between lines",
  centerline: "Point on centerline",
  pointOnLine: "Point on line",
  horizontal: "Horizontal",
  vertical: "Vertical",
  parallel: "Parallel",
  perpendicular: "Perpendicular",
  coincident: "Coincident",
  tangent: "Tangent",
};
// The palette and on-canvas markers use the same 16-unit symbols.
export const constraintPaths: Record<
  ConstraintKind | "unfix" | "smart" | "fully",
  string
> = {
  smart: "M1 11L11 1L15 5L5 15Z M4 8L6 10 M6.5 5.5L8 7 M9 3L11 5",
  fully: "M6 2H2V6 M10 2H14V6 M14 10V14H10 M6 14H2V10 M4.5 8L7 10.5L11.5 5.5",
  unfix: "M2 7H12V14H2Z M5 7V5a3 3 0 0 1 6 0 M7 10v1",
  distance: "M1.5 3V13 M14.5 3V13 M2 8H14 M5 5L2 8L5 11 M11 5L14 8L11 11",
  xPosition: "M2 2V14 M2 11H14 M11 8L14 11L11 14 M6 2L10 6 M10 2L6 6",
  yPosition: "M2 14H14 M5 14V2 M2 5L5 2L8 5 M10 5L12 8L14 5 M12 8V11",
  gap: "M1 2H15 M1 14H15 M8 2V14 M5 5L8 2L11 5 M5 11L8 14L11 11",
  circleGap:
    "M1 1V15 M9 8a3 3 0 1 1 6 0a3 3 0 1 1-6 0 M1 8H9 M3 6L1 8L3 10 M7 6L9 8L7 10",
  radius: "M2 14V13A11 11 0 0 1 13 2H14 M3 13L12 4 M8 4H12V8 M2 12V14H4",
  diameter: "M13.5 8a5.5 5.5 0 1 1-11 0a5.5 5.5 0 1 1 11 0 M1 15L15 1",
  lineAngle: "M2 13H15 M2 13L11 2 M9 13A7 7 0 0 0 6.4 7.6",
  angle: "M13 1L2 8L13 15 M9 4A8 8 0 0 1 9 12",
  spaceX: "M2 3V13 M8 3V13 M14 3V13 M2 8H14",
  spaceY: "M3 2H13 M3 8H13 M3 14H13 M8 2V14",
  fix: "M3 7H13V14H3Z M5 7V5a3 3 0 0 1 6 0V7 M8 10v1",
  equal: "M2 5H14 M2 11H14",
  horizontal: "M2 8H14 M2 6v4 M14 6v4",
  vertical: "M8 2V14 M6 2h4 M6 14h4",
  parallel: "M2 14L7 2 M9 14L14 2",
  perpendicular: "M2 13H14 M8 13V2",
  collinear: "M2 14L6 10 M10 6L14 2 M8 8h.1",
  coincident: "M2 2L6 6 M10 10L14 14 M8 5a3 3 0 1 1 0 6a3 3 0 1 1 0-6",
  concentric:
    "M8 2a6 6 0 1 1 0 12a6 6 0 1 1 0-12 M8 5.5a2.5 2.5 0 1 1 0 5a2.5 2.5 0 1 1 0-5",
  tangent: "M1 13H15 M8 3a5 5 0 1 1 0 10a5 5 0 1 1 0-10",
  midpoint: "M1 12H15 M3 12L8 4L13 12",
  symmetric: "M8 1V15 M5 4L1 8L5 12Z M11 4L15 8L11 12Z",
  centerline:
    "M8 1V4 M8 12V15 M1 8H4 M12 8H15 M8 5a3 3 0 1 1 0 6a3 3 0 1 1 0-6",
  pointOnLine: "M1 8H5 M11 8H15 M8 5a3 3 0 1 1 0 6a3 3 0 1 1 0-6",
  pointOnCircle:
    "M10 2.4a6 6 0 1 0 3.6 3.6 M14.5 3.5a2 2 0 1 1-4 0a2 2 0 1 1 4 0",
  pointOnEllipse: "M5.5 5a6.5 4 0 1 0 5 0 M10 4.5a2 2 0 1 1-4 0a2 2 0 1 1 4 0",
  pointOnArc: "M1 13Q1 7 5 6 M11 6Q15 7 15 13 M8 3a3 3 0 1 1 0 6a3 3 0 1 1 0-6",
};

export function ConstraintIcon({
  kind,
  size = 18,
}: {
  kind: keyof typeof constraintPaths;
  size?: number;
}) {
  return (
    <svg
      className="constraint-icon"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={constraintPaths[kind]} />
    </svg>
  );
}
