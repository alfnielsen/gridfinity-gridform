import { useEffect, useMemo, useState } from "react";
import type { ImportedStock, ModelMesh, Project, Vec } from "./model";
import type { Combine } from "./combineParts";
import { mainBody } from "./modelParts";
import { evaluateTable } from "./modelParameters";

// Render the main body as a translucent reference only. Keep its geometry
// out of picking, the part's dimensions and every export.
export function useReference(project: Project, enabled: boolean, mesh: ModelMesh | null) {
  const [reference, setReference] = useState<ModelMesh>();
  const [error, setError] = useState("");
  useEffect(() => {
    setReference(undefined);
    setError("");
    if (!enabled) return;
    const worker = new Worker(new URL("./kernel.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => {
      if (data.mesh) setReference(data.mesh);
      else setError(data.error || "Cannot display the main body.");
      worker.terminate();
    };
    worker.onerror = () => { setError("Cannot display the main body."); worker.terminate(); };
    try {
      const main = mainBody(project);
      const rows = main.parameters?.[main.mode];
      worker.postMessage({ action: "inspect", project: rows?.length ? evaluateTable(main, rows).doc : main });
    } catch (e) {
      worker.terminate();
      setError((e as Error).message);
    }
    return () => worker.terminate();
    // Only the active part changes while placement fields are open.
  }, [enabled, project.presets, project.steps, project.mode, project.moduleSteps, project.parameters, project.stock]);
  const view = useMemo(() => {
    if (!enabled || !reference || !mesh) return mesh;
    const bounds = mesh.bounds.map((side, j) => side.map((n, i) =>
      (j ? Math.max : Math.min)(n, reference.bounds[j][i]))) as [Vec, Vec];
    return { ...mesh, bounds, panes: [...mesh.panes ?? [], reference] };
  }, [mesh, reference, enabled]);
  return { view, error };
}

type Props = {
  stock: ImportedStock;
  bounds?: ModelMesh["bounds"];
  change: (next: ImportedStock, label: string) => void;
  reference: boolean;
  toggle: (show: boolean) => void;
  error: string;
  combine: (action: Combine) => void;
};

export function ImportedFields({ stock, bounds, change, reference, toggle, error, combine }: Props) {
  function field(label: string, value: number, commit: (value: number) => void, positive = false) {
    return <label key={label}>{label}
      <input type="number" step="any" key={value} defaultValue={value}
        onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}
        onBlur={e => {
          const n = e.currentTarget.valueAsNumber;
          e.currentTarget.value = String(value);
          if (Number.isFinite(n) && (!positive || n > 0) && n !== value) commit(n);
        }} />
    </label>;
  }
  function vector(key: "position" | "rotation", label: string) {
    return <fieldset><legend>{label}</legend>
      <div>{["X", "Y", "Z"].map((axis, i) => field(axis, stock[key][i], n => {
        const next: Vec = [...stock[key]];
        next[i] = n;
        change({ ...stock, [key]: next }, label + " · " + axis + " " + n);
      }))}</div>
    </fieldset>;
  }
  return <div className="panel-section imported-fields">
    <div className="section-title"><h3>Placement</h3>
      <span className="unit-chip">{stock.format === "step" ? "STEP solid" : stock.format.toUpperCase() + " mesh"}</span>
    </div>
    {vector("position", "Position (mm)")}
    {vector("rotation", "Rotation (°)")}
    {field("Scale", stock.scale, scale => change({ ...stock, scale }, "Scale × " + scale), true)}
    <div className="placement-actions">
      <button className="secondary" disabled={!bounds} onClick={() => {
        if (!bounds) return;
        const [lo, hi] = bounds;
        const position = stock.position.map((n, i) =>
          Number((n - (i === 2 ? lo[i] : (lo[i]+hi[i])/2)).toFixed(6))) as Vec;
        change({ ...stock, position }, "Center on bed");
      }}>Center on bed</button>
      <button className="secondary" onClick={() => change({ ...stock, position: [0,0,0],
        rotation: [0,0,0], scale: 1 }, "Reset placement")}>Reset</button>
    </div>
    <p className="field-note">Scale and rotate around the file origin, then offset in mm.</p>
    <label className="show-reference"><input type="checkbox" checked={reference}
      onChange={e => toggle(e.target.checked)} />Show main body</label>
    {error && <p role="alert" className="field-note grid-warning">{error}</p>}
    <div className="placement-actions">
      <button className="secondary" disabled={!bounds} onClick={() => combine("subtract")}>Subtract</button>
      <button className="secondary" disabled={!bounds} onClick={() => combine("join")}>Join</button>
    </div>
    <p className="field-note">Create a new {stock.format === "step" ? "solid" : "mesh"} from the main body and this part. Both originals stay in the model.</p>
  </div>;
}
