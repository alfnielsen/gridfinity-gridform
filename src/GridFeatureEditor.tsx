import { Field, Help } from "./help/Field";
import {
  Magnet,
  Feather,
  CircleDot,
  Footprints,
  Frame,
  Link2,
  Link2Off,
  Square,
  EyeOff,
  Fence,
  Layers3,
  Layers2,
  RectangleHorizontal,
} from "lucide-react";
import { defaultRailThickness, railThicknessRange, round, type Params, type Side } from "./model";
import { SideFields } from "./SideFields";
import { FeatureChoice, FeaturePanel } from "./FeatureControls";
import { numberField } from "./numberField";
import {
  addGridFeature,
  withSupportFloor,
  gridBounds,
  gridCorner,
  gridOffset,
  minimalFilament,
  gridFeatureNames,
  gridFeatureList,
  gridSides,
  gripBaseRange,
  gripThicknessRange,
  handleFit,
  newGridFeature,
  sameSlot,
  setGridFeature,
  type GridFeature,
  type GridKind,
  type MinimalFilament,
} from "./gridFeatures";

import {
  flatGridClearance, hasWallFoot, holderFit, holderHeightRange, joinedSectionLength, minHolderReach, sectionLength, sectionLengthRange,
  wallStackProfile, type StackableBottom,
} from "./gridStacking";
import { shoulderZ } from "./wallFeatures";
import { CellPicker, GridHardwareFields } from "./GridHardwareFields";
import {
  activeFloor,
  hardwareDefaults,
  hardwareLayout,
  isHardware,
  printedFeetRise,
  requiredThickness,
} from "./gridHardware";

function libraryCaption(params: Params, kind: GridKind) {
  if (
    kind === "offset" ||
    kind === "minimal-filament" ||
    kind === "floor" ||
    kind === "wall" ||
    kind === "stackable-bottom" ||
    kind === "handle"
  )
    return library[kind].caption;
  const thickness = activeFloor(params)?.thickness;
  const min = requiredThickness(hardwareDefaults[kind]);
  if (kind === "mounts" && !thickness)
    return "Single hole or corner tabs · 3.2 mm floor";
  return !thickness
    ? "Includes a 3.2 mm floor"
    : thickness < min
      ? "Increases floor to " + min + " mm"
      : library[kind].caption;
}

const library = {
  offset: { icon: Frame, caption: "Extend the grid to fit your drawer" },
  "minimal-filament": { icon: Feather, caption: "Thin the rails and cut diamond openings" },
  floor: { icon: Layers3, caption: "Close the underside of the sockets" },
  wall: { icon: Fence, caption: "Raise a rim with optional corner holders" },
  "stackable-bottom": { icon: Layers2, caption: "Fit the grid onto boxes or corner holders" },
  handle: {
    icon: RectangleHorizontal,
    caption: "Add a grip, pull, stem handle or finger opening",
  },
  magnets: { icon: Magnet, caption: "Seat 1–9 magnets per cell" },
  mounts: { icon: CircleDot, caption: "Single hole or open corner tabs" },
  feet: { icon: Footprints, caption: "Recesses or printed pads" },
};
const title = (s: string) => s[0].toUpperCase() + s.slice(1);
const bottomStyles = {
  "full-edges": "Full edges",
  "corners-only": "Corners only",
  "box-fitting": "Box-fitting",
};
const bottomNotes = {
  "full-edges": "A continuous rail fits one box spanning the entire grid.",
  "corners-only": "Four L-shaped feet rest on the outer corners.",
  "box-fitting": "Sections stay centered on each 42 mm cell, leaving gaps for adjacent box walls.",
};

// Show the underside even when the viewport is looking down at the sockets.
function RailIcon({ style }: { style: StackableBottom["style"] }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 126 84" fill="none" stroke="currentColor">
      <path d="M4 4H122V80H4Z M42 4V80 M84 4V80 M4 42H122" strokeWidth="3" opacity=".24" />
      {style === "full-edges" ? (
        <rect x="4" y="4" width="118" height="76" rx="6" strokeWidth="8" />
      ) : (
        <path d="M4 13V4H13 M113 4H122V13 M122 71V80H113 M13 80H4V71" strokeWidth="8" strokeLinejoin="round" />
      )}
      {style === "box-fitting" && (
        <path d="M17 4H29 M56 4H70 M97 4H109 M17 80H29 M56 80H70 M97 80H109 M4 17V29 M4 55V67 M122 17V29 M122 55V67" strokeWidth="8" />
      )}
    </svg>
  );
}

const handleStyles = {
  grip: "Raised grip",
  tee: "T profile",
  vee: "V profile",
  hooks: "Curled V",
  ring: "O ring",
  disc: "Solid O",
  pull: "Curved pull",
  cutout: "Finger opening",
};
const handleIcons = {
  grip: "M3 19V8Q3 5 6 5H18Q21 5 21 8V19Z",
  tee: "M2 5H22M12 5V21",
  vee: "M3 4L12 13L21 4ZM12 13V21",
  hooks: "M2 9C1 3 6 2 8 6L12 14L16 6C18 2 23 3 22 9M12 14V21",
  ring: "M12 14a6 6 0 1 1 0-12a6 6 0 1 1 0 12M12 14V21",
  disc: "M12 14a6 6 0 1 1 0-12a6 6 0 1 1 0 12M12 14V21",
  pull: "M5 21V14A11 11 0 0 1 16 3H19a2 2 0 0 1 0 4H16A7 7 0 0 0 9 14V21Z",
  cutout: "M2 4H22V20H2ZM9 10H15a2 2 0 1 1 0 4H9a2 2 0 1 1 0-4Z",
};
function detail(p: Params, f: GridFeature) {
  if (f.suppressed) return "Suppressed";
  if (f.kind === "minimal-filament") return (f.thickness ?? defaultRailThickness) + " mm per cell side";
  if (f.kind === "offset")
    return gridOffset(p).fill === "solid" ? "Solid fill" : "Edge only";
  if (isHardware(f)) {
    if (!activeFloor(p)) return "Needs floor";
    const plan = hardwareLayout(p).find((item) => item.feature.id === f.id);
    if (plan?.error) return "Check dimensions";
    if (!plan?.points.length) return "No covered cells";
    return plan.points.length + " × Ø" + f.diameter + " mm" +
      (plan.tabCenters.length ? " · Corner tabs" : "");
  }
  if (f.kind === "stackable-bottom") return bottomStyles[f.style];
  if (f.kind === "floor") return f.thickness + " mm thick";
  if (f.kind === "wall")
    return (
      f.height +
      " mm · " +
      (f.sides.length === 4
        ? "All sides"
        : f.sides.length === 1
          ? title(f.sides[0])
          : f.sides.length + " sides") +
      (hasWallFoot(f) ? " · Stackable wall" : "") +
      (f.cornerLayerHolder ? (f.holderFit === "flat" ? " · Flat grid holders" : " · Corner holders") : "")
    );
  return (
    title(f.side) +
    " · " +
    (handleFit(p, f).issue ? "Needs wall" : handleStyles[f.style])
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

function railThicknessField(f: MinimalFilament, edit: (next: MinimalFilament, label: string) => void) {
  return numberField(
    "railThickness",
    "Wall thickness (mm)",
    f.thickness ?? defaultRailThickness,
    n => edit({ ...f, thickness: round(n) }, "Wall thickness · " + round(n) + " mm"),
    ...railThicknessRange,
  );
}

export function MinimalFilamentToggle({ params, change }: Pick<Props, "params" | "change">) {
  const active = minimalFilament(params);
  const features = gridFeatureList(params);
  return (<>
    <Field topic="minimalFilament" label="Minimal filament" className="grid-check">
      <input
        type="checkbox"
        checked={!!active}
        onChange={() => {
          const feature = active ?? features.find(f => f.kind === "minimal-filament");
          change(
            feature
              ? setGridFeature(features, { ...feature, suppressed: !!active })
              : addGridFeature(params, newGridFeature("minimal-filament")),
            active ? "Disable minimal filament" : "Enable minimal filament",
          );
        }}
      />
    </Field>
    {active && railThicknessField(active, (next, label) => change(setGridFeature(features, next), label))}
  </>);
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
  if (f.kind === "minimal-filament")
    return (
      <>
        {railThicknessField(f, edit)}
        <p className="field-note">
          The curved diamonds follow the socket corners. Shared straight rails are
          twice the wall thickness. Outer offsets use edge-only fill.
          <Help topic="minimalFilament" />
        </p>
      </>
    );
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
          <h3>Side offsets <Help topic="offsets" /></h3>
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
        <h4>Offset fill <Help topic="fill" /></h4>
        {minimalFilament(params) ? (
          <p className="field-note">Minimal filament keeps only the outer edge. Suppress it to choose a fill.</p>
        ) : <div className="segmented">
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
        </div>}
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
          "floorThickness",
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
          "floorChamfer",
          "Chamfer (mm)",
          f.chamfer,
          (n) => edit({ ...f, chamfer: round(n) }),
          0,
          Math.min(f.thickness - 0.1, 2.4),
        )}
        <Field topic="includeOffsets" label="Include outer offsets" className="grid-check">
          <input
            type="checkbox"
            checked={f.includeOffsets}
            onChange={(e) => edit({ ...f, includeOffsets: e.target.checked })}
          />
        </Field>
        <Field topic="floorColor" label="Separate floor color" className="grid-check">
          <input
            type="checkbox"
            checked={!!f.color}
            onChange={(e) =>
              edit({ ...f, color: e.target.checked ? "#397a78" : undefined })
            }
          />
        </Field>
        {f.color && (
          <Field topic="floorColor" label="Floor color">
            <input
              type="color"
              value={f.color}
              onChange={(e) => edit({ ...f, color: e.target.value })}
            />
          </Field>
        )}
        <details className="floor-coverage">
          <summary>Cell coverage <Help topic="coverage" /></summary>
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
  if (f.kind === "stackable-bottom")
    return (
      <>
        <h4>Rail layout <Help topic="rails" /></h4>
        <div className="segmented rail-styles" role="group" aria-label="Rail layout">
          {(Object.keys(bottomStyles) as StackableBottom["style"][]).map((style) => (
            <button key={style} aria-pressed={f.style === style}
              className={f.style === style ? "selected" : ""}
              onClick={() => edit({ ...f, style }, "Stackable bottom · " + bottomStyles[style])}>
              <RailIcon style={style} />
              {bottomStyles[style]}
            </button>
          ))}
        </div>
        {f.style === "box-fitting" && numberField(
          "railLength",
          "Section length (mm)", sectionLength(f),
          (n) => edit({ ...f, sectionLength: round(n) }), ...sectionLengthRange,
        )}
        <p className="field-note">
          {bottomNotes[f.style]}
          {f.style === "box-fitting" && sectionLength(f) >= joinedSectionLength && " The end sections join the corner feet."}
        </p>
        <p className="field-note">
          The {shoulderZ} mm box profile follows the socket array and leaves outer offsets clear.
        </p>
        {printedFeetRise(hardwareLayout(params)) > shoulderZ && (
          <p className="field-note grid-warning" role="status">
            Printed feet extend below the rails. Check clearance inside the boxes below.
          </p>
        )}
      </>
    );
  if (f.kind === "wall") {
    const { width, depth } = gridBounds(params);
    const holder = holderFit(width, depth, f);
    const outer = wallStackProfile(width, depth, f);
    return (
      <>
        <h4>Wall sides <Help topic="sides" /></h4>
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
          "gridHeight",
          "Height (mm)",
          f.height,
          (n) => edit({ ...f, height: round(n) }),
          1,
          200,
        )}
        {numberField(
          "gridThickness",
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
          "outerRadius",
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
        <Field topic="stackableWall" label="Stackable wall" className="grid-check">
          <input
            type="checkbox"
            checked={!!f.stackable}
            disabled={f.sides.length !== 4 && !f.stackable}
            onChange={(e) => edit(e.target.checked
              ? { ...f, stackable: true, cornerLayerHolder: true, holderFit: "wall" }
              : { ...f, stackable: false })}
          />
        </Field>
        {f.sides.length !== 4 ? (
          <p className="field-note">Select all four sides to taper the wall base.</p>
        ) : hasWallFoot(f) ? (
          <p className="field-note">
            The {shoulderZ} mm box profile starts flush with the grid underside and adds no height.
            {printedFeetRise(hardwareLayout(params)) > 0 && " Printed feet project below the grid. Remove them to nest in corner holders."}
          </p>
        ) : params.gridFeatures?.some(g => g.kind === "stackable-bottom" && !g.suppressed) && (
          <p className="field-note">Enabling this profile suppresses the separate Stackable bottom.</p>
        )}
        <Field topic="holder" label="Corner layer holder" className="grid-check">
          <input
            type="checkbox"
            checked={!!f.cornerLayerHolder}
            onChange={(e) => edit({ ...f, cornerLayerHolder: e.target.checked })}
          />
        </Field>
        {f.cornerLayerHolder && (
          <>
            <Field topic="holderFit" label="Holder fit">
              <select
                value={f.holderFit ?? "stackable"}
                onChange={(e) => edit({ ...f, holderFit: e.target.value as typeof f.holderFit })}
              >
                <option value="stackable">Stackable bottom</option>
                <option value="flat">Flat base grid</option>
                <option value="wall">Stackable wall</option>
              </select>
            </Field>
            {numberField(
              "holderHeight",
              "Holder height (mm)", holder.height,
              (n) => edit({ ...f, holderHeight: round(n) }), ...holderHeightRange,
            )}
            <p className="field-note">
              {f.holderFit === "wall"
                ? <>A stackable wall measuring {round(outer.width)} × {round(outer.depth)} mm outside sits {holder.seat} mm above the wall. Match the corner radius on both grids.</>
                : f.holderFit === "flat"
                ? <>A {round(width)} × {round(depth)} mm flat grid sits {holder.seat} mm above the wall with {flatGridClearance} mm clearance per side.</>
                : <>A flat grid rests {holder.height} mm above the wall. A stackable bottom sits {holder.seat} mm above the wall.</>}
              {holder.overhang && " Check supports under the ledge in your slicer."}
            </p>
            <div className="section-title">
              <h4>Corner reach <Help topic="reach" /></h4>
              <button
                className={"link-btn " + (holder.linked ? "on" : "")}
                aria-pressed={holder.linked}
                title={holder.linked ? "Unlink corner reach" : "Link corner reach"}
                onClick={() => edit({
                  ...f, holderReach: holder.linked ? holder.reach : Math.min(holder.sharedMax, holder.reach[f.sides[0]]),
                }, holder.linked ? "Unlink corner reach" : "Link corner reach")}
              >
                {holder.linked ? <Link2 size={13} /> : <Link2Off size={13} />}{" "}
                {holder.linked ? "Linked" : "Unlinked"}
              </button>
            </div>
            {(holder.linked ? ["front" as const] : gridSides.filter(s => f.sides.includes(s))).map(side =>
              numberField(
                "reach",
                holder.linked ? "Reach (mm)" : title(side) + " reach (mm)", holder.reach[side],
                (n) => edit({ ...f, holderReach: holder.changeReach(side, round(n)) }),
                minHolderReach, holder.linked ? holder.sharedMax : holder.max[side],
              )
            )}
            <p className="field-note">
              Measured along each wall from the inside corner. The ledge tapers at both ends to leave room for boxes.
            </p>
            {f.sides.length < 4 && (
              <p className="field-note grid-warning" role="status">
                Holders form where two walls meet. Select all sides for four supports.
              </p>
            )}
            {(f.holderFit ?? "stackable") === "stackable" && Object.values(gridOffset(params).offsets).some(Boolean) && (
              <p className="field-note grid-warning" role="status">
                Holders follow the outer offsets. Use zero offsets here to fit a stackable bottom of the same cell count.
              </p>
            )}
          </>
        )}
      </>
    );
  }
  const fit = handleFit(params, f);
  const tee = f.style === "tee";
  const widthTopic = f.style === "ring" || f.style === "disc" ? "handleDiameter"
    : f.style === "vee" || f.style === "hooks" ? "vWidth"
    : tee ? "barWidth" : fit.pull ? "handleWidth" : "openingWidth";
  const thicknessTopic = f.style === "ring" ? "ringThickness" : f.style === "vee" ? "vThickness"
    : f.style === "hooks" ? "armThickness" : tee ? "barThickness"
    : fit.pull ? "pullThickness" : "gripThickness";
  return (
    <>
      <Field topic="handleSide" label="Handle side">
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
      </Field>
      <h4>Handle style <Help topic="handleStyle" /></h4>
      <div className="segmented handle-styles" role="group" aria-label="Handle style">
        {(Object.keys(handleStyles) as (keyof typeof handleStyles)[]).map((style) => (
          <button
            key={style}
            className={f.style === style ? "selected" : ""}
            aria-pressed={f.style === style}
            onClick={() => edit({ ...f, style })}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor"
              strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
              fill={style === "disc" ? "currentColor" : "none"}>
              <path d={handleIcons[style]} />
            </svg>
            {handleStyles[style]}
          </button>
        ))}
      </div>
      {fit.issue ? (
        <p className="field-note grid-warning" role="status">
          {fit.issue}
        </p>
      ) : (
        <>
          <div className="handle-options">
            <Field topic="curve" label="Curve out" className="grid-check">
              <input type="checkbox" checked={fit.curveOut}
                onChange={(e) => edit({ ...f, curveOut: e.target.checked })} />
            </Field>
            <Field topic="topTab" label="Top tab" className="grid-check">
              <input type="checkbox" checked={!!f.topTab}
                onChange={(e) => edit({ ...f, topTab: e.target.checked })} />
            </Field>
          </div>
          {fit.curveOut && (
            <>
              {numberField(
                "bendAngle",
                "Bend angle (°)",
                fit.pull?.angle ?? fit.curveAngle,
                (n) => edit({ ...f, [fit.pull ? "bendAngle" : "curveAngle"]: round(n) }),
                0,
                fit.pull?.maxAngle ?? 90,
              )}
              {numberField(
                "bendRadius",
                "Bend radius (mm)",
                fit.bendRadius,
                (n) => edit({ ...f, bendRadius: round(n) }),
                1,
                80,
              )}
              <p className="field-note">
                {fit.pull
                  ? `At 90° the tip points out. At 180° it points down.`
                  : f.style === "cutout"
                    ? "The wall curves out above the finger opening."
                    : "The bend starts at the grid or wall top. At 90° the handle lies flat."}
              </p>
            </>
          )}
          {fit.tab && (
            <>
              {numberField("tabLength", "Tab length (mm)", fit.tab.length,
                (n) => edit({ ...f, tabLength: round(n) }), 2, 80)}
              <Field topic="tabThickness" label="Match handle thickness" className="grid-check">
                <input type="checkbox" checked={fit.tab.matched}
                  onChange={(e) => edit({ ...f, matchHandleThickness: e.target.checked })} />
              </Field>
              {numberField("tabThickness", "Tab thickness (mm)", fit.tab.thickness,
                (n) => edit({ ...f, tabThickness: round(n) }), gripThicknessRange[0], fit.tab.maxThickness,
                fit.tab.matched && "Turn off Match handle thickness to edit this value")}
              <p className="field-note">
                The tab stays flush with the top of the handle. Thickness extends downward.
                {fit.tab.clipped && ` Limited to ${fit.tab.maxThickness} mm to clear the ${f.style === "cutout" ? "finger opening" : "grid bottom"}.`}
              </p>
            </>
          )}
          {numberField(
            widthTopic,
            fit.widthLabel + " (mm)",
            fit.width,
            (n) => edit({ ...f, [fit.widthKey]: round(n) }),
            fit.minWidth,
            fit.maxWidth,
          )}
          {(f.style === "vee" || f.style === "hooks") && numberField(
            "vHeight",
            "V height (mm)",
            fit.headHeight,
            (n) => edit({ ...f, [fit.heightKey]: round(n) }),
            fit.minVHeight,
            80,
          )}
          {fit.hook && (
            <>
              {numberField(
                "arcAngle",
                "Arc angle (°)",
                fit.hook.angle,
                (n) => edit({ ...f, arcAngle: round(n) }),
                0,
                fit.hook.maxAngle,
              )}
              {numberField(
                "curlRadius",
                "Curl radius (mm)",
                fit.curlRadius,
                (n) => edit({ ...f, curlRadius: round(n) }),
                1,
                fit.maxCurl,
              )}
              <p className="field-note">
                Each tip sweeps from 0° to {fit.hook.maxAngle}°.
                A half-circle is 180°. Shorter arcs may end before the full V width or height.
              </p>
            </>
          )}
          {numberField(
            fit.pull ? "straightHeight" : fit.hasStem ? "stemHeight" : "openingHeight",
            fit.pull ? "Straight height (mm)" : fit.hasStem ? "Stem height (mm)" : "Opening height (mm)",
            fit.height,
            (n) => edit({ ...f, height: round(n) }),
            4,
            fit.maxHeight,
          )}
          {fit.hasStem && numberField(
            "stemWidth",
            "Stem width (mm)",
            fit.stemWidth,
            (n) => edit({ ...f, stemWidth: round(n) }),
            2,
            fit.maxStemWidth,
          )}
          {f.style !== "cutout" && f.style !== "disc" && (
            <>
              <Field topic="matchWall" label="Match wall thickness" className="grid-check">
                <input type="checkbox" checked={!!f.matchWallThickness}
                  onChange={(e) => edit({ ...f, matchWallThickness: e.target.checked })} />
              </Field>
              {numberField(
                thicknessTopic,
                fit.thicknessLabel + " (mm)",
                fit.border,
                (n) => edit({ ...f, thickness: round(n) }),
                gripThicknessRange[0],
                fit.maxThickness,
                fit.wallThickness !== undefined && "Turn off Match wall thickness to edit this value",
              )}
              {f.matchWallThickness && !fit.attached && (
                <p className="field-note">This value applies until a wall is added on this side.</p>
              )}
              {fit.wallThickness !== undefined && fit.wallThickness > fit.maxThickness && (
                <p className="field-note">The {fit.wallThickness} mm wall exceeds this profile’s thickness limit.</p>
              )}
            </>
          )}
          {f.style === "grip" && numberField(
            "baseThickness",
            "Base thickness (mm)",
            fit.baseThickness,
            (n) => edit({ ...f, baseThickness: round(n) }),
            ...gripBaseRange,
          )}
          {!fit.pull && (!fit.hasStem || tee) && numberField(
            tee ? "barRadius" : "gripRadius",
            tee ? "Bar radius (mm)" : "Radius (mm)",
            fit.radius,
            (n) => edit({ ...f, [tee ? "barRadius" : "radius"]: round(n) }),
            tee ? 0 : 0.5,
            fit.maxRadius,
          )}
          {fit.maxFillet > 0 && numberField(
            "fillet",
            "Fillet (mm)",
            fit.fillet,
            (n) => edit({ ...f, fillet: round(n) }),
            0,
            fit.maxFillet,
          )}
          {numberField(
            "centerOffset",
            "Center offset (mm)",
            fit.offset,
            (n) => edit({ ...f, offset: round(n) }),
            -fit.maxOffset,
            fit.maxOffset,
          )}
          {fit.maxFillet > 0 && (
            <p className="field-note">
              Fillet rounds the {fit.pull || f.style === "cutout" ? "side" : "front and back"} edges. Use 0 for sharp edges
              or up to {fit.maxFillet} mm for a softer grip.
            </p>
          )}
          {f.style === "grip" && (
            <p className="field-note">
              Handle thickness sets the top and sides. Base thickness runs
              from the {fit.bend ? "end of the bend" : fit.attached ? "wall top" : "grid top"} to the bottom of
              the opening.
            </p>
          )}
          {fit.hasStem && (
            <p className="field-note">
              The stem runs from the {fit.bend ? "end of the bend" : fit.attached ? "wall top" : "grid top"} to
              the bottom of the profile.
              {tee && " Set the bar radius to 0 for square ends."}
              {f.style === "vee" && " V thickness sets all three sides of the triangle."}
              {f.style === "hooks" && " Curl radius sets the space inside each hook."}
              {f.style === "ring" && ` Inside diameter: ${round(fit.width - 2 * fit.border)} mm.`}
            </p>
          )}
          <p className="field-note">
            {fit.clipped ? "Dimensions fitted to the available space. " : ""}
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
