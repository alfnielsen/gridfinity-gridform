import { Field, Help } from "./help/Field";
import { Check, Plus } from "lucide-react";
import { holePitchRange, round, type Params, type Pt } from "./model";
import { numberField } from "./numberField";
import { HolePatternPicker } from "./FeatureControls";
import {
  activeFloor,
  changeMountLayout,
  cornerTabs,
  hardwareCells,
  hardwareLayout,
  openHardwareCells,
  requiredThickness,
  screwSizes,
  seatDepth,
  type HardwareFeature,
} from "./gridHardware";

export function CellPicker({
  p,
  label,
  marked,
  openCells = [],
  inverse = false,
  onChange,
}: {
  p: Params;
  label: string;
  marked: Pt[];
  openCells?: Pt[];
  inverse?: boolean;
  onChange: (next: Pt[]) => void;
}) {
  return (
    <div
      className="floor-cells"
      role="group"
      aria-label={label + " placement"}
      style={{
        gridTemplateColumns: "repeat(" + p.cols + ", minmax(24px, 36px))",
      }}
    >
      {Array.from({ length: p.rows * p.cols }, (_, i) => {
        const x = i % p.cols,
          y = p.rows - 1 - Math.floor(i / p.cols);
        const index = marked.findIndex(([col, row]) => col === x && row === y);
        const checked = inverse ? index < 0 : index >= 0;
        const name = label + " at column " + (x + 1) + ", row " + (y + 1);
        const open = openCells.some(([col, row]) => col === x && row === y);
        return (
          <button
            key={x + "," + y}
            title={open ? "Open socket" : name}
            aria-label={name}
            aria-pressed={checked}
            disabled={open}
            onClick={() =>
              onChange(
                index < 0
                  ? [...marked, [x, y]]
                  : marked.filter((_, j) => j !== index),
              )
            }
          >
            {checked ? <Check size={14} /> : <Plus size={13} />}
          </button>
        );
      })}
    </div>
  );
}

export function GridHardwareFields({
  params: p,
  feature: f,
  edit,
  fitFloor,
}: {
  params: Params;
  feature: HardwareFeature;
  edit: (next: HardwareFeature) => void;
  fitFloor: (min: number) => void;
}) {
  const floor = activeFloor(p);
  const plan = hardwareLayout(p).find((item) => item.feature.id === f.id);
  const required = requiredThickness(f);
  const tabs = f.kind === "mounts" && f.layout === "tabs";
  const size =
    f.kind === "mounts" &&
    Object.entries(screwSizes).find(
      ([, s]) =>
        s.diameter === f.diameter && s.head === f.head && s.depth === f.depth,
    )?.[0];
  return (
    <>
      {f.kind === "magnets" && (
        <>
          <HolePatternPicker topic="magnetPattern" pattern={f.pattern} total={plan?.points.length}
            onChange={(pattern) => edit({ ...f, pattern })} />
          {(f.pattern === "diagonal" || f.pattern === "opposite") && (
            <Field topic="magnetPattern" label="Diagonal">
              <select value={f.pattern}
                onChange={(e) => edit({ ...f, pattern: e.target.value as typeof f.pattern })}>
                <option value="diagonal">↗ Box / Cut-out</option>
                <option value="opposite">↘ Opposite</option>
              </select>
            </Field>
          )}
          {numberField(
            "magnetDiameter",
            "Diameter (mm)",
            f.diameter,
            (n) => edit({ ...f, diameter: round(n) }),
            1,
            15,
          )}
          {numberField(
            "magnetDepth",
            "Pocket depth (mm)",
            f.depth,
            (n) => edit({ ...f, depth: round(n) }),
            0.2,
            12,
          )}
          {f.pattern !== "one" && numberField(
            "pitch",
            "Center pitch (mm)",
            f.pitch,
            (n) => edit({ ...f, pitch: round(n) }),
            ...holePitchRange,
          )}
          <p className="field-note">
            {f.pattern === "one" ? "One pocket at the center of each selected cell."
              : f.pattern === "opposite" ? "Choose ↗ to match the Box and Cut-out diagonal."
              : "Use the same pitch as the box feet. The default is 26 mm."}
          </p>
        </>
      )}
      {f.kind === "mounts" && (
        <>
          <h4>Hole layout <Help topic="holeLayout" /></h4>
          <div className="segmented" role="group" aria-label="Hole layout">
            <button
              aria-pressed={!tabs}
              className={!tabs ? "selected" : ""}
              onClick={() => tabs && edit(changeMountLayout(f, "single"))}
            >
              Single hole
            </button>
            <button
              aria-pressed={tabs}
              className={tabs ? "selected" : ""}
              onClick={() => !tabs && edit(changeMountLayout(f, "tabs"))}
            >
              Corner tabs
            </button>
          </div>
          {tabs && (
            <p className="field-note">
              Opens each selected cell and leaves four rounded tabs on a{" "}
              {round(2 * cornerTabs(f).offset)} mm pitch.
            </p>
          )}
          <h4>Screw presets <Help topic="presets" /></h4>
          <div className="segmented" role="group" aria-label="Screw presets">
            {Object.entries(screwSizes).map(([name, s]) => (
              <button
                key={name}
                aria-pressed={size === name}
                className={size === name ? "selected" : ""}
                onClick={() => edit({ ...f, ...s })}
              >
                {name}
              </button>
            ))}
          </div>
          {numberField(
            "hole",
            "Hole diameter (mm)",
            f.diameter,
            (n) =>
              edit({
                ...f,
                diameter: round(n),
                head: Math.max(f.head, round(n + 0.5)),
              }),
            1,
            14,
          )}
          <Field topic="seat" label="Head seat">
            <select
              value={f.seat}
              onChange={(e) =>
                edit({ ...f, seat: e.target.value as typeof f.seat })
              }
            >
              <option value="plain">Through</option>
              <option value="countersink">Countersink</option>
              <option value="counterbore">Counterbore</option>
            </select>
          </Field>
          {f.seat !== "plain" &&
            numberField(
              "head",
              "Head diameter (mm)",
              f.head,
              (n) => edit({ ...f, head: round(n) }),
              f.diameter + 0.5,
              24,
            )}
          {f.seat === "counterbore" &&
            numberField(
              "seatDepth",
              "Seat depth (mm)",
              f.depth,
              (n) => edit({ ...f, depth: round(n) }),
              0.2,
              12,
            )}
          {f.seat === "countersink" && (
            <p className="field-note">
              90° countersink · {round(seatDepth(f))} mm deep
            </p>
          )}
        </>
      )}
      {f.kind === "feet" && (
        <>
          <h4>Foot style <Help topic="footStyle" /></h4>
          <div className="segmented" role="group" aria-label="Foot style">
            {(["recess", "printed"] as const).map((style) => (
              <button
                key={style}
                className={style === f.style ? "selected" : ""}
                aria-pressed={style === f.style}
                onClick={() => edit({ ...f, style })}
              >
                {style === "recess" ? "Pad recess" : "Printed feet"}
              </button>
            ))}
          </div>
          {numberField(
            "pad",
            "Pad diameter (mm)",
            f.diameter,
            (n) => edit({ ...f, diameter: round(n) }),
            2,
            30,
          )}
          {f.style === "printed"
            ? numberField(
                "footHeight",
                "Foot height (mm)",
                f.height,
                (n) => edit({ ...f, height: round(n) }),
                0.4,
                15,
              )
            : numberField(
                "padDepth",
                "Recess depth (mm)",
                f.depth,
                (n) => edit({ ...f, depth: round(n) }),
                0.2,
                12,
              )}
          {f.placement === "corners" &&
            numberField(
              "inset",
              "Edge inset (mm)",
              f.inset,
              (n) => edit({ ...f, inset: round(n) }),
              4,
              20,
            )}
          <p className="field-note">
            Choose Bottom in the camera menu to view the feet.
            {f.style === "printed"
              ? " Assign the feet material in your 3MF slicer."
              : ""}
          </p>
        </>
      )}
      {((f.kind === "mounts" && !tabs) ||
        (f.kind === "feet" && f.placement !== "corners")) && (
        <>
          {numberField(
            "offsetX",
            "X offset (mm)",
            f.x ?? 0,
            (n) => edit({ ...f, x: round(n) }),
            -17,
            17,
          )}
          {numberField(
            "offsetY",
            "Y offset (mm)",
            f.y ?? 0,
            (n) => edit({ ...f, y: round(n) }),
            -17,
            17,
          )}
        </>
      )}
      <Field topic="placement" label="Placement">
        <select
          value={f.placement}
          onChange={(e) => {
            const placement = e.target.value as typeof f.placement;
            edit({
              ...f,
              placement,
              cells:
                placement === "custom" && !f.cells
                  ? hardwareCells(p, f.placement)
                  : f.cells,
            });
          }}
        >
          <option value="all">Every cell</option>
          <option value="corners">
            {f.kind === "feet" ? "Four corners" : "Corner cells"}
          </option>
          <option value="custom">Pick cells</option>
        </select>
      </Field>
      {f.placement === "custom" && (
        <div className="floor-coverage">
          <CellPicker
            p={p}
            label="Hardware"
            marked={f.cells ?? []}
            openCells={openHardwareCells(p, f)}
            onChange={(cells) => edit({ ...f, cells })}
          />
          <div className="section-title">
            Front
            <button onClick={() => edit({ ...f, cells: [] })}>
              Clear cells
            </button>
          </div>
        </div>
      )}
      {!f.suppressed && (
        <>
          {(!floor || floor.thickness < required) && (
            <button
              className="grid-add grid-fit"
              onClick={() => fitFloor(required)}
            >
              {floor
                ? "Increase floor to " + required + " mm"
                : "Add supporting floor"}
            </button>
          )}
          <p
            role="status"
            className={
              "field-note" +
              (plan?.error || !plan?.points.length ? " grid-warning" : "")
            }
          >
            {plan?.error ??
              (!floor
                ? "Paused until a floor is enabled."
                : !plan?.points.length
                  ? "No covered cells selected."
                  : plan.points.length +
                    (plan.points.length === 1
                      ? " location · "
                      : " locations · ") +
                    floor.thickness +
                    " mm floor")}
            {!!plan?.skipped &&
              " Skipped " +
                plan.skipped +
                (plan.skipped === 1 ? " open cell." : " open cells.")}
          </p>
        </>
      )}
    </>
  );
}
