import { Field, Help } from "./help/Field";
import type { Params } from "./model";

const styles = [["fixed", "Fixed shelf"], ["removable", "Removable"], ["clip", "Clip-in"]] as const;
const supports = [["none", "None"], ["center", "Center rib"], ["full", "Full tab"]] as const;

export function LabelStyleFields({ params: p, change: patch }: {
  params: Params;
  change: (delta: Partial<Params>, title: string) => void;
}) {
  return (
    <>
      <h4>Label style <Help topic="labelStyle" /></h4>
      <div className="segmented" role="group" aria-label="Label style">
        {styles.map(([style, label]) => (
          <button key={style} aria-pressed={(p.labelStyle ?? "fixed") === style}
            className={(p.labelStyle ?? "fixed") === style ? "selected" : ""}
            onClick={() => patch({ labelStyle: style }, "Label style · " + label)}>
            {label}
          </button>
        ))}
      </div>
      {p.labelStyle === "clip" ? (
        <>
          <Field topic="labelHooks" label="Hook sides">
            <select value={p.labelHooks ?? "both"} onChange={e =>
              patch({ labelHooks: e.target.value as Params["labelHooks"] }, "Hook sides · " + e.target.selectedOptions[0].text)}>
              <option value="both">Both sides · U shape</option>
              <option value="left">Left only · L shape</option>
              <option value="right">Right only · L shape</option>
            </select>
          </Field>
          <h4>Tab support <Help topic="labelSupport" /></h4>
          <div className="segmented" role="group" aria-label="Tab support">
            {supports.map(([support, label]) => (
              <button key={support} aria-pressed={(p.labelSupport ?? "none") === support}
                className={(p.labelSupport ?? "none") === support ? "selected" : ""}
                onClick={() => patch({ labelSupport: support }, "Tab support · " + label)}>
                {label}
              </button>
            ))}
          </div>
        </>
      ) : (
        <Field topic="tabWidth" label={p.labelStyle === "removable" ? "Holder width" : "Tab width"}>
          <select value={p.tabWidth ?? "full"}
            onChange={(e) => patch({ tabWidth: e.target.value as Params["tabWidth"] },
              "Tab width · " + e.target.selectedOptions[0].text)}>
            <option value="full">Full width</option>
            <option value="left">Left half</option>
            <option value="right">Right half</option>
          </select>
        </Field>
      )}
    </>
  );
}
