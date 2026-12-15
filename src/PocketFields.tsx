import { Field } from "./help/Field";
import { type PocketSettings } from "./model";
import { numberField } from "./numberField";

export function PocketFields({ value = {}, onChange, operation, depth, onDepth, maxDepth, locked }: {
  value?: PocketSettings;
  onChange: (pocket: PocketSettings, label: string) => void;
  operation: "cut" | "extrude";
  depth: number;
  onDepth: (depth: number) => void;
  maxDepth: number;
  locked?: boolean;
}) {
  const { floorAngle = 0, cutAngle = 90 } = value;
  const depthField = numberField(operation === "cut" ? "depth" : "extrude",
    "Depth (mm)", depth, onDepth, 0.05, maxDepth, locked);
  if (operation === "extrude") return depthField;

  const direction = (key: "floorDirection" | "cutDirection", label: string) =>
    numberField(key, label + " (°)", value[key] ?? 0,
      n => onChange({ ...value, [key]: n }, label + " · " + n + "°"), 0, 360);
  return (
    <div className="pocket-fields">
      {depthField}
      {numberField("floorAngle", "Floor angle (°)", floorAngle,
        n => onChange({ ...value, floorAngle: n }, "Floor angle · " + n + "°"), -89, 89)}
      {floorAngle !== 0 && direction("floorDirection", "Floor direction")}
      {numberField("cutAngle", "Cut angle (°)", cutAngle,
        n => onChange({ ...value, cutAngle: n }, "Cut angle · " + n + "°"), 1, 90)}
      {cutAngle !== 90 && <>
        {direction("cutDirection", "Cut direction")}
        <Field topic="clearAbove" label="Clear above floor" className="toggle-row">
          <input type="checkbox" checked={!!value.clearAbove}
            onChange={e => onChange({ ...value, clearAbove: e.target.checked },
              e.target.checked ? "Clear above floor" : "Keep overhang")} />
        </Field>
      </>}
    </div>
  );
}
