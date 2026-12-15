import { isProfile, isStandalone, type Entity, type Pt, type Sketch } from "../model";
import { expandSketch } from "../sketchGenerators";
import { joinedMirrorOutline, sketchGeometry } from "../sketchGeometry";
import { moduleCenterInSketch, resolveParameters } from "../sketchParameters";
import { textLink } from "./text";
import { Profile } from "./design";
import type { Parameters } from "./parameters";

type Geometry = { points: Map<string, number>; curves: number[] };

export function sketchProfile(params: Parameters, sketch: Sketch) {
  const { design, project } = params;
  const { mode, presets } = project;
  const center = moduleCenterInSketch(sketch.face, presets[mode], mode);
  const formula = params.sketch(sketch);
  const profile = new Profile();
  const geometry = new Map<string, Geometry>();
  const rules = sketch.relations ?? [];
  const notice = () => design.warnings.add("Some sketch constraints are stored at their solved positions.");
  function dimension(type: string, refs: Record<string, number>, value: number, expr = String(value)) {
    profile.constrain(type, { ...refs, value, param: design.dimensionParam(expr) });
  }

  let entities = sketch.entities;
  if (sketch.generators?.length) {
    const { values } = resolveParameters(sketch.variables ?? [], rules, presets[mode], mode);
    entities = expandSketch(entities, sketch.generators, values, center).all;
    design.warnings.add("Generated copies are independent sketch geometry.");
  }

  // Connected paths share point indices, including individually drawn edges.
  const pathNodes = new Map<string, number>();
  const bounds: [number, number, number, number][] = [];
  function node(pos: Pt) {
    const key = pos.map((v) => Math.round(v * 1e6)).join(",");
    if (!pathNodes.has(key)) pathNodes.set(key, profile.point(pos));
    return pathNodes.get(key)!;
  }

  function draw(e: Entity, mirror?: 0 | 1) {
    if (e.kind === "text") {
      if (!e.construction) textLink(design, profile, e.text, reflect([e.x, e.y]), e.size, e.font, e.align);
      return;
    }
    const points = new Map<string, number>(),
      curves: number[] = [];
    if (mirror === undefined) geometry.set(e.id, { points, curves });
    function reflect(pos: Pt): Pt {
      if (mirror === undefined) return pos;
      const copy: Pt = [...pos];
      copy[mirror] = center[mirror] * 2 - pos[mirror];
      return copy;
    }
    const { handles, curves: edges } = sketchGeometry(e);
    if (isProfile(e)) {
      const pts = handles.map((h) => reflect(h.point));
      const xs = pts.map((p) => p[0]),
        ys = pts.map((p) => p[1]);
      const x0 = Math.min(...xs),
        x1 = Math.max(...xs),
        y0 = Math.min(...ys),
        y1 = Math.max(...ys);
      if (bounds.some(([a, b, c, d]) => x0 < c && x1 > a && y0 < d && y1 > b))
        design.warnings.add("Check overlapping profiles in SolidCraft. Inner outlines can become holes.");
      bounds.push([x0, y0, x1, y1]);
    }
    const seam =
      sketch.mirrorAxis && !e.construction
        ? joinedMirrorOutline(e, sketch.mirrorAxis, center)?.seamEdges
        : undefined;
    function handle(id: string) {
      if (!points.has(id)) {
        const pos = reflect(handles.find((h) => h.id === id)!.point);
        points.set(id, e.kind === "path" || seam ? node(pos) : profile.point(pos));
      }
      return points.get(id)!;
    }
    const simple = !rules.some(
      (r) => r.a.entity === e.id || ("b" in r && "entity" in r.b && r.b.entity === e.id),
    );
    if (e.projection) design.warnings.add("Projected edges are independent sketch geometry.");
    // Keep an unconstrained regular polygon regular when a socket is
    // resized. Use the same angle convention as Gridform (degrees).
    if (simple && e.kind === "polygon" && mirror === undefined && !seam) {
      const x = design.parameter("PolygonX", e.x);
      const y = design.parameter("PolygonY", e.y);
      const radius = design.parameter("PolygonRadius", e.radius);
      const angle = design.parameter("PolygonAngle", e.angle);
      for (let i = 0; i < e.sides; i++) {
        const vertex = handle("vertex" + i);
        const at = angle + " + " + (360 * i) / e.sides;
        profile.points[vertex].fixed = true;
        profile.points[vertex].exprs = {
          x: `${x} + ${radius}*cos(${at})`,
          y: `${y} + ${radius}*sin(${at})`,
        };
      }
    }
    if (e.kind === "circle" || e.kind === "ellipse") {
      const c = handle("center");
      if (e.kind === "circle") {
        const index = profile.curve("circle", { c, r: e.radius }, e.construction);
        curves.push(index);
        if (simple) dimension("radius", { c: index }, e.radius, design.parameter("CircleRadius", e.radius));
      } else {
        const wide = e.width >= e.height;
        curves.push(
          profile.curve(
            "ellipse",
            {
              c,
              m: handle(wide ? "rim0" : "rim1"),
              r: Math.min(e.width, e.height) / 2,
            },
            e.construction,
          ),
        );
      }
    } else {
      for (const [i, edge] of edges.entries()) {
        if (edge.kind === "ellipse" || seam?.has(i)) continue;
        const a = handle(edge.ends[0]),
          b = handle(edge.ends[1]);
        if (edge.kind === "arc") {
          const c = profile.point(reflect(edge.center));
          const reverse = edge.sweep < 0 !== (mirror !== undefined);
          curves[i] = profile.curve(
            "arc",
            reverse ? { a: b, b: a, c, reversed: true } : { a, b, c },
            e.construction,
          );
          if (edges.length === 1 && !isStandalone(e) && !seam)
            profile.curve("line", { a: b, b: a }, e.construction);
        } else {
          curves[i] = profile.curve("line", { a, b }, e.construction);
          if (e.kind === "rect") profile.constrain(i % 2 ? "vertical" : "horizontal", { l: curves[i] });
        }
      }
      if (e.kind === "rect" && !seam) {
        const l = profile.curve("line", { a: handle("corner0"), b: handle("corner2") }, true);
        profile.constrain("midpoint", { l, p: handle("center") });
        if (simple) {
          dimension("length", { l: curves[0] }, e.width, design.parameter("RectangleWidth", e.width));
          dimension("length", { l: curves[1] }, e.height, design.parameter("RectangleHeight", e.height));
        }
      }
    }
    if (simple && points.has("center")) {
      const q = handle("center");
      const [x, y] = profile.points[q].pos;
      dimension("distance_x", { p: 0, q }, Math.abs(x));
      dimension("distance_y", { p: 0, q }, Math.abs(y));
    }
  }

  for (const entity of entities) {
    draw(entity);
    if (sketch.mirrorAxis && !entity.construction) {
      const axis = sketch.mirrorAxis === "horizontal" ? 1 : 0;
      if (
        entity.kind !== "path" &&
        Math.abs((axis ? entity.y : entity.x) - center[axis]) < 1e-7 &&
        ["rect", "circle", "ellipse"].includes(entity.kind)
      )
        continue;
      draw(entity, axis);
      design.warnings.add("Mirrored sketch geometry is independently editable.");
    }
  }

  for (const r of rules) {
    const g = geometry.get(r.a.entity);
    const p = "handle" in r.a ? g?.points.get(r.a.handle) : undefined;
    const c = "curve" in r.a ? g?.curves[r.a.curve] : undefined;
    if (
      (r.kind === "radius" || r.kind === "diameter") &&
      c !== undefined &&
      ["circle", "arc"].includes(String(profile.curves[c].type))
    ) {
      dimension(r.kind, { c }, r.value, formula(r));
    } else if (
      (r.kind === "xPosition" || r.kind === "yPosition" || r.kind === "centerline") &&
      p !== undefined
    ) {
      const x = r.kind === "centerline" ? r.b.axis === "vertical" : r.kind === "xPosition";
      const offset = center[x ? 0 : 1];
      const expr = r.kind === "centerline" ? "0" : formula(r);
      dimension(
        x ? "distance_x" : "distance_y",
        { p: 0, q: p },
        Math.abs(profile.points[p].pos[x ? 0 : 1]),
        `abs(${offset} + (${expr}))`,
      );
    } else if (p !== undefined && "b" in r && "handle" in r.b) {
      const q = geometry.get(r.b.entity)?.points.get(r.b.handle);
      if (q === undefined) notice();
      else if (p === q) continue;
      else if (r.kind === "distance") {
        const type =
          r.mode === "horizontal" ? "distance_x" : r.mode === "vertical" ? "distance_y" : "distance";
        dimension(type, { p, q }, r.value, formula(r));
      } else if (r.kind === "horizontal" || r.kind === "vertical" || r.kind === "coincident") {
        dimension(
          r.kind === "horizontal" ? "distance_y" : r.kind === "vertical" ? "distance_x" : "distance",
          { p, q },
          0,
        );
      } else notice();
    } else if (r.kind === "fix" && p !== undefined) {
      profile.points[p].fixed = true;
    } else if (
      "b" in r &&
      "curve" in r.b &&
      c !== undefined &&
      ["parallel", "perpendicular", "equal", "tangent"].includes(r.kind)
    ) {
      const b = geometry.get(r.b.entity)?.curves[r.b.curve];
      if (b === undefined) notice();
      else profile.constrain(r.kind, { a: c, b });
    } else notice();
  }
  return profile;
}
