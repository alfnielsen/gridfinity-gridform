import {
  Magnet,
  CircleDot,
  Footprints,
  Frame,
  Link2,
  Link2Off,
  Square,
  EyeOff,
  Fence,
  Layers3,
  RectangleHorizontal,
} from "lucide-react";
import { round, type Params, type Side } from "./model";
import { SideFields } from "./SideFields";
import { FeatureChoice, FeaturePanel } from "./FeatureControls";
import { numberField } from "./numberField";
import {
  addGridFeature,
  withSupportFloor,
  gridCorner,
  gridFeatureNames,
  gridFeatureList,
  gridSides,
  handleFit,
  newGridFeature,
  sameSlot,
  setGridFeature,
  type GridFeature,
  type GridKind,
} from "./gridFeatures";

import { CellPicker, GridHardwareFields } from "./GridHardwareFields";
import {
  activeFloor,
  hardwareDefaults,
  hardwareLayout,
  isHardware,
  requiredThickness,
} from "./gridHardware";

function libraryCaption(params: Params, kind: GridKind) {
  if (
    kind === "offset" ||
    kind === "floor" ||
    kind === "wall" ||
    kind === "handle"
  )
    return library[kind].caption;
  const thickness = activeFloor(params)?.thickness;
  const min = requiredThickness(hardwareDefaults[kind]);
  return !thickness
    ? "Includes a 3.2 mm floor"
    : thickness < min
      ? "Increases floor to " + min + " mm"
      : library[kind].caption;
}

const library = {
  offset: { icon: Frame, caption: "Extend the grid to fit your drawer" },
  floor: { icon: Layers3, caption: "Close the underside of the sockets" },
  wall: { icon: Fence, caption: "Raise a rim on selected sides" },
  handle: {
    icon: RectangleHorizontal,
    caption: "Add a raised grip or a finger opening",
  },
  magnets: { icon: Magnet, caption: "Seat magnets below the bins" },
  mounts: { icon: CircleDot, caption: "Through holes or recessed heads" },
  feet: { icon: Footprints, caption: "Recesses or printed pads" },
};
const title = (s: string) => s[0].toUpperCase() + s.slice(1);
function detail(p: Params, f: GridFeature) {
  if (f.suppressed) return "Suppressed";
  if (f.kind === "offset")
    return f.fill === "solid" ? "Solid fill" : "Edge only";
  if (isHardware(f)) {
    if (!activeFloor(p)) return "Needs floor";
    const plan = hardwareLayout(p).find((item) => item.feature.id === f.id);
    if (plan?.error) return "Check dimensions";
    if (!plan?.points.length) return "No covered cells";
    return plan.points.length + " × Ø" + f.diameter + " mm";
  }
  if (f.kind === "floor") return f.thickness + " mm thick";
  if (f.kind === "wall")
    return (
      f.height +
      " mm · " +
      (f.sides.length === 4
        ? "All sides"
        : f.sides.length === 1
          ? title(f.sides[0])
          : f.sides.length + " sides")
    );
  return (
    title(f.side) +
    " · " +
    (handleFit(p, f).issue
      ? "Needs wall"
      : f.style === "grip"
        ? "Raised grip"
        : "Opening")
  );
}

type Props = {
  params: Params;
  active: string;
  select: (id: string) => void;
  change: (features: GridFeature[], label: string) => void;
  manage: (action: "toggle" | "delete" | "duplicate") => void;
};

export function gridTimelineItems(params: Params) {
  return gridFeatureList(params).map((f) => ({
    id: f.id,
    title: f.name || gridFeatureNames[f.kind],
    suppressed: f.suppressed,
    detail: detail(params, f),
    icon: f.suppressed ? EyeOff : library[f.kind].icon,
  }));
}

function Fields({
  params,
  feature: f,
  edit,
  fitFloor,
}: {
  params: Params;
  feature: GridFeature;
  edit: (next: GridFeature, label?: string) => void;
  fitFloor: (min: number) => void;
}) {
  if (f.kind === "offset") {
    const p = f;
    const linked = !!p.linkedOffsets;
    const update = (
      delta: Partial<Pick<Params, "offsets" | "linkedOffsets" | "fill">>,
      label: string,
    ) => edit({ ...p, ...delta }, label);
    return (
      <>
        <div className="section-title">
          <h3>Side offsets</h3>
          <button
            className={"link-btn " + (linked ? "on" : "")}
            aria-pressed={linked}
            onClick={() => {
              update(
                {
                  linkedOffsets: !linked,
                  ...(!linked
                    ? {
                        offsets: {
                          left: p.offsets.left,
                          right: p.offsets.left,
                          front: p.offsets.left,
                          back: p.offsets.left,
                        },
                      }
                    : {}),
                },
                linked ? "Unlink offsets" : "Link offsets",
              );
            }}
            title={linked ? "Unlink offsets" : "Link all offsets"}
          >
            {linked ? <Link2 size={13} /> : <Link2Off size={13} />}{" "}
            {linked ? "Linked" : "Unlinked"}
          </button>
        </div>
        <p className="field-note">
          Extend each side of the grid to fit your drawer.
        </p>
        <SideFields
          label="offset"
          values={p.offsets}
          onChange={(side, value) => {
            const name = linked
              ? "Linked offsets"
              : side[0].toUpperCase() + side.slice(1) + " offset";
            update(
              {
                offsets: linked
                  ? { left: value, right: value, front: value, back: value }
                  : { ...p.offsets, [side]: value },
              },
              `${name} · ${value} mm`,
            );
          }}
        />
        <h4>Offset fill</h4>
        <div className="segmented">
          {(["solid", "edge"] as const).map((f) => (
            <button
              key={f}
              aria-pressed={p.fill === f}
              className={p.fill === f ? "selected" : ""}
              onClick={() => update({ fill: f }, "Offset fill · " + f)}
            >
              {f === "solid" ? (
                <Square size={14} fill="currentColor" />
              ) : (
                <Frame size={15} />
              )}{" "}
              {f === "solid" ? "Solid" : "Edge only"}
            </button>
          ))}
        </div>
      </>
    );
  }
  if (isHardware(f))
    return (
      <GridHardwareFields
        params={params}
        feature={f}
        edit={edit}
        fitFloor={fitFloor}
      />
    );
  if (f.kind === "floor")
    return (
      <>
        {numberField(
          "Thickness (mm)",
          f.thickness,
          (n) =>
            edit({
              ...f,
              thickness: round(n),
              chamfer: Math.min(f.chamfer, round(n - 0.1)),
            }),
          0.4,
          20,
        )}
        {numberField(
          "Chamfer (mm)",
          f.chamfer,
          (n) => edit({ ...f, chamfer: round(n) }),
          0,
          Math.min(f.thickness - 0.1, 2.4),
        )}
        <label className="grid-check">
          <input
            type="checkbox"
            checked={f.includeOffsets}
            onChange={(e) => edit({ ...f, includeOffsets: e.target.checked })}
          />
          Include outer offsets
        </label>
        <label className="grid-check">
          <input
            type="checkbox"
            checked={!!f.color}
            onChange={(e) =>
              edit({ ...f, color: e.target.checked ? "#397a78" : undefined })
            }
          />
          Separate floor color
        </label>
        {f.color && (
          <label className="number-field">
            Floor color
            <input
              type="color"
              value={f.color}
              onChange={(e) => edit({ ...f, color: e.target.value })}
            />
          </label>
        )}
        <details className="floor-coverage">
          <summary>Cell coverage</summary>
          <p>Filled cells have a floor. Click a cell to open its socket.</p>
          <CellPicker
            p={params}
            label="Floor"
            marked={f.openCells ?? []}
            inverse
            onChange={(openCells) => edit({ ...f, openCells })}
          />
          <div className="section-title">
            Front
            <button
              disabled={!f.openCells?.length}
              onClick={() => edit({ ...f, openCells: [] })}
            >
              Fill all cells
            </button>
          </div>
        </details>
        <p className="field-note">The floor extends below the sockets.</p>
      </>
    );
  if (f.kind === "wall")
    return (
      <>
        <div className="grid-sides" role="group" aria-label="Wall sides">
          {gridSides.map((side) => {
            const enabled = f.sides.includes(side);
            return (
              <button
                key={side}
                aria-pressed={enabled}
                disabled={enabled && f.sides.length === 1}
                onClick={() =>
                  edit({
                    ...f,
                    sides: enabled
                      ? f.sides.filter((s) => s !== side)
                      : [...f.sides, side],
                  })
                }
              >
                {title(side)}
              </button>
            );
          })}
        </div>
        {numberField(
          "Height (mm)",
          f.height,
          (n) => edit({ ...f, height: round(n) }),
          1,
          200,
        )}
        {numberField(
          "Thickness (mm)",
          f.thickness,
          (n) =>
            edit({
              ...f,
              thickness: round(n),
              radius: Math.min(f.radius, round(gridCorner + n)),
            }),
          0.8,
          12,
        )}
        {numberField(
          "Outer radius (mm)",
          f.radius,
          (n) => edit({ ...f, radius: round(n) }),
          0.5,
          gridCorner + f.thickness,
        )}
        <p className="field-note">
          Height starts at the socket rim. Each selected side adds {f.thickness}{" "}
          mm to the outside.
        </p>
      </>
    );
  const fit = handleFit(params, f);
  const clipped =
    fit.width !== f.width ||
    fit.height !== f.height ||
    fit.offset !== f.offset ||
    fit.radius !== f.radius;
  return (
    <>
      <label className="number-field">
        Handle side
        <select
          value={f.side}
          onChange={(e) => edit({ ...f, side: e.target.value as Side })}
        >
          {gridSides.map((s) => (
            <option
              key={s}
              value={s}
              disabled={
                !f.suppressed &&
                params.gridFeatures?.some(
                  (other) =>
                    other.id !== f.id &&
                    !other.suppressed &&
                    other.kind === "handle" &&
                    other.side === s,
                )
              }
            >
              {title(s)}
            </option>
          ))}
        </select>
      </label>
      <div className="segmented" role="group" aria-label="Handle style">
        {(["grip", "cutout"] as const).map((style) => (
          <button
            key={style}
            className={f.style === style ? "selected" : ""}
            aria-pressed={f.style === style}
            onClick={() => edit({ ...f, style })}
          >
            {style === "grip" ? "Raised grip" : "Finger opening"}
          </button>
        ))}
      </div>
      {fit.issue ? (
        <p className="field-note grid-warning" role="status">
          {fit.issue}
        </p>
      ) : (
        <>
          {numberField(
            "Opening width (mm)",
            fit.width,
            (n) => edit({ ...f, width: round(n) }),
            6,
            fit.maxWidth,
          )}
          {numberField(
            "Opening height (mm)",
            fit.height,
            (n) => edit({ ...f, height: round(n) }),
            4,
            fit.maxHeight,
          )}
          {numberField(
            "Radius (mm)",
            fit.radius,
            (n) => edit({ ...f, radius: round(n) }),
            0.5,
            Math.min(fit.width, fit.height) / 2 - 0.1,
          )}
          {numberField(
            "Center offset (mm)",
            fit.offset,
            (n) => edit({ ...f, offset: round(n) }),
            -fit.maxOffset,
            fit.maxOffset,
          )}
          <p className="field-note">
            {clipped ? "Dimensions fitted to the available space. " : ""}
            Positive offsets move right when facing the selected side.
          </p>
        </>
      )}
    </>
  );
}

export function GridFeatureEditor({
  params,
  active,
  select,
  change,
  manage,
}: Props) {
  const features = gridFeatureList(params);
  function add(kind: GridKind) {
    const f = newGridFeature(kind);
    if (f.kind === "handle")
      f.side =
        gridSides.find(
          (side) =>
            !features.some(
              (other) =>
                other.kind === "handle" &&
                !other.suppressed &&
                other.side === side,
            ),
        ) ?? "front";
    change(
      addGridFeature(params, f),
      "Add " + gridFeatureNames[kind].toLowerCase(),
    );
    select(f.id);
  }
  if (active === "add")
    return (
      <section className="panel-section">
        <div className="grid-library">
          {(Object.keys(library) as GridKind[]).map((kind) => {
            const { icon: Icon } = library[kind];
            const full =
              features.filter((f) => !f.suppressed && f.kind === kind).length >=
              (kind === "handle" ? 4 : 1);
            return (
              <FeatureChoice
                key={kind}
                title={gridFeatureNames[kind]}
                icon={Icon}
                caption={libraryCaption(params, kind)}
                added={full}
                onAdd={() => add(kind)}
              />
            );
          })}
        </div>
      </section>
    );
  const f = features.find((item) => item.id === active);
  if (!f) return null;
  const name = f.name || gridFeatureNames[f.kind];
  const alt = features.some(
    (other) => !other.suppressed && other.id !== f.id && sameSlot(other, f),
  );
  return (
    <FeaturePanel
      title={name}
      className="grid-settings"
      detail={detail(params, f)}
      suppressed={f.suppressed}
      onToggle={() => manage("toggle")}
      onDuplicate={() => manage("duplicate")}
      onDelete={() => manage("delete")}
    >
      {f.suppressed && (
        <p className="field-note">
          {alt
            ? "Enabling this copy replaces the active version in the preview."
            : "Enable this feature to see it on the grid."}
        </p>
      )}
      <Fields
        params={params}
        feature={f}
        fitFloor={(min) =>
          change(withSupportFloor(params, min), "Fit floor to hardware")
        }
        edit={(next, label) =>
          change(
            setGridFeature(features, next),
            label ?? "Edit " + name.toLowerCase(),
          )
        }
      />
    </FeaturePanel>
  );
}
