import { binParameters, resolveParameters } from "../sketchParameters";
import type { Project, Sketch, SketchVariable } from "../model";
import type { Design } from "./design";

// Gridform variable scopes are per sketch. SolidCraft has one namespace.
function expression(source: string, names: Map<string, string>) {
  return source.replace(/(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[a-zA-Z_]\w*|°/g, (token) => {
    if (token === "mm" || token === "deg" || token === "°") return "";
    return names.get(token) ?? token;
  });
}

export class Parameters {
  readonly bindings = new Map<string, Map<string, string>>();
  readonly defaults: ReturnType<typeof binParameters>;

  constructor(
    readonly design: Design,
    readonly project: Project,
  ) {
    const { mode, presets } = project;
    this.defaults = binParameters(presets[mode], mode);
    const rows = project.parameters?.[mode] ?? [];
    resolveParameters(rows, [], presets[mode], mode);
    const names = this.variables(rows);
    for (const { name, target } of rows) {
      if (!target) continue;
      const map = this.bindings.get(target.id) ?? new Map();
      map.set(target.label, names.get(name)!);
      this.bindings.set(target.id, map);
    }
  }

  private variables(rows: SketchVariable[]) {
    const names = new Map<string, string>();
    const start = this.design.params.length;
    for (const row of rows) {
      const reserved = /^(binWidth|binDepth|binHeight|gridPitch|SurfaceZ)$/i.test(row.name);
      names.set(row.name, this.design.parameter(reserved ? "gf_" + row.name : row.name, row.expression));
    }
    // Keep forward references, including references to renamed dimensions.
    rows.forEach((row, i) => {
      this.design.params[start + i].expr = expression(row.expression, names);
    });
    return names;
  }

  sketch(s: Sketch) {
    const dimensions = (s.relations ?? []).flatMap((r) =>
      "value" in r && r.name ? [{ name: r.name, expression: r.expression ?? String(r.value) }] : [],
    );
    const names = this.variables([...(s.variables ?? []), ...dimensions]);
    return (r: { value: number; name?: string; expression?: string }) =>
      r.name ? names.get(r.name)! : expression(r.expression ?? String(r.value), names);
  }

  field(id: string, label: string, value: string | number) {
    const map = this.bindings.get(id);
    const bound = map?.get(label);
    map?.delete(label);
    return bound ?? String(value);
  }
}
