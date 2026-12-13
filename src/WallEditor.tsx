import { numberField } from "./numberField";
import { round, patternSizes, wallPatterns, type Params, type Side, type WallFeature } from "./model";
import { defaultGlassThickness, fittedPaneWidth, glassClearance, glassWindowFit, maxPaneWidth, wallArea } from "./wallFeatures";

type Props = {
  params: Params;
  side: Side;
  mode: "box" | "custom";
  onChange: (walls: Params["walls"], label: string) => void;
};

export function WallEditor({ params, mode, side, onChange }: Props) {
  const feature = params.walls?.[side];
  const area = wallArea(params, mode, side);
  const title = side[0].toUpperCase() + side.slice(1);
  function edit(value: WallFeature | undefined, label: string) {
    const walls = { ...params.walls };
    if (value) walls[side] = value;
    else delete walls[side];
    onChange(walls, title + " wall · " + label);
  }
  function changeKind(kind: WallFeature["kind"] | "plain") {
    if (kind === "plain") return edit(undefined, "Plain");
    if (kind === "pattern")
      return edit({ kind, pattern: "hexagon", finish: "engraved" }, "Hexagon pattern");
    const previous = feature && feature.kind !== "pattern" ? feature : undefined;
    const width = Math.min(previous?.width ?? 40, maxPaneWidth(area, kind === "window"));
    edit({ ...previous, kind, width }, kind === "window" ? "Glass window" : "Transparent window");
  }
  return (
    <div className="wall-options">
      <p className="field-note">{title} side · {area.wallThickness} mm standard thickness</p>
      <label className="number-field">Wall feature
        <select value={feature?.kind ?? "plain"} onChange={e => changeKind(e.target.value as WallFeature["kind"] | "plain")}>
          <option value="plain">Plain</option>
          <option value="pattern">Pattern</option>
          <option value="window">Window (glass)</option>
          <option value="transparent">Transparent window</option>
        </select>
      </label>
      {feature?.kind === "pattern" && <>
        <label className="number-field">Pattern
          <select value={feature.pattern} onChange={e => {
            const pattern = e.target.value as keyof typeof wallPatterns;
            edit({ ...feature, pattern }, wallPatterns[pattern]);
          }}>
            {Object.entries(wallPatterns).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className="number-field">Pattern size
          <select value={feature.size ?? "medium"} onChange={e => {
            const size = e.target.value as keyof typeof patternSizes;
            edit({ ...feature, size }, "Pattern size · " + size);
          }}>
            {Object.keys(patternSizes).map(size =>
              <option key={size} value={size}>{size[0].toUpperCase() + size.slice(1)}</option>)}
          </select>
        </label>
        <div className="segmented" role="group" aria-label="Pattern depth">
          {(["engraved", "through"] as const).map(finish => {
            const name = finish === "engraved" ? "Engraved" : "Cut through";
            return <button key={finish} className={finish === feature.finish ? "selected" : ""}
              aria-pressed={finish === feature.finish} onClick={() => edit({ ...feature, finish }, name)}>{name}</button>;
          })}
        </div>
      </>}
      {feature && feature.kind !== "pattern" && <>
        {numberField("Pane width (mm)", fittedPaneWidth(area, feature),
          n => edit({ ...feature, width: round(n) }, "Pane width · " + round(n) + " mm"),
          3, maxPaneWidth(area, feature.kind === "window"))}
        {feature.kind === "window" && numberField("Glass thickness (mm)", feature.thickness ?? defaultGlassThickness,
          n => edit({ ...feature, thickness: round(n) }, "Glass thickness · " + round(n) + " mm"), 0.3, 3)}
        {mode === "box" && side === "front" && <>
          <label className="toggle-row">
            <span>Start above finger scoop</span>
            <input type="checkbox" checked={!!feature.aboveScoop}
              onChange={e => edit({ ...feature, aboveScoop: e.target.checked },
                e.target.checked ? "Start above finger scoop" : "Full-height window")} />
            <i />
          </label>
          {feature.aboveScoop && (area.aboveScoop ? <>
            {numberField("Gap above scoop (mm)", area.bottom - area.scoopTop,
              n => edit({ ...feature, scoopGap: round(n) }, "Scoop gap · " + round(n) + " mm"),
              0, area.maxScoopGap)}
            <p className="field-note">
              {feature.kind === "window" ? "Glass guide" : "Pane"} starts {round(area.bottom)} mm above the print bed.
              The scoop runs across the full width.
            </p>
          </> : <p className="field-note">
            {params.scoop
              ? "Increase the surface offset or box height to fit a window above the scoop. The window currently uses full height."
              : "Enable Finger scoop in the timeline to raise the window."}
          </p>)}
        </>}
        <p className="field-note">{feature.kind === "window"
          ? `Slide the glass in from the top. Cut the glass to ${round(glassWindowFit(area, feature.thickness).cutHeight)} mm tall ${area.stackable ? "to clear the stacking rim" : "for a flush top"}. The guides allow ${glassClearance} mm clearance on each side.`
          : "The pane matches the wall thickness with a small bevel on the inside top edge. Export 3MF to assign transparent filament."}</p>
      </>}
    </div>
  );
}
