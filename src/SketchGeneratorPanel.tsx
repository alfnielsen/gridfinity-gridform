import { type Entity, type SketchGenerator } from "./model";
import { generatorNames } from "./sketchGenerators";

type Props = {
  draft: SketchGenerator;
  sources: Entity[];
  error?: string;
  update: (g: SketchGenerator) => void;
  cancel: () => void;
  submit: () => void;
};

export function SketchGeneratorPanel({
  draft: g,
  sources,
  error,
  update,
  cancel,
  submit,
}: Props) {
  const input = (key: string, label: string, value: string) => (
    <label className="number-field">
      {label}
      <input
        type="text"
        spellCheck={false}
        value={value}
        onChange={(ev) => update({ ...g, [key]: ev.target.value })}
      />
    </label>
  );
  const guidesOnly = sources.every(
    (e) => e.projection || (e.kind === "path" && e.segments.length === 1),
  );
  return (
    <form
      className="generator-panel"
      onSubmit={(ev) => {
        ev.preventDefault();
        if (!error) submit();
      }}
    >
      <h3>{generatorNames[g.kind]}</h3>
      <p>
        {sources.length} source{sources.length === 1 ? "" : "s"} · Use numbers
        or formulas.
      </p>
      {g.kind === "offset" ? (
        <>
          {input("distance", "Distance (mm)", g.distance)}
          <p>
            Positive expands a closed shape or moves a line to its left.
            Negative reverses the direction.
          </p>
          {!guidesOnly && (
            <label className="generator-check">
              <input
                type="checkbox"
                checked={g.guide}
                onChange={(ev) => update({ ...g, guide: ev.target.checked })}
              />
              Construction only
            </label>
          )}
          <p>
            {guidesOnly
              ? "Single edges and projected geometry create guides."
              : g.guide
                ? "The original profile remains active."
                : "The offset replaces the original profile for cuts and extrusions."}
          </p>
        </>
      ) : (
        <>
          {input("count", "Count", g.count)}
          {g.kind === "linear" ? (
            <>
              {input("spacing", "Spacing (mm)", g.spacing)}
              {input("angle", "Direction (°)", g.angle)}
              {input("rows", "Rows", g.rows)}
              {input("rowSpacing", "Row pitch (mm)", g.rowSpacing)}
              <p>
                Count includes the original. Rows run perpendicular to the
                direction.
              </p>
            </>
          ) : (
            <>
              {input("sweep", "Sweep (°)", g.sweep)}
              {input("centerX", "Center X (mm)", g.centerX)}
              {input("centerY", "Center Y (mm)", g.centerY)}
              <label className="generator-check">
                <input
                  type="checkbox"
                  checked={g.rotate}
                  onChange={(ev) => update({ ...g, rotate: ev.target.checked })}
                />
                Rotate shapes
              </label>
              <p>
                Count includes the original. Measure offsets from the module center.
                Use a negative sweep for clockwise rotation.
              </p>
            </>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="generator-buttons">
        <button type="button" onClick={cancel}>
          Cancel
        </button>
        <button type="submit" className="action" disabled={!!error}>
          Apply
        </button>
      </div>
    </form>
  );
}
