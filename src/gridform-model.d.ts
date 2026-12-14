import type { Mode, ModelVariable, Params, Step } from "./model";

export type { Mode, ModelVariable, Params, Step } from "./model";
export type { BoxFeature } from "./boxFeatures";
export type { GridFeature } from "./gridFeatures";

/** One editable Gridform model, encoded as UTF-8 JSON. */
export interface GridformModelFile {
  format: "gridform-model";
  version: 1;
  /** Non-empty display name, independent of the filename and local storage ID. */
  name: string;
  /** The current committed revision. Local history, view state and meshes are excluded. */
  project: GridformProject;
}

export interface GridformProject {
  /** The preset selected on open. */
  mode: Mode;
  /** All three presets, including gridFeatures and boxFeatures in timeline order. */
  presets: Record<Mode, Params>;
  /** Cut-out sketches and solid operations in timeline order. */
  steps: Step[];
  /** Base grid and Box operations. Cut-out uses steps above. */
  moduleSteps?: Partial<Record<Mode, Step[]>>;
  /** Named expressions and optional feature dimension bindings, keyed by preset. */
  parameters?: Partial<Record<Mode, ModelVariable[]>>;
}
