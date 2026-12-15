import { Help } from "./help/Field";
import { useEffect, useRef, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import {
  round,
  type Mode,
  type Params,
  type Relation,
  type SketchVariable,
} from "./model";
import {
  binParameters,
  dimensionInput,
  dimensionText,
  resolveParameters,
} from "./sketchParameters";

type Props = {
  params: Params;
  mode: Mode;
  variables: SketchVariable[];
  relations: Relation[];
  label: (r: Relation, i: number) => string;
  target: string;
  error?: string;
  onClose: () => void;
  onApply: (v: SketchVariable[], rules: Relation[]) => void;
};

export function SketchParametersDialog({
  params,
  mode,
  variables,
  relations,
  label,
  target,
  error,
  onClose,
  onApply,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [vars, setVars] = useState(variables);
  const [edits, setEdits] = useState(new Map<string, SketchVariable>());
  const [submitted, setSubmitted] = useState(false);
  const [focus, setFocus] = useState(target);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useEffect(() => {
    if (focus) {
      const field = Array.from(ref.current!.querySelectorAll("input")).find(
        (e) => e.dataset.focus === focus,
      );
      field?.focus();
      field?.select();
      setFocus("");
    }
  }, [focus]);
  const clean = vars.map((v) => ({
    name: v.name.trim(),
    expression: v.expression.trim(),
  }));
  function preview() {
    try {
      const rules = relations.map((r, i) => {
        const input = edits.get(r.id);
        if (!input || !("value" in r)) return r;
        try {
          return dimensionInput(r, input.name, input.expression);
        } catch (e) {
          throw Error(label(r, i) + " — " + (e as Error).message);
        }
      });
      return { ...resolveParameters(clean, rules, params, mode), error: undefined };
    } catch (e) {
      return {
        error: (e as Error).message,
        values: undefined,
        relations: undefined,
      };
    }
  }
  const result = preview();
  const warning = result.error || (submitted && error);
  const hasDimensions = relations.some((r) => "value" in r);
  function fields(
    row: SketchVariable,
    title: string,
    update: (v: SketchVariable) => void,
    variable?: number,
    dimensionId?: string,
  ) {
    return (
      <>
        <input
          aria-label={title + " name"}
          data-focus={variable === undefined ? undefined : "var" + variable}
          placeholder={variable === undefined ? "Optional" : "Name"}
          value={row.name}
          onChange={(ev) => update({ ...row, name: ev.target.value })}
        />
        <input
          aria-label={title + " expression"}
          data-focus={dimensionId}
          placeholder="Number or formula"
          value={row.expression}
          onChange={(ev) => update({ ...row, expression: ev.target.value })}
        />
      </>
    );
  }
  return (
    <dialog
      ref={ref}
      className="parameter-sheet"
      aria-label="Sketch parameters"
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={onClose}
    >
      <form
        onChange={() => setSubmitted(false)}
        onSubmit={(ev) => {
          ev.preventDefault();
          if (result.relations) {
            setSubmitted(true);
            onApply(clean, result.relations);
          }
        }}
      >
        <header className="dialog-head">
          <div className="dialog-icon">ƒx</div>
          <div>
            <h2>Sketch parameters</h2>
            <p>Millimeters · degrees</p>
          </div>
          <button
            type="button"
            className="icon-btn push"
            aria-label="Close parameters"
            onClick={onClose}
          >
            <X />
          </button>
        </header>
        <div className="parameter-content">
          <p>
            Give a variable or dimension a name to use it in a formula, such as{" "}
            <code>hole / 2 + 0.4</code>. <Help topic="parameters" />
          </p>
          <div className="bin-values">
            {Object.entries(binParameters(params, mode)).map(([key, n]) => (
              <code key={key}>
                {key} <b>{round(n)}</b>
              </code>
            ))}
          </div>
          <div className="parameter-heading">
            <h3>Variables</h3>
            <button
              type="button"
              onClick={() => {
                setFocus("var" + vars.length);
                setVars([...vars, { name: "", expression: "" }]);
                setSubmitted(false);
              }}
            >
              <Plus size={14} /> Add variable
            </button>
          </div>
          {vars.length === 0 ? (
            <p className="parameter-empty">
              Add a variable to share one value across dimensions.
            </p>
          ) : (
            <div className="parameter-grid variables-grid">
              <span>Name</span>
              <span>Expression</span>
              <span>Result</span>
              <span />
              {vars.map((v, i) => {
                const value = result.values?.get(v.name.trim());
                return (
                  <div className="parameter-row" key={i}>
                    {fields(
                      v,
                      "Variable " + (i + 1),
                      (next) =>
                        setVars(vars.map((x, j) => (i === j ? next : x))),
                      i,
                    )}
                    <output>{value === undefined ? "—" : round(value)}</output>
                    <button
                      type="button"
                      aria-label={"Delete variable " + (i + 1)}
                      onClick={() => {
                        setVars(vars.filter((_, j) => i !== j));
                        setSubmitted(false);
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
          <div className="parameter-heading">
            <h3>Driving dimensions</h3>
          </div>
          {!hasDimensions ? (
            <p className="parameter-empty">
              Use the ruler or Fully constrain to create dimensions.
            </p>
          ) : (
            <div className="parameter-grid dimensions-grid">
              <span>Dimension</span>
              <span>Name</span>
              <span>Expression</span>
              <span>Result</span>
              {relations.map((r, i) => {
                if (!("value" in r)) return null;
                const title = label(r, i);
                const resolved = result.relations?.[i];
                const unit =
                  r.kind === "lineAngle" || r.kind === "angle" ? "°" : " mm";
                const input = edits.get(r.id) ?? {
                  name: r.name ?? "",
                  expression: dimensionText(r),
                };
                return (
                  <div className="parameter-row" key={r.id}>
                    <span>{title}</span>
                    {fields(
                      input,
                      title,
                      (next) => setEdits(new Map(edits).set(r.id, next)),
                      undefined,
                      r.id,
                    )}
                    <output>
                      {resolved && "value" in resolved
                        ? round(resolved.value) + unit
                        : "—"}
                    </output>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        {warning && (
          <p className="parameter-error" role="alert">
            {warning}
          </p>
        )}
        <footer className="sketch-foot">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className="action push"
            disabled={!result.relations}
          >
            Apply parameters
          </button>
        </footer>
      </form>
    </dialog>
  );
}
