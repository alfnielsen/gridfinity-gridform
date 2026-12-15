import { angledPocket, type PocketSettings } from "./model";
import { numberField } from "./numberField";

export function PocketFields({ value = {}, onChange }: {
  value?: PocketSettings;
  onChange: (pocket: PocketSettings, label: string) => void;
}) {
  const { floorAngle = 0, cutAngle = 90 } = value;
  const direction = (key: "floorDirection" | "cutDirection", label: string) =>
    numberField(label + " (°)", value[key] ?? 0,
      n => onChange({ ...value, [key]: n }, label + " · " + n + "°"), 0, 360);
  return (
    <div className="pocket-fields">
      {numberField("Floor angle (°)", floorAngle,
        n => onChange({ ...value, floorAngle: n }, "Floor angle · " + n + "°"), -89, 89)}
      {floorAngle !== 0 && direction("floorDirection", "Floor direction")}
      {numberField("Cut angle (°)", cutAngle,
        n => onChange({ ...value, cutAngle: n }, "Cut angle · " + n + "°"), 1, 90)}
      {cutAngle !== 90 && <>
        {direction("cutDirection", "Cut direction")}
        <label className="toggle-row">
          Clear above floor
          <input type="checkbox" checked={!!value.clearAbove}
            onChange={e => onChange({ ...value, clearAbove: e.target.checked },
              e.target.checked ? "Clear above floor" : "Keep overhang")} />
          <i />
        </label>
      </>}
      <p className="field-note">
        {angledPocket(value)
          ? "Depth is measured straight in at the floor center. Directions follow sketch axes (0° = +X, 90° = +Y)."
          : "A 0° floor is flat. A 90° cut goes straight in."}
        {cutAngle !== 90 && " Clear above floor opens the bottom straight to the surface."}
      </p>
    </div>
  );
}
