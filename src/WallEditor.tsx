import { Field, Help } from "./help/Field";
import { numberField } from "./numberField";
import { round, patternSizes, wallPatterns, type Params, type Side, type WallFeature } from "./model";
import { cutoutFit, defaultGlassThickness, fittedPaneWidth, glassClearance, isPane, maxPaneWidth, openEndFit, paneFit, shoulderZ, wallArea } from "./wallFeatures";

type Props = {
  params: Params;
  side: Side;
  mode: "box" | "custom";
  onChange: (walls: Params["walls"], label: string) => void;
};

export function WallEditor({ params, mode, side, onChange }: Props) {
  const feature = params.walls?.[side];
  const area = wallArea(params, mode, side);
  const fit = feature && isPane(feature) ? paneFit(area, feature) : undefined;
  const cut = feature?.kind === "cutout" ? cutoutFit(area, feature) : undefined;
  const opening = feature?.kind === "open" ? openEndFit(params, mode, side) : undefined;
  const title = side[0].toUpperCase() + side.slice(1);
  function edit(value: WallFeature | undefined, label: string) {
    const walls = { ...params.walls };
    if (value) walls[side] = value;
    else delete walls[side];
    onChange(walls, title + " wall · " + label);
  }
  function changeKind(kind: WallFeature["kind"] | "plain") {
    if (kind === "plain") return edit(undefined, "Plain");
    if (kind === "open") return edit({ kind }, "Open-ended");
    if (kind === "pattern")
      return edit({ kind, pattern: "hexagon", finish: "engraved" }, "Hexagon pattern");
    const previous = feature && isPane(feature) ? feature : undefined;
    const width = Math.min(previous?.width ?? cut?.width ?? 40, maxPaneWidth(area, kind === "window"));
    if (kind === "cutout") {
      const radius = Math.min(3, width / 6, (area.top - area.cutoutBottom) / 3);
      return edit({ kind, width, topRadius: radius, bottomRadius: radius }, "Cut-out");
    }
    edit({ ...previous, kind, width }, kind === "window" ? "Glass window" : "Transparent window");
  }
  return (
    <div className="wall-options">
      <p className="field-note">{title} side · {area.wallThickness} mm standard thickness</p>
      <Field topic="wallFeature" label="Wall feature">
        <select value={feature?.kind ?? "plain"} onChange={e => changeKind(e.target.value as WallFeature["kind"] | "plain")}>
          <option value="plain">Plain</option>
          <option value="open">Open-ended</option>
          <option value="pattern">Pattern</option>
          <option value="cutout">Cut-out</option>
          <option value="window">Window (glass)</option>
          <option value="transparent">Transparent window</option>
        </select>
      </Field>
      {opening && <>
        <p className="field-note">{opening.top === opening.surfaceZ
          ? "Increase Surface offset under Top edge to give the walls height."
          : "Removes the full wall down to the inside floor."}</p>
        {side === "front" && params.scoop && <p className="field-note">The finger scoop is hidden while the front is open.</p>}
        {side === "back" && params.label && <p className="field-note">The label tab is hidden while the back is open.</p>}
        {opening.maxRadius > 0 && <>
          <Field topic="roundAdjacent" label="Round adjacent corners" className="toggle-row">
            <input type="checkbox" checked={opening.radius > 0}
              onChange={e => edit(e.target.checked
                ? { kind: "open", cornerRadius: Math.min(10, round(opening.maxRadius / 2)) }
                : { kind: "open" }, e.target.checked ? "Rounded corners" : "Square corners")} />
          </Field>
          {opening.radius > 0 && <>
            {numberField("cornerRadius", "Corner radius (mm)", opening.radius,
              n => edit({ kind: "open", cornerRadius: round(n) }, "Corner radius · " + round(n) + " mm"),
              0, opening.maxRadius)}
            <p className="field-note">Rounds the exposed top corners of the neighboring walls. Maximum {round(opening.maxRadius)} mm.</p>
          </>}
        </>}
      </>}
      {feature?.kind === "pattern" && <>
        <Field topic="wallPattern" label="Pattern">
          <select value={feature.pattern} onChange={e => {
            const pattern = e.target.value as keyof typeof wallPatterns;
            edit({ ...feature, pattern }, wallPatterns[pattern]);
          }}>
            {Object.entries(wallPatterns).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </Field>
        <Field topic="tileSize" label="Pattern size">
          <select value={feature.size ?? "medium"} onChange={e => {
            const size = e.target.value as keyof typeof patternSizes;
            edit({ ...feature, size }, "Pattern size · " + size);
          }}>
            {Object.keys(patternSizes).map(size =>
              <option key={size} value={size}>{size[0].toUpperCase() + size.slice(1)}</option>)}
          </select>
        </Field>
        <h4>Pattern depth <Help topic="patternDepth" /></h4>
        <div className="segmented" role="group" aria-label="Pattern depth">
          {(["engraved", "through"] as const).map(finish => {
            const name = finish === "engraved" ? "Engraved" : "Cut through";
            return <button key={finish} className={finish === feature.finish ? "selected" : ""}
              aria-pressed={finish === feature.finish} onClick={() => edit({ ...feature, finish }, name)}>{name}</button>;
          })}
        </div>
      </>}
      {feature?.kind === "cutout" && cut && <>
        <p className="field-note">Cuts through the wall from the rim down. Width includes both top arcs.</p>
        <h4>Cut-out sides <Help topic="cutSides" /></h4>
        <div className="segmented" role="group" aria-label="Cut-out sides">
          {(["Straight", "Angled"] as const).map(name => {
            const angled = name === "Angled";
            const selected = angled === (feature.angle !== undefined);
            return <button key={name} className={selected ? "selected" : ""} aria-pressed={selected}
              onClick={() => !selected && edit({ ...feature, angle: angled ? Math.min(15, cut.maxAngle) : undefined },
                name + " sides")}>{name}</button>;
          })}
        </div>
        {numberField("rimWidth", "Width at rim (mm)", cut.width,
          n => edit({ ...feature, width: round(n) }, "Cut-out width · " + round(n) + " mm"), 3, cut.maxWidth)}
        {cut.maxOffset > 0 ? <>
          {numberField("horizontalOffset", "Horizontal offset (mm)", cut.offset,
            n => edit({ ...feature, offset: round(n) }, "Horizontal offset · " + round(n) + " mm"),
            -cut.maxOffset, cut.maxOffset)}
          <p className="field-note">Facing the wall, use − for left or + for right. Up to {round(cut.maxOffset)} mm either way.</p>
        </> : <p className="field-note">Reduce the width to move the cut-out left or right.</p>}
        <Field topic="verticalPosition" label="Vertical position">
          <select value={feature.bottomOffset !== undefined ? "bottom" : feature.depth !== undefined ? "rim" : "full"}
            onChange={e => {
              const reference = e.target.value;
              edit({ ...feature,
                depth: reference === "rim" ? cut.depth : undefined,
                bottomOffset: reference === "bottom" ? cut.bottomOffset : undefined,
              }, e.target.selectedOptions[0].text);
            }}>
            <option value="full">Full depth</option>
            <option value="rim">Depth from rim</option>
            <option value="bottom">Bottom offset</option>
          </select>
        </Field>
        {feature.bottomOffset !== undefined ? <>
          {numberField("bottomOffset", "Bottom offset (mm)", cut.bottomOffset,
            n => edit({ ...feature, bottomOffset: round(n) }, "Bottom offset · " + round(n) + " mm"), 0, cut.maxBottomOffset)}
          <p className="field-note">Measured up from the {area.cutoutBottom === shoulderZ ? "shoulder above the feet" : "inside floor"}.</p>
        </> : feature.depth !== undefined && numberField("cutDepth", "Cut-out depth (mm)", cut.depth,
          n => edit({ ...feature, depth: round(n) }, "Cut-out depth · " + round(n) + " mm"), cut.minDepth, cut.maxDepth)}
        {feature.angle !== undefined && numberField("cutAngleVertical", "Angle from vertical (°)", cut.angle,
          n => edit({ ...feature, angle: round(n) }, "Side angle · " + round(n) + "°"), 0.1, cut.maxAngle)}
        {numberField("topArc", "Top arc radius (mm)", cut.topRadius,
          n => edit({ ...feature, topRadius: round(n), bottomRadius: cut.bottomRadius }, "Top arc · " + round(n) + " mm"),
          0, cut.radiusLimit - cut.bottomRadius)}
        {numberField("bottomArc", "Bottom arc radius (mm)", cut.bottomRadius,
          n => edit({ ...feature, bottomRadius: round(n), topRadius: cut.topRadius }, "Bottom arc · " + round(n) + " mm"),
          0, cut.radiusLimit - cut.topRadius)}
        <p className="field-note">{round(cut.depth)} mm deep · {round(cut.flatWidth)} mm flat at the bottom.
          {" "}Set a radius to 0 for sharp corners.</p>
      </>}
      {feature && isPane(feature) && fit && <>
        {numberField("paneWidth", "Pane width (mm)", fittedPaneWidth(area, feature),
          n => edit({ ...feature, width: round(n) }, "Pane width · " + round(n) + " mm"),
          3, maxPaneWidth(area, feature.kind === "window"))}
        <Field topic="paneHeight" label="Custom pane height" className="toggle-row">
          <input type="checkbox" checked={feature.paneHeight !== undefined}
            onChange={e => edit({ ...feature, paneHeight: e.target.checked ? fit.maxHeight : undefined },
              e.target.checked ? "Custom pane height" : "Full pane height")} />
        </Field>
        {feature.paneHeight !== undefined && <>
          {numberField("paneHeight", "Pane height (mm)", fit.height,
            n => edit({ ...feature, paneHeight: round(n) }, "Pane height · " + round(n) + " mm"),
            fit.minHeight, fit.maxHeight)}
          {feature.kind === "transparent" && <>
            <Field topic="fixedEdge" label="Keep edge fixed">
              <select value={feature.fixedEdge ?? "bottom"} onChange={e => {
                const fixedEdge = e.target.value === "top" ? "top" : "bottom";
                edit({ ...feature, fixedEdge }, "Keep " + fixedEdge + " edge fixed");
              }}>
                <option value="bottom">Bottom</option>
                <option value="top">Top</option>
              </select>
            </Field>
            {fit.maxOffset > 0 ? <>
              {numberField("paneOffset", "Vertical offset (mm)", fit.offset,
                n => edit({ ...feature, verticalOffset: round(n) }, "Vertical offset · " + round(n) + " mm"),
                0, fit.maxOffset)}
              <p className="field-note">
                {feature.fixedEdge === "top" ? "Down from the top" : "Up from the bottom"} · {round(fit.maxOffset)} mm maximum.
              </p>
            </> : <p className="field-note">Reduce the pane height to add a vertical offset.</p>}
          </>}
          <p className="field-note">
            Pane spans {round(fit.bottom)}–{round(fit.top)} mm above the print bed.
            {" "}Maximum height {round(fit.maxHeight)} mm.
          </p>
        </>}
        {feature.kind === "window" && numberField("glass", "Glass thickness (mm)", feature.thickness ?? defaultGlassThickness,
          n => edit({ ...feature, thickness: round(n) }, "Glass thickness · " + round(n) + " mm"), 0.3, 3)}
        {side === "front" && <>
          <Field topic="scoopGap" label="Start above finger scoop" className="toggle-row">
            <input type="checkbox" checked={!!feature.aboveScoop}
              onChange={e => edit({ ...feature, aboveScoop: e.target.checked },
                e.target.checked ? "Start above finger scoop" : "Remove scoop clearance")} />
          </Field>
          {feature.aboveScoop && (area.aboveScoop ? <>
            {numberField("scoopGap", "Gap above scoop (mm)", area.bottom - area.scoopTop,
              n => edit({ ...feature, scoopGap: round(n) }, "Scoop gap · " + round(n) + " mm"),
              0, area.maxScoopGap)}
            <p className="field-note">
              Minimum sill height {round(area.bottom)} mm above the print bed.
              The scoop runs across the full width.
            </p>
          </> : <p className="field-note">
            {params.scoop
              ? "Increase the surface offset or box height to fit a window above the scoop."
              : "Enable Finger scoop in the timeline to raise the window."}
          </p>)}
        </>}
        <p className="field-note">{feature.kind === "window"
          ? `Slide the glass in from the top. Cut the glass to ${round(fit.height)} mm tall ${area.stackable ? "to clear the stacking rim" : "for a flush top"}. The guides allow ${glassClearance} mm clearance on each side.`
          : fit.top < area.top
            ? "The wall continues above the pane. Export 3MF to assign transparent filament."
            : "The pane matches the wall thickness with a small bevel on the inside top edge. Export 3MF to assign transparent filament."}</p>
      </>}
    </div>
  );
}
