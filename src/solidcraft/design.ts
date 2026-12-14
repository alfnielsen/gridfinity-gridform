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
  parameter(label: string, expr: string | number) {
    let name = label;
    if (/^d\d+$/i.test(name)) name = "gf_" + label;
    for (let i = 2; this.parameterNames.has(name.toLowerCase()); i++) name = label + "_" + i;
    this.parameterNames.add(name.toLowerCase());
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
  ) {
    return this.feature("extrude", name, {
      sketch,
      operation,
      profiles: { type: "all" },
      extent: {
        distance,
        convention: "total_distance",
        direction: negative ? "negative" : "positive",
        taper: taper ? String(taper) : undefined,
      },
    });
  }

  async save(name: string, base?: Uint8Array) {
    const document = {
      format: "solidcraft/79",
      name,
      units: "mm",
      params: this.params,
      features: this.features,
      next_id: this.features.length + 1,
    };
    const files: Record<string, Uint8Array> = {
      "container.json": strToU8(JSON.stringify({ format: "solidcraft-container/1" })),
    };
    if (base) {
      // The container requires content-addressed STEP blobs. On non-secure
      // HTTP origins SolidCraft also accepts a self-contained JSON .sc.
      if (!globalThis.crypto?.subtle) {
        this.features[0].step = new TextDecoder().decode(base);
        return strToU8(JSON.stringify(document)).buffer;
      }
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", base.slice()));
      const key = "blobs/" + Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("") + ".step";
      this.features[0].step_blob = key;
      files[key] = base;
    }
    files["document.json"] = strToU8(JSON.stringify(document));
    return zipSync(files).buffer;
  }
}
