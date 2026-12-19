import { useEffect, useMemo, useRef, useState } from "react";
import { Scissors, X } from "lucide-react";
import { gridBounds, gridWall } from "./gridFeatures";
import type { Instance } from "./layoutPlacement";
import { footprintLabel, modelSize, round } from "./model";
import { regions, splitPlan, type Cuts } from "./splitGrid";

type Props = {
  items: Instance[];
  base: Instance;
  close: () => void;
  apply: (plan: ReturnType<typeof splitPlan>) => Promise<void>;
};

function initialCuts(items: Instance[], base: Instance): Cuts {
  const { cols, rows } = base.project.presets.grid;
  const options = (["columns", "rows"] as const).flatMap(axis => {
    const n = axis === "columns" ? cols : rows;
    return Array.from({ length: n - 1 }, (_, i) => ({ axis, at: i + 1, n }));
  });
  // Prefer a balanced split across the longer side, avoiding handles.
  options.sort((a, b) => b.n - a.n || Math.abs(a.at - a.n / 2) - Math.abs(b.at - b.n / 2));
  for (const { axis, at } of options) {
    const cuts = { columns: [], rows: [], [axis]: [at] };
    try {
      splitPlan(items, base, regions(base.project.presets.grid, cuts));
      return cuts;
    } catch { /* Try the next boundary. */ }
  }
  const first = options[0];
  return first ? { columns: [], rows: [], [first.axis]: [first.at] } : { columns: [], rows: [] };
}

export function SplitGridDialog({ items, base, apply, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const p = base.project.presets.grid;
  const [cuts, setCuts] = useState<Cuts>(() => initialCuts(items, base));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { dialog.current!.showModal(); }, []);
  const { pieces, plan, warning } = useMemo(() => {
    const pieces = regions(p, cuts);
    try { return { pieces, plan: splitPlan(items, base, pieces) }; }
    catch (e) { return { pieces, warning: (e as Error).message }; }
  }, [items, base, p, cuts]);
  const counts = new Map<string, number>();
  for (const part of plan?.parts ?? []) {
    const grid = part.project.presets.grid;
    const { width, depth } = gridBounds(grid);
    const size = grid.cols + " × " + grid.rows + " · " + round(width) + " × " + round(depth) + " mm";
    counts.set(size, (counts.get(size) ?? 0) + 1);
  }
  function controls(axis: keyof Cuts, n: number, label: string) {
    if (n <= 1) return null;
    return <div className="split-axis" role="group" aria-label={"Split after " + label}>
      <strong>After {label}</strong>
      <div>
        {Array.from({ length: n - 1 }, (_, i) => {
          const at = i + 1;
          const active = cuts[axis].includes(at);
          return <button key={at} aria-label={"Split after " + label + " " + at}
            aria-pressed={active} onClick={() => {
              setError("");
              setCuts({ ...cuts, [axis]: active ? cuts[axis].filter(v => v !== at) : [...cuts[axis], at] });
            }}>{at}</button>;
        })}
      </div>
    </div>;
  }
  async function submit() {
    if (!plan || busy) return;
    setBusy(true);
    try { await apply(plan); }
    catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  const hasExtras = gridWall(p) || p.gridFeatures?.some(f => f.kind === "handle" && !f.suppressed);
  return <dialog className="small-dialog split-dialog" ref={dialog} aria-labelledby="split-title"
    onCancel={e => { e.preventDefault(); if (!busy) close(); }}>
    <header>
      <h2 id="split-title">Split base grid</h2>
      <button aria-label="Close split dialog" disabled={busy} onClick={close}><X size={18}/></button>
    </header>
    <div className="split-source"><strong>{base.name}</strong>
      <span>{p.cols} × {p.rows} cells · {footprintLabel(modelSize(base.bounds))}</span>
    </div>
    <div className="split-preview" aria-label="Split preview" role="img">
      <svg viewBox={`0 0 ${p.cols * 40} ${p.rows * 40}`} style={{ width: p.cols * 60 }}>
        {pieces.map(({ col, row, cols, rows }, i) => {
          const x = col * 40, y = (p.rows - row - rows) * 40;
          return <g key={i}>
            <rect x={x + 2} y={y + 2} width={cols * 40 - 4} height={rows * 40 - 4}
              rx="4" fill="#617d79" stroke="#304f48" strokeWidth="1.5"/>
            {Array.from({ length: cols * rows }, (_, cell) =>
              <rect key={cell} x={x + (cell % cols) * 40 + 6} y={y + Math.floor(cell / cols) * 40 + 6}
                width="28" height="28" fill="#edf2eb" rx="4"/>)}
          </g>;
        })}
        {cuts.columns.map(c => <path key={"c" + c} d={`M${c * 40} 0v${p.rows * 40}`}/>)}
        {cuts.rows.map(r => <path key={"r" + r} d={`M0 ${(p.rows - r) * 40}h${p.cols * 40}`}/>)}
      </svg>
    </div>
    <p>{base.rotation ? "Cuts use the grid’s original orientation." : "Choose cuts between cells."} Count columns from the left and rows from the front (bottom).</p>
    <div inert={busy}>
      {controls("columns", p.cols, "column")}
      {controls("rows", p.rows, "row")}
    </div>
    <div className="split-result" aria-live="polite">
      {plan && <>
        <strong>{pieces.length} base grids</strong>
        {[...counts].map(([size, n]) => <div key={size}><span>{size}</span><b>× {n}</b></div>)}
        {hasExtras && <p>Sizes exclude projecting walls and handles.</p>}
        {!!base.project.parameters?.grid?.length && <p>Linked dimensions become fixed values on the new grids.</p>}
        {p.gridFeatures?.some(f => f.kind === "feet" && f.placement === "corners" && !f.suppressed) &&
          <p>Each piece gets its own corner feet.</p>}
      </>}
      {(error || warning) && <p role="alert">{error || warning}</p>}
    </div>
    <div className="dialog-actions">
      <button className="secondary" disabled={busy} onClick={close}>Cancel</button>
      <button className="action" disabled={busy || !plan} onClick={submit}>
        <Scissors size={15}/>{busy ? "Building grids…" : "Split grid"}
      </button>
    </div>
  </dialog>;
}
