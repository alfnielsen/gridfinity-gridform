import { Field, type Topic } from "./help/Field";
import { useRef, useState } from "react";
import { Boxes, ChevronRight, Copy, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { initialProject, round, type ModelMesh, type ModelPart, type PartStock, type Project, type OpeningPattern } from "./model";
import { allBodies, newPart, stockBody } from "./modelParts";
import { stockNames, stockError } from "./partStock";
import { typeNames } from "./ModuleButtons";
import { numberField } from "./numberField";
import "./parts.css";

const defaults: PartStock[] = [
  { kind: "plate", width: 80, depth: 40, height: 3, radius: 2, openings: [] },
  { kind: "tray", width: 80, depth: 60, height: 20, radius: 5, wall: 2, openings: [] },
  { kind: "cup", diameter: 40, height: 35, wall: 2 },
  { kind: "collar", diameter: 40, height: 25, bore: 32 },
  { kind: "axle", length: 100, diameter: 12, flat: 2 },
  { kind: "carousel", diameter: 116, height: 65, wall: 2, bore: 11, hub: 17, hubHeight: 34, shelf: 31 },
];

const choices = [
  ...defaults.map(stock => ({ name: stockNames[stock.kind], body: stockBody(stock) })),
  ...(["grid", "box", "custom"] as const).map(mode => ({ name: typeNames[mode], body: { ...initialProject(), mode } })),
];

type Props = {
  project: Project;
  selected: string | null;
  select: (id: string | null) => void;
  disabled: boolean;
  onImportPart: (file: File) => void;
  change: (parts: ModelPart[], label: string) => void;
};

export function PartControls({ project, selected, select, disabled, change, onImportPart }: Props) {
  const parts = project.parts ?? [];
  const bodies = allBodies(project);
  const index = bodies.findIndex(p => p.id === selected);
  const current = bodies[index];
  const file = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [choice, setChoice] = useState(0);
  const conflict = bodies.some(p => (adding || p.id !== selected) && p.name.toLowerCase() === name.trim().toLowerCase());

  function unique(base: string) {
    let candidate = base;
    for (let i = 2; bodies.some(p => p.name.toLowerCase() === candidate.toLowerCase()); i++)
      candidate = base + " " + i;
    return candidate;
  }
  function show(add: boolean) {
    setAdding(add);
    setChoice(0);
    setName(add ? unique(choices[0].name) : current.name);
    dialog.current!.showModal();
  }
  function append(part: ModelPart) {
    change([...parts, part], "Add " + part.name);
    select(part.id);
  }

  return <>
    <div className="part-bar">
      <Boxes size={16} />
      {parts.length ? (
        <select aria-label="Active part" value={index} disabled={disabled}
          onChange={event => select(bodies[Number(event.target.value)]?.id ?? null)}>
          <option value={-1}>All parts ({bodies.length})</option>
          {bodies.map((p, i) => <option key={p.id} value={i}>{p.name}</option>)}
        </select>
      ) : <span>Main body</span>}
      {current && <button title="Manage part" aria-label="Manage part" disabled={disabled}
        onClick={() => show(false)}><Pencil size={15} /></button>}
      <button title="Add part" aria-label="Add part" disabled={disabled} onClick={() => show(true)}>
        <Plus size={16} />{!parts.length && "Add part"}
      </button>
    </div>
    <dialog ref={dialog} className="small-dialog save-as-dialog part-dialog" aria-labelledby="part-title"
      onKeyDown={event => event.stopPropagation()}>
      <form onSubmit={event => {
        event.preventDefault();
        if (!name.trim() || conflict) return;
        dialog.current!.close();
        if (adding) append(newPart(name.trim(), choices[choice].body));
        else change(parts.map(p => p.id === selected ? { ...p, name: name.trim() } : p), "Rename part");
      }}>
        <header><h2 id="part-title">{adding ? "Add part" : current?.name}</h2></header>
        {adding && <>
          <button type="button" className="secondary import-part" onClick={() => file.current?.click()}>
            <Upload size={15} />Import STEP, STL or 3MF
          </button>
          <input ref={file} type="file" hidden accept=".step,.stp,.stl,.3mf" onChange={e => {
            const selected = e.target.files?.[0];
            e.target.value = "";
            if (!selected) return;
            dialog.current!.close();
            onImportPart(selected);
          }} />
        </>}
        {adding && <Field label="Starting shape" topic="startingShape" className="part-shape">
          <select value={choice} onChange={e => {
            const next = Number(e.target.value);
            if (name === unique(choices[choice].name)) setName(unique(choices[next].name));
            setChoice(next);
          }}>
            {choices.map(({ name }, i) => <option key={name} value={i}>{name}</option>)}
          </select>
        </Field>}
        {(adding || index > 0) && <label>Part name
          <input required value={name} onChange={e => setName(e.target.value)} />
        </label>}
        {conflict && <p role="alert">Choose a different part name.</p>}
        {!adding && current && <div className="part-options">
          <button type="button" className="secondary" onClick={() => {
            dialog.current!.close();
            append(newPart(unique(current.name + " copy"), current.body));
          }}><Copy size={15} />Duplicate part</button>
          {index > 0 && <button type="button" className="secondary" onClick={() => {
            if (!confirm("Remove “" + current.name + "” from this model?")) return;
            dialog.current!.close();
            change(parts.filter(p => p.id !== selected), "Remove " + current.name);
            select("");
          }}><Trash2 size={15} />Remove part</button>}
        </div>}
        <div className="dialog-actions">
          <button type="button" className="secondary" onClick={() => dialog.current!.close()}>Cancel</button>
          {(adding || index > 0) && <button className="action" disabled={conflict || !name.trim()}>
            {adding ? "Add part" : "Save name"}
          </button>}
        </div>
      </form>
    </dialog>
  </>;
}

export function PartsOverview({ project, select, layout, disabled }: Pick<Props, "project" | "select" | "disabled"> & {
  layout?: ModelMesh["layout"];
}) {
  return <div className="inspector-scroll part-overview">
    <h3>Choose a part to edit</h3>
    {allBodies(project).map(({ id, body, name }, index) => (
      <button key={id} disabled={disabled} onClick={() => select(id)}>
        <b>{index + 1}</b>
        <span>{name}<small>{layout?.[index] ? layout[index].size.map(round).join(" × ") + " mm" :
          body.stock?.kind === "imported" ? body.stock.format.toUpperCase() : body.stock ? "Accessory" : typeNames[body.mode]}</small></span>
        <ChevronRight size={16} />
      </button>
    ))}
    {project.partNotes && <><h3>Original fitting notes</h3><p>{project.partNotes}</p></>}
    <p>Each part has independent dimensions. Check the fit after resizing.</p>
  </div>;
}

export function StockFields({ stock, change }: { stock: PartStock; change: (next: PartStock, label: string) => void }) {
  const [error, setError] = useState("");
  function apply(next: PartStock, label: string) {
    const message = stockError(next);
    setError(message);
    if (!message) change(next, label);
  }
  const labels = {
    width: "Width", depth: "Depth", height: "Height", radius: "Corner radius", length: "Length",
    diameter: "Diameter", wall: "Wall & floor", bore: "Bore diameter", flat: "Flat depth",
    hub: "Hub diameter", hubHeight: "Hub height", shelf: "Shelf height",
  } satisfies Partial<Record<Topic, string>>;
  return <div className="panel-section stock-fields">
    <div className="section-title"><h3>Part dimensions</h3><span className="unit-chip">mm</span></div>
    {Object.entries(stock).map(([key, value]) => {
      if (typeof value !== "number" || !(key in labels)) return null;
      const dimension = key as keyof typeof labels;
      const label = labels[dimension];
      return numberField(dimension === "depth" ? "stockDepth" : dimension, label, value,
        n => apply({ ...stock, [key]: n }, label + " · " + n + " mm"),
        key === "radius" || key === "flat" ? 0 : 0.05);
    })}
    {"openings" in stock && stock.openings.map((o, i) => {
      const circle = o.width === o.depth && o.radius === o.width / 2;
      function edit(delta: Partial<OpeningPattern>) {
        if ("openings" in stock) apply({ ...stock, openings: stock.openings.map((item, j) =>
          i === j ? { ...item, ...delta } : item) }, "Edit openings");
      }
      return <fieldset key={i}>
        <legend>Openings {i + 1}</legend>
        {circle ? numberField("openingDiameter", "Hole diameter", o.width, d => edit({ width: d, depth: d, radius: d / 2 }), .1) : <>
          {numberField("slotWidth", "Slot width", o.width, width => edit({ width }), .1)}
          {numberField("slotDepth", "Slot depth", o.depth, depth => edit({ depth }), .1)}
          {numberField("slotRadius", "Slot radius", o.radius, radius => edit({ radius }), 0)}
        </>}
        {numberField("openingColumns", "Columns", o.columns, n => edit({ columns: Math.round(n) }), 1, 64)}
        {numberField("openingRows", "Rows", o.rows, n => edit({ rows: Math.round(n) }), 1, 64)}
        {numberField("columnPitch", "Column pitch", o.pitch, pitch => edit({ pitch }), .1)}
        {numberField("rowPitch", "Row pitch", o.rowPitch, rowPitch => edit({ rowPitch }), .1)}
        {numberField("openingY", "Y offset", o.y, y => edit({ y }))}
        <button className="secondary" onClick={() => apply({ ...stock,
          openings: stock.openings.filter((_, j) => i !== j) }, "Remove openings")}>Remove openings</button>
      </fieldset>;
    })}
    {error && <p className="field-note grid-warning" role="alert">{error}</p>}
  </div>;
}
