import {
  ConstraintIcon,
  relationNames,
  type RelationTool,
} from "./ConstraintIcon";
import { groupLabels, type GroupAction } from "./sketchActions";

const geometry = [
  "horizontal",
  "vertical",
  "parallel",
  "perpendicular",
  "collinear",
  "symmetric",
  "coincident",
  "concentric",
  "equal",
  "tangent",
  "midpoint",
  "centerline",
  "pointOnLine",
  "pointOnArc",
  "pointOnCircle",
  "pointOnEllipse",
  "fix",
] as const;
const dimensions = [
  "smart",
  "distance",
  "gap",
  "circleGap",
  "xPosition",
  "yPosition",
  "radius",
  "diameter",
  "lineAngle",
  "angle",
] as const;

type PickTool = RelationTool | "smart";
type Props = {
  active: PickTool | null;
  hints: Record<PickTool, string>;
  choose: (kind: PickTool | "select") => void;
  canComplete: boolean;
  complete: () => void;
  selectionSize: number;
  actions: GroupAction[];
  constrain: (kind: GroupAction) => void;
  clear: () => void;
};

export function ConstraintPanel({
  active,
  hints,
  choose,
  canComplete,
  complete,
  selectionSize,
  actions,
  constrain,
  clear,
}: Props) {
  function toolButton(kind: PickTool) {
    const label =
      kind === "smart"
        ? "Smart dimension"
        : kind === "distance"
          ? "Point distance"
          : relationNames[kind];
    return (
      <button
        key={kind}
        aria-pressed={active === kind}
        title={label + " · " + hints[kind]}
        onClick={() => choose(active === kind ? "select" : kind)}
      >
        <ConstraintIcon kind={kind} />
        <span>{label}</span>
      </button>
    );
  }
  const fully = (
    <button
      className="complete-sketch"
      disabled={!canComplete}
      title="Add editable dimensions to all remaining free geometry"
      onClick={complete}
    >
      <ConstraintIcon kind="fully" />
      <span>Fully constrain</span>
    </button>
  );
  return (
    <aside aria-label="Add constraints" className="constraint-panel">
      {selectionSize > 1 ? (
        <div className="selection-constraints" key="group">
          <h3>Constrain selection</h3>
          <p>{selectionSize} vectors selected</p>
          <div className="constraint-buttons">
            {actions.map((kind) => (
              <button key={kind} onClick={() => constrain(kind)}>
                <ConstraintIcon kind={kind} />
                <span>{groupLabels[kind]}</span>
              </button>
            ))}
          </div>
          {!actions.length && (
            <p>No compatible constraints for these vectors.</p>
          )}
          <button className="clear-group" onClick={clear}>
            Clear selection
          </button>
        </div>
      ) : (
        <>
          <h3>Constraints</h3>
          <div
            className="constraint-buttons"
            role="group"
            aria-label="Geometric constraints"
          >
            {geometry.map(toolButton)}
            {fully}
          </div>
          <h3>Dimensions</h3>
          <div
            className="constraint-buttons dimension-buttons"
            role="group"
            aria-label="Driving dimensions"
          >
            {dimensions.map(toolButton)}
          </div>
        </>
      )}
    </aside>
  );
}
