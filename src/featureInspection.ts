import { stepsFor, withSteps } from "./model";
import {
  boxFeatureChange,
  boxFeatureList,
  boxId,
  isSuppressed,
  isWallSide,
} from "./boxFeatures";
import { gridFeatureList, handleFit, noOffset } from "./gridFeatures";
import { hardwareLayout, isHardware } from "./gridHardware";
import {
  boxInterior,
  cutoutFit,
  fittedPaneWidth,
  openEndFit,
  paneFit,
  partitionOverlap,
  wallArea,
} from "./wallFeatures";
import type { Project } from "./model";
import type { TimelineItem } from "./FeatureTimeline";

// Rollback is a projection of the current revision. Never write a truncated
// list back into history, even on page hide or when the preview fails.
export function previewThrough(doc: Project, id: string | null): Project {
  if (!id) return doc;
  const { mode, presets } = doc,
    steps = stepsFor(doc);
  const index = steps.findIndex((s) => s.id === id);
  if (index >= 0)
    return index === steps.length - 1
      ? doc
      : withSteps(doc, steps.slice(0, index + 1));
  const base = steps.length ? withSteps(doc, []) : doc;
  const p = presets[mode];
  if (mode === "grid") {
    const list = gridFeatureList(p);
    const count = id === "base" ? 0 : list.findIndex((f) => f.id === id) + 1;
    if (
      (count === 0 && id !== "base") ||
      (count === list.length && !steps.length)
    )
      return doc;
    const grid = { ...p, ...noOffset, gridFeatures: list.slice(0, count) };
    return { ...base, presets: { ...presets, grid } };
  }
  const list = boxFeatureList(p, mode);
  const count = id === "base" ? 0 : list.findIndex((f) => boxId(f) === id) + 1;
  if (count === 0 && id !== "base") return doc;
  if (count === list.length && !steps.length) return doc;
  let params = p;
  for (let i = list.length - 1; i >= count; i--) {
    params = {
      ...params,
      ...boxFeatureChange(params, mode, boxId(list[i]), "delete"),
    };
  }
  return {
    ...base,
    presets: { ...presets, [mode]: params },
  };
}

export type Inspection = {
  uses: string[];
  usedBy: string[];
  warnings: string[];
  error?: string;
};

export function inspectFeatures(
  doc: Project,
  items: TimelineItem[],
  error = "",
  supports?: Record<string, string | string[]>,
) {
  const result = new Map<string, Inspection>();
  for (const item of items)
    result.set(item.id, { uses: [], usedBy: [], warnings: [] });
  const link = (child: string, parent?: string) => {
    if (
      !parent ||
      !result.has(child) ||
      !result.has(parent) ||
      result.get(child)!.uses.includes(parent)
    )
      return;
    result.get(child)!.uses.push(parent);
    result.get(parent)!.usedBy.push(child);
  };
  const warn = (id: string, message: string) =>
    result.get(id)?.warnings.push(message);
  const { mode } = doc;
  const p = doc.presets[mode];
  let failed = "base";
  if (mode === "grid") {
    const list = gridFeatureList(p);
    const floor =
      list.find((f) => f.kind === "floor" && !f.suppressed) ??
      list.find((f) => f.kind === "floor");
    const wall =
      list.find((f) => f.kind === "wall" && !f.suppressed) ??
      list.find((f) => f.kind === "wall");
    const offset = list.find((f) => f.kind === "offset" && !f.suppressed);
    const plans = hardwareLayout(p);
    for (const f of list) {
      if (f.suppressed) continue;
      if (isHardware(f)) {
        link(f.id, floor?.id);
        const plan = plans.find((plan) => plan.feature.id === f.id);
        if (!floor || floor.suppressed)
          warn(f.id, "Add or enable a floor to use this hardware.");
        else if (plan?.error) {
          result.get(f.id)!.error = plan.error;
          failed = f.id;
        } else if (!plan?.points.length)
          warn(f.id, "Select at least one cell with a floor.");
        else if (plan.skipped) warn(f.id, "Open floor cells are skipped.");
      }
      if (
        (f.kind === "floor" && f.includeOffsets) ||
        f.kind === "wall" ||
        f.kind === "handle"
      )
        link(f.id, offset?.id);
      if (f.kind === "handle") {
        const fit = handleFit(p, f);
        if (fit.attached || f.style === "cutout") link(f.id, wall?.id);
        if (fit.issue) warn(f.id, fit.issue);
        else if (fit.clipped)
          warn(f.id, "The handle was fitted to the available space.");
      }
    }
  } else {
    const list = boxFeatureList(p, mode);
    const find = (kind: string) =>
      list.find((f) => f.kind === kind && !isSuppressed(f)) ??
      list.find((f) => f.kind === kind);
    const parent = (kind: string) => {
      const f = find(kind);
      return f && boxId(f);
    };
    const interior = boxInterior(p, mode);
    for (const f of list) {
      if (isSuppressed(f)) continue;
      const id = boxId(f);
      if (
        f.partition ||
        isWallSide(f.kind) ||
        f.kind === "label" ||
        f.kind === "recess"
      )
        link(id, parent("walls"));
      if (f.partition) {
        link(id, parent("edge"));
        if (!interior.surfaceOffset)
          warn(
            id,
            "Increase Surface offset under Top edge to give this partition height.",
          );
        if (partitionOverlap(p, f.partition))
          warn(id, "This divider overlaps a parallel partition.");
        if (f.partition.heightMode === "tab") {
          link(id, parent("label"));
          if (!interior.hasLabel)
            warn(
              id,
              "A matching tab is missing. This partition uses full height.",
            );
          else if ((interior.tabUnderside ?? 0) <= interior.surfaceZ)
            warn(id, "The label tab is at or below the floor.");
        }
        if (
          f.partition.heightMode === "custom" &&
          (f.partition.height ?? 0) > interior.surfaceOffset
        )
          warn(id, "Partition height is limited by the floor and top edge.");
      }
      if (isWallSide(f.kind)) {
        const pane = p.walls?.[f.kind];
        if (pane?.kind === "open") {
          link(id, parent("edge"));
          const fit = openEndFit(p, mode, f.kind);
          if (fit.top === fit.surfaceZ)
            warn(id, "Increase Surface offset under Top edge to give the walls height.");
          else if ((pane.cornerRadius ?? 0) > fit.radius + 0.005 && fit.maxRadius > 0)
            warn(id, "The corner radius was reduced to fit the adjacent walls.");
        } else if (pane?.kind === "cutout") {
          link(id, parent("edge"));
          if (cutoutFit(wallArea(p, mode, f.kind), pane).clipped)
            warn(id, "The cut-out dimensions were reduced to fit this wall.");
        } else if (pane && pane.kind !== "pattern") {
          const area = wallArea(p, mode, f.kind);
          if (fittedPaneWidth(area, pane) < pane.width)
            warn(id, "The pane width was fitted to this wall.");
          const fit = paneFit(area, pane);
          if (pane.paneHeight !== undefined && Math.abs(fit.height - pane.paneHeight) > 0.005)
            warn(id, "The pane height was fitted to this wall.");
          if (pane.kind === "transparent" && pane.paneHeight !== undefined && (pane.verticalOffset ?? 0) > fit.offset + 0.005)
            warn(id, "The vertical offset was reduced to fit this wall.");
          if (f.kind === "front" && pane.aboveScoop) {
            link(id, parent("scoop"));
            if (!area.aboveScoop)
              warn(
                id,
                "The pane uses full height. Check the scoop and available height.",
              );
          }
        }
      }
      if (f.kind === "scoop") {
        link(id, parent("edge"));
        if (p.walls?.front?.kind === "open")
          warn(id, "The finger scoop is hidden while the front is open.");
        else if (!interior.scoop)
          warn(id, "Increase Surface offset under Top edge to give the finger scoop room.");
      }
      if (f.kind === "label" && interior.insert?.limited)
        warn(id, "Slot widths were reduced to fit the label holder.");
      if (f.kind === "label" && interior.labelIssue)
        warn(id, interior.labelIssue);
      if (f.kind === "recess" && p.bottomRecess?.matchScoop) {
        link(id, parent("scoop"));
        if (!interior.scoop)
          warn(id, "No active finger scoop. The recess uses its full length.");
      }
      if (f.kind === "recess" && p.bottomRecess?.matchSides) {
        for (const axis of ["width", "length"] as const) {
          const fit = interior.recessLayout[axis];
          const preferred =
            p.bottomRecess[axis === "width" ? "widthFrom" : "lengthFrom"];
          if (fit.side) link(id, parent(fit.side));
          if (preferred && preferred !== "manual" && preferred !== fit.side)
            warn(
              id,
              "The selected " +
                preferred +
                " opening is unavailable for recess " +
                axis +
                ".",
            );
          if (fit.limited)
            warn(id, "Recess " + axis + " was limited to fit the foot.");
        }
      }
      if (f.kind === "label" && !interior.insert && p.supportColor === "edge")
        link(id, parent("edge"));
    }
    if (/screw pitch|screw holes/i.test(error))
      failed = parent("screws") ?? failed;
    else if (/magnet pitch/i.test(error))
      failed = parent("magnets") ?? failed;
    else if (/recess|bottom support|mounting holes/i.test(error))
      failed = parent("recess") ?? failed;
    else if (/label|letter|text|engraving|glyph/i.test(error))
      failed = parent("label") ?? failed;
    for (const { id, step } of items)
      if (step?.kind === "sketch" && step.face.boxSurface)
        link(id, parent("edge"));
  }
  const steps = stepsFor(doc);
  const stepNumber = error.match(/^Step (\d+) ·/);
  if (stepNumber)
    failed = steps[Number(stepNumber[1]) - 1]?.id ?? failed;
  for (const { id, step } of items) {
    if (!step) continue;
    const support = supports?.[id];
    if (Array.isArray(support)) support.forEach(parent => link(id, parent));
    else link(id, support);
    if (step.kind === "pattern") link(id, step.source);
    if ("sketch" in step) {
      link(id, step.sketch);
      const source = steps.find((s) => s.id === step.sketch && s.kind === "sketch");
      if (!step.suppressed && !source)
        warn(id, "Select an existing source sketch.");
      else if (!step.suppressed && source?.suppressed)
        warn(id, "Enable the source sketch to restore this operation.");
    }
  }
  if (error && result.has(failed)) result.get(failed)!.error = error;
  return result;
}
