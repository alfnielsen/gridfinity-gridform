import { Field, Help } from "./help/Field";
import type { Chain } from "./finishEdges";
import { useEffect, useState } from "react";
import {
  Move3D,
  Radius,
  CornerDownRight,
  Ruler,
  Slice,
  Grid3X3,
  Variable,
  Trash2,
  Plus,
} from "lucide-react";
import {
  round,
  stepsFor,
  uid,
  type EdgeRef,
  type ModelMesh,
  type Project,
  type Pattern,
  type ModelVariable,
  type PushPull,
  type Vec,
} from "./model";
import { numberField } from "./numberField";
import {
  probeAngle,
  subtract,
  type Section,
  type Probe,
} from "./modelInspection";
import { dimensionsFor, evaluateTable } from "./modelParameters";
import type { TimelineItem } from "./FeatureTimeline";

export const tools = {
  push: ["Push/Pull", Move3D],
  fillet: ["Fillet", Radius],
  chamfer: ["Chamfer", CornerDownRight],
  pattern: ["Feature pattern", Grid3X3],
  measure: ["Measure", Ruler],
  section: ["Section view", Slice],
  variables: ["Parameters", Variable],
} as const;
export type Tool = keyof typeof tools;
export type Panel = "measure" | "section" | "variables" | "fillet" | "chamfer";

const chainHints = {
  off: "Pick individual edges.",
  tangent: "Follow smooth joins until a sharp corner.",
  loop: "Follow one boundary of the face under the pointer.",
};

type FinishSizeProps = {
  label: string;
  input: string;
  setInput: (value: string) => void;
  locked: boolean;
  onBlur?: () => void;
};

export function FinishSizeField({ label, input, setInput, locked, onBlur }: FinishSizeProps) {
  return (
    <Field topic={label === "Radius" ? "fillet" : "chamfer"} label={label + " (mm)"}>
      <input type="number" step="0.05" min="0.05" value={input} readOnly={locked}
        title={locked ? "Edit this value in Parameters" : undefined}
        onChange={e => setInput(e.currentTarget.value)}
        onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}
        onBlur={onBlur} />
    </Field>
  );
}

export function EdgePanel({
  chain, setChain, selected, change, label, input, setInput, locked, disabled, apply, cancel,
}: FinishSizeProps & {
  chain: Chain;
  setChain: (mode: Chain) => void;
  selected: EdgeRef[];
  change: (edges: EdgeRef[]) => void;
  disabled: boolean;
  apply: () => void;
  cancel: () => void;
}) {
  return (
    <>
      <FinishSizeField label={label} input={input} setInput={setInput} locked={locked} />
      {locked ? <p className="field-note">Edit this value in Parameters.</p> :
        <input className="slice-range finish-range" type="range" min="0.05" max="5" step="0.05"
          aria-label={"Adjust " + label.toLowerCase()} value={Number(input)}
          onChange={e => setInput(e.currentTarget.value)} />}
      {Number(input) < 0.05 && <p className="field-note grid-warning">Enter at least 0.05 mm.</p>}
      <h3>Chain</h3>
      <h4>Chain <Help topic="chain" /></h4>
      <div className="segmented" role="group" aria-label="Chain">
        {(["off", "tangent", "loop"] as const).map(mode => (
          <button key={mode} aria-pressed={chain === mode}
            className={chain === mode ? "selected" : ""}
            onClick={() => setChain(mode)}>
            {mode[0].toUpperCase() + mode.slice(1)}
          </button>
        ))}
      </div>
      <p className="field-note">{chainHints[chain]} Click again to deselect.</p>
      <div className="section-title edge-count">
        <strong aria-live="polite">{selected.length} {selected.length === 1 ? "edge" : "edges"} selected</strong>
        <button className="secondary" disabled={!selected.length} onClick={() => change([])}>Clear</button>
      </div>
      {!!selected.length && (
        <div className="edge-list">
          {selected.map(edge => (
            <div key={edge.index}>
              <span>Edge {edge.index + 1}</span>
              <span>{edge.length != null && round(edge.length) + " mm"}</span>
              <button aria-label={"Deselect edge " + (edge.index + 1)}
                onClick={() => change(selected.filter(e => e.index !== edge.index))}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="edge-actions">
        <button className="secondary" onClick={cancel}>Cancel</button>
        <button className="action" disabled={disabled} onClick={apply}>Apply feature</button>
      </div>
    </>
  );
}

export function ModelTools({
  active,
  choose,
  disabled,
  canPattern,
  library = false,
}: {
  active?: Tool;
  choose: (t: Tool) => void;
  disabled: boolean;
  canPattern: boolean;
  library?: boolean;
}) {
  return (
    <div
      className={library ? "model-library" : "model-tools"}
      role="toolbar"
      aria-label={library ? "Solid operations" : "Model tools"}
    >
      {(Object.keys(tools) as Tool[]).map((t) => {
        if (
          library &&
          (t === "measure" || t === "section" || t === "variables")
        )
          return null;
        const [name, Icon] = tools[t];
        const switchFinish = (active === "fillet" || active === "chamfer") &&
          (t === "fillet" || t === "chamfer") && active !== t;
        return (
          <button
            key={t}
            aria-label={library ? "Add " + name.toLowerCase() : name}
            aria-pressed={active === t}
            disabled={(disabled && !switchFinish) || (t === "pattern" && !canPattern)}
            title={
              t === "pattern" && !canPattern
                ? "Add a cut, extrusion, face edit or edge finish first"
                : name
            }
            onClick={() => choose(t)}
          >
            <Icon size={17} />
            {library && name}
          </button>
        );
      })}
    </div>
  );
}
const axes = ["X", "Y", "Z"];
function Axes({
  axis,
  onChange,
}: {
  axis: Section["axis"];
  onChange: (n: Section["axis"]) => void;
}) {
  return (
    <div className="segmented" role="group" aria-label="Axis">
      {axes.map((name, i) => (
        <button
          key={name}
          aria-pressed={axis === i}
          className={axis === i ? "selected" : ""}
          onClick={() => onChange(i as Section["axis"])}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
export function SectionPanel({
  value,
  mesh,
  change,
}: {
  value: Section;
  mesh: ModelMesh;
  change: (v: Section) => void;
}) {
  const [lo, hi] = mesh.bounds,
    a = value.axis;
  return (
    <>
      <p className="field-note">
        Move the cutting plane to inspect the interior. Exports keep the
        complete solid.
      </p>
      <h4>Section axis <Help topic="sectionAxis" /></h4>
      <Axes
        axis={a}
        onChange={(axis) =>
          change({ ...value, axis, position: round((lo[axis] + hi[axis]) / 2) })
        }
      />
      {numberField(
        "section",
        axes[a] + " plane (mm)",
        value.position,
        (n) => change({ ...value, position: n }),
        lo[a],
        hi[a],
      )}
      <input
        className="slice-range"
        type="range"
        min={lo[a]}
        max={hi[a]}
        step={0.01}
        aria-label="Section position"
        value={value.position}
        onChange={(e) => change({ ...value, position: e.target.valueAsNumber })}
      />
      <div className="section-ends">
        <span>{round(lo[a])} mm</span>
        <span>{round(hi[a])} mm</span>
      </div>
      <div className="finish-tools">
        <button
          onClick={() =>
            change({ ...value, position: round((lo[a] + hi[a]) / 2) })
          }
        >
          Center
        </button>
        <button onClick={() => change({ ...value, reverse: !value.reverse })}>
          Flip direction
        </button>
      </div>
    </>
  );
}

export function MeasurePanel({
  probes,
  edge,
  select,
  clear,
  doc,
}: {
  probes: Probe[];
  edge: boolean;
  select: (edge: boolean) => void;
  clear: () => void;
  doc: Project;
}) {
  const [a, b] = probes;
  const [gap, setGap] = useState<number | string>("Calculating…");
  const delta = a && b && subtract(b.point, a.point);
  const angle = a && b && probeAngle(a, b);
  useEffect(() => {
    if (!a || !b) return;
    const worker = new Worker(new URL("./kernel.worker.ts", import.meta.url), {
      type: "module",
    });
    setGap("Calculating…");
    worker.onmessage = ({ data }) => {
      setGap(Number.isFinite(data.distance) ? data.distance : "Unavailable");
      worker.terminate();
    };
    worker.onerror = () => {
      setGap("Unavailable");
      worker.terminate();
    };
    worker.postMessage({ project: doc, action: "measure", pair: [a, b] });
    return () => worker.terminate();
  }, [doc, a, b]);
  return (
    <>
      <p className="field-note">
        Pick two locations to compare them. Switch between faces and edges at
        any time. A third pick starts a new measurement.
      </p>
      <h4>Measure <Help topic="probes" /></h4>
      <div className="segmented">
        {["Faces", "Edges"].map((label, i) => (
          <button
            key={label}
            className={edge === !!i ? "selected" : ""}
            onClick={() => select(!!i)}
          >
            {label}
          </button>
        ))}
      </div>
      <dl className="measure-list">
        {delta && (
          <>
            <dt>Picked distance</dt>
            <dd>{round(Math.hypot(...delta))} mm</dd>
            <dt>Minimum clearance</dt>
            <dd>{typeof gap === "number" ? round(gap) + " mm" : gap}</dd>
            {angle !== undefined && (
              <>
                <dt>Acute angle</dt>
                <dd>{round(angle)}°</dd>
              </>
            )}
            {axes.map((axis, i) => (
              <div key={axis}>
                <dt>Δ{axis}</dt>
                <dd>{round(delta[i])} mm</dd>
              </div>
            ))}
          </>
        )}
      </dl>
      {probes.map((p, i) => (
        <div className="measure-point" key={i}>
          <strong>
            {i ? "B" : "A"} · {p.kind} {p.index + 1} · {p.type.toLowerCase()}
          </strong>
          <p>{p.point.map(round).join(", ")} mm</p>
          {p.length !== undefined && <p>Length {round(p.length)} mm</p>}
          {p.radius !== undefined && (
            <p>
              Radius {round(p.radius)} mm · Ø {round(2 * p.radius)} mm
            </p>
          )}
        </div>
      ))}
      {a && (
        <button className="secondary" onClick={clear}>
          Clear measurement
        </button>
      )}
    </>
  );
}

export function patternSources(doc: Project) {
  return stepsFor(doc).filter(
    (s) =>
      !s.suppressed &&
      s.kind !== "sketch" &&
      s.kind !== "pattern" &&
      !(
        "sketch" in s &&
        stepsFor(doc).find((a) => a.id === s.sketch)?.suppressed
      ),
  );
}
export function newPattern(doc: Project, active: string): Pattern | undefined {
  const candidates = patternSources(doc);
  const source = candidates.find((s) => s.id === active) ?? candidates.at(-1);
  if (!source) return;
  return {
    id: uid(),
    kind: "pattern",
    source: source.id,
    axis: 0,
    layout: "linear",
    count: 2,
    spacing: 15,
    center: [0, 0, 0],
    sweep: 360,
  };
}

export function SolidFields({
  value: f,
  items,
  edit,
  locked,
}: {
  locked: string[];
  value: PushPull | Pattern;
  items: TimelineItem[];
  edit: (f: PushPull | Pattern, label: string) => void;
}) {
  if (f.kind === "push")
    return (
      <>
        <p className="field-note">
          Pull outward with a positive distance or push inward with a negative
          distance. Drag the arrow or enter an exact value.
        </p>
        {numberField(
          "distance",
          "Signed distance (mm)",
          f.distance,
          (distance) =>
            edit({ ...f, distance: round(distance) }, "Face distance"),
          -1000,
          1000,
          locked.includes("Distance"),
        )}
        <Field topic="increment" label="Drag increment">
          <select
            aria-label="Drag increment"
            value={f.snap ?? 0}
            onChange={(e) =>
              edit({ ...f, snap: Number(e.target.value) }, "Drag increment")
            }
          >
            {[0, 0.5, 1, 7, 42].map((n) => (
              <option key={n} value={n}>
                {n ? n + " mm" : "Free"}
              </option>
            ))}
          </select>
        </Field>
        <Field topic="snapFaces" label="Snap to parallel faces" className="grid-check">
          <input
            type="checkbox"
            checked={f.snapFaces !== false}
            onChange={(e) =>
              edit({ ...f, snapFaces: e.target.checked }, "Face snapping")
            }
          />
        </Field>
        <p className="field-note">Hold Shift to bypass snapping.</p>
      </>
    );
  const prior = items
    .slice(
      0,
      items.findIndex((i) => i.id === f.id),
    )
    .filter(
      (i) => i.step && i.step.kind !== "pattern" && i.step.kind !== "sketch",
    );
  const update = (delta: Partial<Pattern>) =>
    edit({ ...f, ...delta }, "Edit pattern");
  return (
    <>
      <Field topic="sourceFeature" label="Source feature">
        <select
          aria-label="Source feature"
          value={f.source}
          onChange={(e) => update({ source: e.target.value })}
        >
          {prior.map((i) => (
            <option key={i.id} value={i.id} disabled={i.suppressed}>
              {i.title}
            </option>
          ))}
        </select>
      </Field>
      <Field topic="layout" label="Pattern type">
        <select
          aria-label="Pattern type"
          value={f.layout}
          onChange={(e) => {
            const layout = e.target.value as Pattern["layout"];
            update({ layout, axis: layout === "circular" ? 2 : 0 });
          }}
        >
          <option value="linear">Linear</option>
          <option value="circular">Circular</option>
          <option value="mirror">Mirror</option>
        </select>
      </Field>
      <h4>
        {f.layout === "mirror"
          ? "Plane normal"
          : f.layout === "linear"
            ? "Direction"
            : "Rotation axis"}{" "}
        <Help topic={f.layout === "mirror" ? "normal" : f.layout === "linear" ? "axis" : "rotationAxis"} />
      </h4>
      <Axes axis={f.axis} onChange={(axis) => update({ axis })} />
      {f.layout !== "mirror" &&
        numberField(
          "count",
          "Count incl. source",
          f.count,
          (n) => update({ count: Math.round(n) }),
          2,
          64,
          locked.includes("Count"),
        )}
      {f.layout === "linear" &&
        numberField(
          "spacing",
          "Spacing (mm)",
          f.spacing,
          (n) => update({ spacing: round(n) }),
          -1000,
          1000,
          locked.includes("Spacing"),
        )}
      {f.layout === "circular" &&
        numberField(
          "sweep",
          "Sweep (°)",
          f.sweep,
          (n) => update({ sweep: round(n) }),
          -360,
          360,
          locked.includes("Sweep"),
        )}
      {f.layout !== "linear" &&
        axes.map(
          (axis, i) =>
            (f.layout === "mirror" ? i === f.axis : i !== f.axis) &&
            numberField(
              f.layout === "mirror" ? "plane" : "center",
              (f.layout === "mirror" ? "Plane " : "Center ") + axis + " (mm)",
              f.center[i],
              (n) => {
                const center: Vec = [...f.center];
                center[i] = round(n);
                update({ center });
              },
              -1000,
              1000,
              f.layout === "mirror" && locked.includes("Plane"),
            ),
        )}
      <p className="field-note">
        Each copy must change the solid and leave it connected. Editing the
        source updates every copy.
      </p>
    </>
  );
}

export function ParameterPanel({
  doc,
  items,
  apply,
}: {
  doc: Project;
  items: TimelineItem[];
  apply: (v: Project) => void;
}) {
  const [rows, setRows] = useState<ModelVariable[]>(
    () => doc.parameters?.[doc.mode] ?? [],
  );
  function addVariable() {
    let i = 1;
    while (rows.some((r) => r.name === "v" + i)) i++;
    setRows([...rows, { name: "v" + i, expression: "1" }]);
  }
  const options = items.flatMap((item) =>
    dimensionsFor(doc, item.id).map((d) => ({
      id: item.id,
      label: d.label,
      text: item.title + " · " + d.label + " (" + d.unit + ")",
    })),
  );
  let result: ReturnType<typeof evaluateTable> | undefined,
    error = "";
  try {
    result = evaluateTable(doc, rows);
  } catch (e) {
    error = (e as Error).message;
  }
  return (
    <>
      <p className="field-note">
        Name a value, then use it in another formula or link it to a dimension.
        For example, set <b>gap</b> to 2 and <b>pitch</b> to gridPitch - gap.
      </p>
      <p className="field-note">
        Available names include gridPitch, binWidth, binDepth and binHeight.
        Linked dimensions follow their formulas. <Help topic="parameters" />
      </p>
      {rows.map((row, i) => {
        const change = (delta: Partial<ModelVariable>) =>
          setRows(rows.map((v, j) => (i === j ? { ...v, ...delta } : v)));
        const selected = options.findIndex(
          (o) => o.id === row.target?.id && o.label === row.target?.label,
        );
        return (
          <div key={i} className="variable-row">
            <div>
              <input
                aria-label={"Name " + (i + 1)}
                value={row.name}
                placeholder="Name"
                onChange={(e) => change({ name: e.target.value.trim() })}
              />
              <output>
                {result ? round(result.values.get(row.name)!) : "—"}
              </output>
              <button
                title="Remove variable"
                aria-label={"Remove variable " + (i + 1)}
                onClick={() => setRows(rows.filter((_, j) => j !== i))}
              >
                <Trash2 size={15} />
              </button>
            </div>
            <input
              aria-label={"Expression " + (i + 1)}
              placeholder="Expression"
              value={row.expression}
              onChange={(e) => change({ expression: e.target.value })}
            />
            <select
              aria-label={"Drive dimension " + (i + 1)}
              value={selected < 0 && row.target ? -2 : selected}
              onChange={(e) => {
                const o = options[Number(e.target.value)];
                change({
                  target: o ? { id: o.id, label: o.label } : undefined,
                });
              }}
            >
              <option value={-1}>Variable only</option>
              {selected < 0 && row.target && (
                <option value={-2}>Inactive · {row.target.label}</option>
              )}
              {options.map((o, j) => (
                <option key={j} value={j}>
                  {o.text}
                </option>
              ))}
            </select>
          </div>
        );
      })}
      {error && (
        <p role="alert" className="field-note grid-warning">
          {error}
        </p>
      )}
      <div className="feature-actions">
        <button className="secondary" onClick={addVariable}>
          <Plus size={14} />
          Variable
        </button>
        <button
          disabled={!result}
          className="action push"
          onClick={() => result && apply(result.doc)}
        >
          Apply parameters
        </button>
      </div>
    </>
  );
}
