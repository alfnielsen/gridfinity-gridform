import { buildModel } from "../geometry";
import {
  angledPocket,
  boxSettings,
  dot,
  stepsFor,
  stepName,
  titles,
  type FeatureGeometry,
  type FaceRef,
  cross,
  type Project,
  type Sketch,
  type Vec,
} from "../model";
import { Design, plane, Profile } from "./design";
import { Parameters } from "./parameters";
import { nativePreset } from "./preset";
import { sketchProfile } from "./sketch";

export async function exportSolidCraft(project: Project) {
  if (project.stock) throw Error("Use STEP for an accessory solid or JSON for its editable project.");
  const { mode, presets } = project;
  const design = new Design();
  const params = new Parameters(design, project);
  const stock = nativePreset(params);
  const title = titles[mode];
  const steps = stepsFor(project);
  const solved: Record<string, Sketch> = Object.create(null);
  const refs: FeatureGeometry = { owners: {}, profiles: {}, supports: {} };
  const finishes = new Map<string, Vec[]>();
  const pushes = new Map<string, { ref: FaceRef; at: Vec }>();
  const ranges = new Map<string, [number, number]>();
  if (steps.length)
    buildModel(project, solved, undefined, false, refs, {
      finish: (id, points) => finishes.set(id, points),
      range: (id, value) => ranges.set(id, value),
      push(id, face, ref) {
        // A face's center can lie inside a hole. Pick a point strictly inside
        // its largest mesh triangle for the native face projection.
        const { vertices, triangles } = face.mesh({ tolerance: 0.02, angularTolerance: 0.1 });
        let area = 0,
          at = ref.origin;
        for (let i = 0; i < triangles.length; i += 3) {
          const [a, b, c] = triangles.slice(i, i + 3).map((n) => vertices.slice(n * 3, n * 3 + 3) as Vec);
          const delta = (v: Vec) => v.map((q, j) => q - a[j]) as Vec;
          const size = Math.hypot(...cross(delta(b), delta(c)));
          if (size > area) {
            area = size;
            at = a.map((v, j) => (v + b[j] + c[j]) / 3) as Vec;
          }
        }
        pushes.set(id, { ref, at });
      },
    });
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
      const { normal, origin, boxSurface } = sketch.face;
      // Move a sketch on a pocket floor or boss cap with the feature depth.
      // Keeping the original local axes also preserves off-center dimensions.
      const support = refs.supports[id];
      const parent = typeof support === "string" ? caps.get(support) : undefined;
      let shift = "0";
      if (parent && dot(parent.normal, normal) > 0.999999) shift = parent.shift;
      else if (mode !== "grid" && boxSurface) shift = "SurfaceZ - " + top;
      else if (normal[2] > 0.999999 && Math.abs(origin[2] - stock.height) < 1e-6)
        shift = stock.z + " - " + origin[2];
      shifts.set(id, shift);
      const local = plane(origin, normal);
      const sketchPlane = shift === "0" ? local : { type: "offset", base: local, distance: shift };
      if (shift === "0" && !boxSurface)
        design.warnings.add(
          "Sketches on fixed planes keep their original placement when the base changes.",
        );
      ids.set(
        id,
        design.feature("sketch", name, {
          plane: sketchPlane,
          sketch: sketchProfile(params, sketch),
        }),
      );
    } else if ("sketch" in step) {
      const cut = step.kind === "cut";
      if (cut && angledPocket(step.pocket))
        throw Error("Angled pockets cannot be exported as native SolidCraft extrusions. Use STEP for the solid or JSON for the editable project.");
      const depth = params.bindings.get(step.id)?.has("Depth")
        ? field("Depth", step.depth)
        : design.parameter(cut ? "PocketDepth" : "ExtrusionHeight", step.depth);
      caps.set(id, {
        normal: solved[step.sketch].face.normal,
        shift: shifts.get(step.sketch) + (cut ? " - " : " + ") + "(" + depth + " - " + step.depth + ")",
      });
      const [min, max] = ranges.get(step.sketch) ?? [0, 0];
      ids.set(
        id,
        design.extrude(name, ids.get(step.sketch)!, cut ? "cut" : "join", depth, cut, 0, {
          reverseDistance: cut ? max : -min,
        }),
      );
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
      const { ref, at } = pushes.get(id)!;
      const onTop = ref.normal[2] > 0.999999 && Math.abs(ref.origin[2] - stock.height) < 1e-6;
      const shift = onTop ? stock.z + " - " + stock.height : "0";
      const sketch = new Profile();
      const link = sketch.next("j");
      sketch.links.push({
        id: link,
        kind: "project",
        source: { type: "face", body: stock.body, at },
        face_name: onTop ? "F" + stock.cap + ":top" : undefined,
      });
      const local = plane(ref.origin, ref.normal);
      const support = onTop ? { type: "offset", base: local, distance: shift } : local;
      const sketchId = design.feature("sketch", name + " face", { plane: support, sketch });
      const distance = design.parameter("PushPullDistance", field("Distance", step.distance));
      const cut = step.distance < 0;
      ids.set(
        id,
        design.extrude(
          name,
          sketchId,
          cut ? "cut" : "join",
          cut ? "-(" + distance + ")" : distance,
          cut,
          0,
          { link },
        ),
      );
      caps.set(id, { normal: ref.normal, shift: shift + " + " + distance + " - (" + step.distance + ")" });
    } else {
      const edges = finishes.get(id)!;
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
  const file = design.save("Gridform " + title);
  return { file, warnings: [...design.warnings] };
}
