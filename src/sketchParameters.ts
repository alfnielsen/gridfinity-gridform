import { socketHeight } from "./gridFeatures";
import { activeFloor, hardwareLayout, printedFeetRise } from "./gridHardware";
import {
  boxSettings,
  cross,
  dot,
  gridPitch,
  planeX,
  rad,
  stackingLipHeight,
  type FaceRef,
  type Mode,
  type Params,
  type Pt,
  type Relation,
  type SketchVariable,
  type Vec,
} from "./model";

export type Dimension = Extract<Relation, { value: number }>;

export function binParameters(p: Params, mode: Mode) {
  const clearance = mode === "grid" ? 0 : 0.5;
  return {
    binWidth: p.cols * gridPitch - clearance,
    binDepth: p.rows * gridPitch - clearance,
    binHeight:
      mode === "grid"
        ? socketHeight
        : p.units * 7 +
          (boxSettings(p, mode).topEdge === "stackable" ? stackingLipHeight : 0),
    gridPitch,
  };
}

// Project the nominal module center onto the sketch plane. A floor and
// printed feet raise the grid sockets without changing their dimensions.
export function moduleCenterInSketch(face: FaceRef, p: Params, mode: Mode): Pt {
  const baseZ =
    mode === "grid"
      ? (activeFloor(p)?.thickness ?? 0) + printedFeetRise(hardwareLayout(p))
      : 0;
  const height = binParameters(p, mode).binHeight;
  const delta: Vec = [
    -face.origin[0],
    -face.origin[1],
    baseZ + height / 2 - face.origin[2],
  ];
  const u = planeX(face.normal),
    v = cross(face.normal, u);
  return [dot(delta, u), dot(delta, v)];
}

const functions = new Map<string, (n: number) => number>([
  ["sqrt", Math.sqrt],
  ["abs", Math.abs],
  ["round", Math.round],
  ["sin", (n) => Math.sin(rad(n))],
  ["cos", (n) => Math.cos(rad(n))],
  ["tan", (n) => Math.tan(rad(n))],
]);
const number = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/;
const identifier = /^[a-zA-Z_][a-zA-Z_0-9]*/;

// Parse only arithmetic. Never execute a saved sketch expression as code.
// Values use the sketch's native units, millimeters and degrees.
export function evaluateExpression(
  source: string,
  lookup: (name: string) => number,
) {
  if (source.length > 512) throw Error("Expression is too long.");
  let remaining = source.trim();
  function take(token: string) {
    if (!remaining.startsWith(token)) return false;
    remaining = remaining.slice(token.length).trimStart();
    return true;
  }
  function brackets() {
    const n = sum();
    if (!take(")")) throw Error("Missing closing parenthesis.");
    return n;
  }
  function primary(): number {
    if (take("(")) return brackets();
    const literal = number.exec(remaining)?.[0];
    if (literal) {
      take(literal);
      const suffix = /^(?:mm\b|deg\b|°)/.exec(remaining)?.[0];
      if (suffix) take(suffix);
      return Number(literal);
    }
    const name = identifier.exec(remaining)?.[0];
    if (!name) throw Error("Expected a number or parameter name.");
    take(name);
    if (name === "pi") return Math.PI;
    const fn = functions.get(name);
    if (!fn) return lookup(name);
    if (!take("(")) throw Error("Use parentheses after " + name + ".");
    return fn(brackets());
  }
  function power(): number {
    if (take("-")) return -power();
    if (take("+")) return power();
    const base = primary();
    return take("^") ? base ** power() : base;
  }
  function product() {
    let n = power();
    while (true) {
      if (take("*")) n *= power();
      else if (take("/")) {
        const d = power();
        if (d === 0) throw Error("Cannot divide by zero.");
        n /= d;
      } else return n;
    }
  }
  function sum(): number {
    let n = product();
    while (true) {
      if (take("+")) n += product();
      else if (take("-")) n -= product();
      else return n;
    }
  }
  const value = sum();
  if (remaining)
    throw Error("Unexpected input “" + remaining.slice(0, 20) + "”.");
  if (!Number.isFinite(value)) throw Error("Expected a finite result.");
  return value;
}

export function dimensionBounds(r: Dimension) {
  const angle = r.kind === "angle" || r.kind === "lineAngle";
  const min =
    r.kind === "lineAngle"
      ? -180
      : r.kind === "xPosition" || r.kind === "yPosition"
        ? -10000
        : r.kind === "diameter" || r.kind === "radius"
          ? 0.01
          : 0;
  return { min, max: angle ? 180 : 10000, unit: angle ? "°" : " mm" };
}

function checkDimension(r: Dimension, value: number) {
  const { min, max, unit } = dimensionBounds(r);
  if (!Number.isFinite(value) || value < min || value > max)
    throw Error("Expected a value between " + min + " and " + max + unit + ".");
}

// A single namespace permits forward references between variables and
// dimensions. Values are cached per evaluation, never across rebuilds.
export function resolveParameters(
  variables: SketchVariable[],
  rules: Relation[],
  params: Params,
  mode: Mode = "custom",
) {
  const values = new Map(Object.entries(binParameters(params, mode)));
  const definitions = new Map<string, string>();
  function define(name: string, expression: string) {
    if (!name || identifier.exec(name)?.[0] !== name)
      throw Error(
        "Use a name starting with a letter or underscore, followed by letters, digits or underscores.",
      );
    if (
      values.has(name) ||
      functions.has(name) ||
      ["mm", "deg", "pi"].includes(name)
    )
      throw Error("“" + name + "” is reserved.");
    if (definitions.has(name))
      throw Error("Duplicate parameter “" + name + "”.");
    definitions.set(name, expression);
  }
  for (const v of variables) define(v.name, v.expression);
  for (const r of rules)
    if ("value" in r && r.name) define(r.name, r.expression ?? String(r.value));
  const pending = new Set<string>();
  function lookup(name: string): number {
    const old = values.get(name);
    if (old !== undefined) return old;
    const expression = definitions.get(name);
    if (expression === undefined)
      throw Error("Unknown parameter “" + name + "”.");
    if (pending.has(name))
      throw Error("Circular reference through “" + name + "”.");
    pending.add(name);
    const value = evaluateExpression(expression, lookup);
    pending.delete(name);
    values.set(name, value);
    return value;
  }
  for (const name of definitions.keys()) {
    try {
      lookup(name);
    } catch (error) {
      throw Error(name + " — " + (error as Error).message);
    }
  }
  const relations = rules.map((r, i) => {
    if (!("value" in r) || r.expression === undefined) return r;
    try {
      const value = r.name
        ? lookup(r.name)
        : evaluateExpression(r.expression, lookup);
      checkDimension(r, value);
      return value === r.value ? r : { ...r, value };
    } catch (error) {
      throw Error("Dimension " + (i + 1) + " — " + (error as Error).message);
    }
  });
  return { values, relations };
}

// Suppress solver noise in the table without rounding the stored dimension
// when only its name is edited.
export function dimensionText(r: Dimension) {
  return r.expression ?? String(Number(r.value.toFixed(5)));
}

// Keep simple numeric dimensions directly editable in the sidebar.
export function dimensionInput(
  r: Dimension,
  name: string,
  source: string,
): Dimension {
  const text = source.trim();
  if (text === dimensionText(r))
    return { ...r, name: name.trim() || undefined };
  const literal = text.replace(/^[+-]/, "");
  const numeric = number.exec(literal)?.[0] === literal;
  const value = numeric ? Number(text) : r.value;
  if (numeric) checkDimension(r, value);
  return {
    ...r,
    name: name.trim() || undefined,
    expression: numeric ? undefined : text,
    value,
  };
}
