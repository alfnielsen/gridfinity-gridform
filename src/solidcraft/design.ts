import { strToU8, zipSync } from "fflate";
import { cross, planeX, type Pt, type Vec } from "../model";

// SolidCraft 0.56's native document schema. Feature IDs start at 1, while
// references within a sketch are zero-based point and curve indices.
type Fields = Record<string, unknown>;
type Parameter = { name: string; expr: string; model: boolean; unit: "unitless" | "mm" };
type Point = { id: string; pos: Pt; fixed: boolean; exprs?: { x: string; y: string } };

export class Profile {
  points: Point[] = [{ id: "origin", pos: [0, 0], fixed: true }];
  curves: Fields[] = [];
  constraints: Fields[] = [];
  links: Fields[] = [];
  counters: Record<string, number> = {};

  next(prefix: string) {
    this.counters[prefix] = (this.counters[prefix] ?? 0) + 1;
    return prefix + this.counters[prefix];
  }

  point(pos: Pt, exprs?: Point["exprs"], id = this.next("p")) {
    return this.points.push({ id, pos, fixed: !!exprs, exprs }) - 1;
  }

  curve(type: "line" | "circle" | "arc" | "ellipse", fields: Fields, construction = false) {
    return this.curves.push({ type, id: this.next(type[0]), construction, ...fields }) - 1;
  }

  constrain(type: string, fields: Fields) {
    this.constraints.push({ type, id: this.next("k"), ...fields });
  }
}

export function plane(origin: Vec, normal: Vec) {
  const x = planeX(normal);
  return { type: "custom", plane: { origin, x_dir: x, y_dir: cross(normal, x) } };
}

export function horizontal(z: string) {
  return { type: "offset", base: { type: "origin", name: "XY" }, distance: z };
}

export class Design {
  features: Fields[] = [];
  params: Parameter[] = [];
  textParams: { name: string; text: string }[] = [];
  warnings = new Set<string>();
  private names = new Set<string>();
  private dimension = 0;
  private parameterNames = new Set<string>();

  feature(type: string, title: string, fields: Fields) {
    let name = title;
    for (let i = 2; this.names.has(name); i++) name = title + " " + i;
    this.names.add(name);
    const id = this.features.length + 1;
    this.features.push({ id, type, name, suppressed: false, ...fields });
    return id;
  }

  // Gridform expressions use numbers in millimeters, degrees and cell counts.
  // Keep the arithmetic unitless until a SolidCraft dimension consumes it.
  private uniqueParameter(label: string) {
    let name = label;
    if (/^d\d+$/i.test(name)) name = "gf_" + label;
    for (let i = 2; this.parameterNames.has(name.toLowerCase()); i++) name = label + "_" + i;
    this.parameterNames.add(name.toLowerCase());
    return name;
  }

  textParameter(label: string, text: string) {
    const name = this.uniqueParameter(label);
    this.textParams.push({ name, text });
    return name;
  }

  parameter(label: string, expr: string | number) {
    const name = this.uniqueParameter(label);
    this.params.push({ name, expr: String(expr), unit: "unitless", model: false });
    return name;
  }

  dimensionParam(expr: string) {
    const name = "d" + ++this.dimension;
    this.params.push({ name, expr, model: true, unit: "mm" });
    return name;
  }

  extrude(
    name: string,
    sketch: number,
    operation: "new_body" | "join" | "cut",
    distance: string,
    negative = false,
    taper = 0,
    options: { body?: string; outline?: string[]; link?: string; reverseDistance?: number } = {},
  ) {
    const bodyNames = options.body ? [options.body] : undefined;
    return this.feature("extrude", name, {
      sketch,
      operation,
      body_names: bodyNames,
      requested_body_names: bodyNames,
      profiles: options.link
        ? { type: "linked_faces", links: [options.link] }
        : options.outline
          ? { type: "curves", loops: [options.outline] }
          : { type: "all" },
      extent: {
        distance,
        distance2: options.reverseDistance ? String(options.reverseDistance) : undefined,
        convention: "total_distance",
        direction: negative ? "negative" : "positive",
        taper: taper ? String(taper) : undefined,
      },
    });
  }

  save(name: string) {
    const document = {
      format: "solidcraft/79",
      name,
      units: "mm",
      params: this.params,
      text_params: this.textParams,
      features: this.features,
      next_id: this.features.length + 1,
    };
    const files: Record<string, Uint8Array> = {
      "container.json": strToU8(JSON.stringify({ format: "solidcraft-container/1" })),
    };
    files["document.json"] = strToU8(JSON.stringify(document));
    return zipSync(files).buffer;
  }
}
