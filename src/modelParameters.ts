import { directDimensions, dimensionValue } from "./directDimensions";
import { editPartition, shareWallThickness } from "./boxFeatures";
import { socketHeight } from "./gridFeatures";
import { binParameters, resolveParameters } from "./sketchParameters";
import {
  gridPitch,
  maxSurfaceOffset,
  stepsFor,
  withSteps,
  type ModelVariable,
  type Project,
} from "./model";

export function dimensionsFor(doc: Project, id: string) {
  const step = stepsFor(doc).find((s) => s.id === id);
  return directDimensions(
    doc,
    id,
    null,
    step?.kind === "sketch" ? undefined : step,
  );
}

export function evaluateTable(input: Project, rows: ModelVariable[]) {
  const mode = input.mode;
  let doc = input;
  const targets = new Set<string>();
  const resolve = () => {
    const p = doc.presets[mode];
    const builtins =
      mode === "grid"
        ? {
            gridPitch,
            binWidth: p.cols * gridPitch,
            binDepth: p.rows * gridPitch,
            binHeight: socketHeight,
          }
        : binParameters(p);
    return resolveParameters(rows, [], p, builtins).values;
  };
  let values = resolve();
  const bind = (row: ModelVariable) => {
    if (!row.target) return;
    const { id, label } = row.target;
    const key = id + "/" + label;
    if (targets.has(key))
      throw Error("Only one variable can drive " + label + " on this feature.");
    targets.add(key);
    const d = dimensionsFor(doc, id).find((d) => d.label === label);
    if (!d) return; // A suppressed or conditionally hidden control is dormant.
    const n = values.get(row.name)!;
    if (
      n < d.min - 1e-8 ||
      n > d.max + 1e-8 ||
      ((d.unit === "cells" || d.unit === "U" || d.unit === "instances") &&
        !Number.isInteger(n))
    )
      throw Error(
        row.name +
          " must be " +
          d.min +
          "–" +
          d.max +
          " " +
          d.unit +
          " for " +
          label +
          ".",
      );
    const rounded = dimensionValue(d, n, true);
    if (rounded === d.value) return;
    const delta = d.change(rounded);
    if ("kind" in delta) {
      doc = withSteps(
        doc,
        stepsFor(doc).map((s) => (s.id === id ? delta : s)),
      );
      return;
    }
    const p = doc.presets[mode];
    const next = {
      ...p,
      ...(delta.partition && mode !== "grid"
        ? editPartition(p, mode, id, delta.partition)
        : delta),
    };
    if (next.surfaceOffset !== undefined)
      next.surfaceOffset = Math.min(
        next.surfaceOffset,
        maxSurfaceOffset(next.units),
      );
    const presets = { ...doc.presets, [mode]: next };
    if (delta.wallThickness !== undefined && mode !== "grid") {
      const other = mode === "box" ? "custom" : "box";
      presets[other] = shareWallThickness(
        presets[other],
        other,
        delta.wallThickness,
      );
    }
    doc = { ...doc, presets };
  };
  const base = rows.filter((v) => v.target?.id === "base");
  for (const row of base) bind(row);
  if (base.length) {
    const revised = resolve();
    for (const row of base)
      if (revised.get(row.name) !== values.get(row.name))
        throw Error(row.name + " depends on a base measurement it changes.");
    values = revised;
  }
  for (const row of rows) if (row.target?.id !== "base") bind(row);
  for (const row of rows) {
    if (!row.target) continue;
    const { id, label } = row.target;
    const d = dimensionsFor(doc, id).find((d) => d.label === label);
    if (d && Math.abs(d.value - values.get(row.name)!) > 0.00501)
      throw Error(row.name + " conflicts with another dimension.");
  }
  return {
    doc: { ...doc, parameters: { ...input.parameters, [mode]: rows } },
    values,
  };
}
