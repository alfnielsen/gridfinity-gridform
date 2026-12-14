import { buildModel } from "../geometry";
import { exportModel } from "../export";
import {
  boxSettings,
  dot,
  stepsFor,
  stepName,
  titles,
  withSteps,
  type FeatureGeometry,
  type Project,
  type Sketch,
  type Vec,
} from "../model";
import { Design, plane } from "./design";
import { Parameters } from "./parameters";
import { nativePreset } from "./preset";
import { sketchProfile } from "./sketch";

export async function exportSolidCraft(project: Project) {
  const { mode, presets } = project;
  const design = new Design();
  const params = new Parameters(design, project);
  const native = nativePreset(params);
  const title = titles[mode];
  let base: Uint8Array | undefined;
  if (!native) {
    // Only the preset is frozen. Importing the complete part here would
    // permanently bake every pocket into the base before its sketch runs.
    base = new Uint8Array(exportModel(withSteps(project, []), "step"));
    design.feature("import", title + " (fixed base)", {
      file: "Gridform.step",
      step: "",
      body_names: [title],
    });
    design.warnings.add(
      "This preset uses a fixed base embedded as STEP. Check SolidCraft for import or repair warnings before editing it.",
    );
  }

  const steps = stepsFor(project);
  const solved: Record<string, Sketch> = Object.create(null);
  const refs: FeatureGeometry = { owners: {}, profiles: {}, supports: {} };
  if (steps.length) buildModel(project, solved, undefined, false, refs);
  const ids = new Map<string, number>();
  const shifts = new Map<string, string>();
  const caps = new Map<string, { normal: Vec; shift: string }>();
  const top = mode === "grid" ? 0 : boxSettings(presets[mode], mode).surfaceZ;
  for (const step of steps) {
    const { id, kind } = step;
    const name = step.name?.trim() || stepName(kind);
    if (
      step.suppressed ||
      ("sketch" in step && !ids.has(step.sketch)) ||
      (step.kind === "pattern" && !ids.has(step.source))
    ) {
      design.warnings.add("Suppressed features and their dependents are omitted.");
      continue;
    }
    const field = (label: string, value: number) => params.field(id, label, value);
    if (step.kind === "sketch") {
      const sketch = solved[id];
      if (!sketch) throw Error("Could not resolve " + name + ".");
      const { normal, origin, surface, boxSurface } = sketch.face;
      if (surface && surface !== "PLANE")
        throw Error("Tangent sketches on curved faces require STEP export.");
      // Move a sketch on a pocket floor or boss cap with the feature depth.
      // Keeping the original local axes also preserves off-center dimensions.
      const parent = caps.get(refs.supports[id]);
      let shift = "0";
      if (parent && dot(parent.normal, normal) > 0.999999) shift = parent.shift;
      else if (native && mode !== "grid" && boxSurface) shift = "SurfaceZ - " + top;
      else if (native && normal[2] > 0.999999 && Math.abs(origin[2] - params.defaults.binHeight) < 1e-6)
        shift = "binHeight - " + origin[2];
      shifts.set(id, shift);
      const local = plane(origin, normal);
      const support = shift === "0" ? local : { type: "offset", base: local, distance: shift };
      if (shift === "0" && !boxSurface)
        design.warnings.add(
          "Sketches on fixed planes keep their original placement when the base changes.",
        );
      ids.set(
        id,
        design.feature("sketch", name, {
          plane: support,
          sketch: sketchProfile(params, sketch),
        }),
      );
    } else if ("sketch" in step) {
      const cut = step.kind === "cut";
      const depth = params.bindings.get(step.id)?.has("Depth")
        ? field("Depth", step.depth)
        : design.parameter(cut ? "PocketDepth" : "ExtrusionHeight", step.depth);
      caps.set(id, {
        normal: solved[step.sketch].face.normal,
        shift: shifts.get(step.sketch) + (cut ? " - " : " + ") + "(" + depth + " - " + step.depth + ")",
      });
      ids.set(id, design.extrude(name, ids.get(step.sketch)!, cut ? "cut" : "join", depth, cut));
    } else if (step.kind === "pattern") {
      const features = [ids.get(step.source)!];
      const axis: Vec = [0, 0, 0];
      axis[step.axis] = 1;
      if (step.layout === "mirror") {
        ids.set(id, design.feature("mirror", name, { features, plane: plane(step.center, axis) }));
      } else {
        const count = field("Count", step.count);
        const pattern =
          step.layout === "linear"
            ? { type: "rectangular", count1: count, spacing1: field("Spacing", step.spacing), dir1: axis }
            : { type: "circular", count, angle: field("Sweep", step.sweep), origin: step.center, axis };
        ids.set(id, design.feature("pattern", name, { features, pattern }));
      }
    } else if (step.kind === "push") {
      throw Error(
        "Push/Pull edits require STEP export. For an editable feature, use a sketch and extrusion.",
      );
    } else {
      const { midpoint, surfaceZ } = step.edge;
      const edges = [[midpoint[0], midpoint[1], midpoint[2] + top - (surfaceZ ?? top)]];
      const size =
        step.kind === "fillet"
          ? { radius: field("Radius", step.size), turn: "auto" }
          : { distance: field("Distance", step.size) };
      ids.set(id, design.feature(kind, name, { edges, ...size }));
    }
  }
  for (const map of params.bindings.values()) {
    if (map.size) design.warnings.add("Unlinked parameters: " + [...map.values()].join(", ") + ".");
  }
  const file = await design.save("Gridform " + title, base);
  return { file, warnings: [...design.warnings] };
}
