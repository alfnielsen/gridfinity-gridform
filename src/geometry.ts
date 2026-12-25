import { boxInterior } from "./wallFeatures";
import { insertColor, labelInsert } from "./removableLabel";
import { buildStock } from "./partGeometry";
import { angledPocketTool } from "./pocket";
import { findFinishEdge, finishEdges } from "./finishEdges";
import { expandSketch, projectEdge } from "./sketchGenerators";
import { hookArcs } from "./handleHook";
import { moduleCenterInSketch, resolveParameters } from "./sketchParameters";
import { cellCenters, labelPosition, presetSolid, type PresetKernel } from "./presetSolid";
import {
  basicFaceExtrusion, Vector,
  draw,
  drawCircle,
  drawEllipse,
  drawRectangle,
  drawText,
  getFont,
  iterTopo,
  loft,
  makeBox,
  makeCompound,
  makeCylinder,
  makeFace,
  revolution,
  measureArea,
  measureVolume,
  Plane,
  type Drawing,
  type Face,
  type Shape3D,
} from "replicad";
import {
  stepsFor,
  angledPocket,
  boxSettings,
  defaultFont,
  letteringColor,
  isProfile,
  cross,
  dot,
  planeX,
  polygonPoints,
  paneColor,
  segmentAt,
  stepName,
  type Entity,
  type EdgeRef,
  type Finish,
  type FaceRef,
  type FeatureGeometry,
  type LabelLettering,
  type Project,
  type Pt,
  type Vec,
} from "./model";

import {
  joinedMirrorOutline,
  type OutlineEdge,
  sketchGeometry,
  projectBoundary,
  outlineFromBoundary,
} from "./sketchGeometry";
import { edgeLoops } from "./sketchProfiles";
import { solveSketch } from "./sketchConstraints";
import type { Boundary, Sketch } from "./model";
const rect = (w: number, h: number, r: number) =>
  drawRectangle(w, h, r).blueprint;
function profile(sections: [number, number, number, number][]) {
  return loft(
    sections.map(([w, h, r, z]) => rect(w, h, r).sketchOnPlane("XY", z).wire),
    { ruled: true },
  );
}
const prism = (w: number, h: number, r: number, z: number, depth: number) =>
  rect(w, h, r).sketchOnPlane("XY", z).extrude(depth);
export type BodyOperation =
  | { kind: "add"; name: string; tool: Shape3D; previous: Shape3D; color?: string }
  | { kind: "region"; name: string; color?: string; tool: Shape3D }
  | { kind: "material"; name: string; pane?: boolean; tool: Shape3D; color: string }
  | { kind: "cut" | "intersect"; tool: Shape3D };

function letterTab(
  operations: BodyOperation[] | undefined,
  body: Shape3D,
  label: LabelLettering,
  textSpan: Pt,
  shelfFront: number,
  shelfBack: number,
  z: number,
  cavityFloor: number,
  insert = false,
) {
  const fontFamily = label.font ?? defaultFont;
  const { text, x, y } = labelPosition(getFont(fontFamily), label, textSpan, shelfFront, shelfBack, z, cavityFloor);
  const raised = label.style === "raised";
  const tool = drawText(text, { fontSize: label.fontSize, fontFamily })
    .translate(x, y)
    .sketchOnPlane("XY", z)
    .extrude(raised ? label.height : -label.height) as Shape3D;
  if (label.style === "colored") {
    // The flush assembly has the original outline. Reserve the engraved volume
    // as a material region so downstream cuts can trim the inlay as well.
    operations?.push({
      kind: "material",
      name: "Colored lettering",
      tool: insert ? tool : body.intersect(tool) as Shape3D,
      color: letteringColor(label),
    });
    return body;
  }
  if (raised)
    operations?.push({
      kind: "add",
      name: "Raised lettering",
      color: label.material ? letteringColor(label) : undefined,
      tool,
      previous: body,
    });
  return raised ? body.fuse(tool) : body.cut(tool);
}
// Round both face perimeters, including the inside of a grip, before attachment.
function roundHandle(part: Shape3D, fillet: number) {
  return fillet
    ? part.fillet(edge => Math.abs(edge.startPoint.z - edge.endPoint.z) < 1e-6 ? fillet : null)
    : part;
}

const cad: Omit<PresetKernel<Shape3D>, "pane"> = {
  prism, profile, block: makeBox, cylinder: makeCylinder,
  handleBend(width, depth, fillet, radius, angle) {
    const section = rect(width, depth, fillet).sketchOnPlane("XY");
    const face = makeFace(section.wire);
    try {
      return revolution(face, [0, -radius - depth / 2, 0], [1, 0, 0], angle)
        .translate([0, -depth / 2, 0]);
    } finally {
      face.delete();
      section.delete();
    }
  },
  hookArm(profile, depth, fillet) {
    const { root, inside, end, outside } = hookArcs(profile);
    const pen = draw(root(0))
      .threePointsArcTo(root(1), root(0.5))
      .lineTo(inside(0));
    if (profile.angle) pen.threePointsArcTo(inside(1), inside(0.5));
    pen.threePointsArcTo(end(1), end(0.5));
    if (profile.angle) pen.threePointsArcTo(outside(1), outside(0.5));
    const outline = pen.close();
    return roundHandle(outline.sketchOnPlane("XY").extrude(depth) as Shape3D, fillet);
  },
  handlePrism(w, h, r, depth, fillet, opening) {
    const blank = (width: number, height: number, radius: number, z: number, length: number) =>
      width === 2 * radius && height === 2 * radius
        ? makeCylinder(radius, length, [0, 0, z])
        : prism(width, height, radius, z, length);
    let part: Shape3D = blank(w, h, r, 0, depth);
    if (opening) {
      const { width, height, radius, y } = opening;
      part = part.cut(blank(width, height, radius, -0.5, depth + 1).translate([0, y, 0]));
    }
    return roundHandle(part, fillet);
  },
  frustum(bottom, top, height, z) {
    return loft([
      drawCircle(bottom).blueprint.sketchOnPlane("XY", z).wire,
      drawCircle(top).blueprint.sketchOnPlane("XY", z + height).wire,
    ], { ruled: true });
  },
  copyAt: (shape, offset) => shape.clone().translate(offset),
  rotateX: (shape, degrees) => shape.rotate(degrees, [0, 0, 0], [1, 0, 0]),
  rotateZ: (shape, degrees) => shape.rotate(degrees, [0, 0, 0], [0, 0, 1]),
  translate: (shape, x, y, z) => shape.translate(x, y, z),
  fuse: (shape, tool) => shape.fuse(tool),
  intersect: (shape, tool) => shape.intersect(tool) as Shape3D,
  cut: (shape, tool) => shape.cut(tool),
  group: shapes => makeCompound(shapes) as Shape3D,
  repeat(p, _part, build) {
    const tool = build();
    const copies = cellCenters(p).map(([x, y]) => tool.clone().translate(x, y, 0));
    return copies.length === 1 ? copies[0] : this.group(copies);
  },
  sidePrism(path, x, depth) {
    const pen = draw(path[0] as Pt);
    for (const segment of path.slice(1)) {
      if ("end" in segment) pen.threePointsArcTo(segment.end, segment.mid);
      else pen.lineTo(segment);
    }
    return pen.close().sketchOnPlane("YZ", x).extrude(depth) as Shape3D;
  },
  letter: (...args) => letterTab(undefined, ...args),
};

// Keep the removable insert out of the box's feature history and Booleans.
// Use its fitted coordinates for inspection and separate STEP exports.
export type InsertPart = { name: string; shape: Shape3D; color?: string };
export function buildInserts(doc: Project, materials = false, preview = false) {
  const { mode } = doc;
  if (mode === "grid" || doc.stock) return [];
  const p = doc.presets[mode];
  const { insert } = boxInterior(p, mode);
  if (!insert || (preview && p.hideLabelInsert)) return [];
  return insert.slots.map(slot => {
    const place = (part: Shape3D) => part.clone().rotate(insert.angle, [0, 0, 0], [1, 0, 0])
      .translate([slot.x, insert.y, insert.z]);
    const ops: BodyOperation[] = [];
    const plate = labelInsert(p, insert, slot, {
      sidePrism: cad.sidePrism, rotateZ: cad.rotateZ,
      letter: (...args) => letterTab(materials ? ops : undefined, ...args, true),
    }).simplify();
    const parts: InsertPart[] = [];
    if (materials) {
      // Only an inlay needs a cut. Raised letters sit above the blank.
      const letters = ops[0];
      let base = plate;
      if (letters?.kind === "material" || letters?.kind === "add") {
        base = letters.kind === "material" ? plate.cut(letters.tool) : letters.previous;
        parts.push({ name: letters.name + slot.suffix, color: letters.color, shape: place(letters.tool) });
      }
      parts.push({ name: "Label insert" + slot.suffix, color: insertColor(p), shape: place(base) });
    }
    return { shape: place(plate), parts };
  });
}

export function buildInsert(doc: Project, parts?: InsertPart[], preview = false) {
  const plates = buildInserts(doc, !!parts, preview);
  for (const plate of plates) parts?.push(...plate.parts);
  return plates.length > 1 ? cad.group(plates.map(plate => plate.shape)) : plates[0]?.shape;
}

export function withInsert(doc: Project, box: Shape3D, parts?: InsertPart[]) {
  const plate = buildInsert(doc, parts, true);
  // makeCompound consumes its inputs. Keep the original box for picking
  // finishes and rendering its own material regions.
  return plate ? cad.group([box.clone(), plate]) : box;
}

function drawOutline(edges: OutlineEdge[]): Drawing {
  const pen = draw(edges[0].a);
  for (const edge of edges) {
    if (edge.kind === "arc") pen.threePointsArcTo(edge.b, edge.mid);
    else {
      // Distinguish an explicit chord from the arc with the same endpoints.
      if (edges.length === 2)
        pen.lineTo([(edge.a[0] + edge.b[0]) / 2, (edge.a[1] + edge.b[1]) / 2]);
      pen.lineTo(edge.b);
    }
  }
  return pen.close();
}

function drawing(e: Entity): Drawing {
  switch (e.kind) {
    case "rect":
      return drawRectangle(e.width, e.height).translate(e.x, e.y);
    case "ellipse":
      return drawEllipse(e.width / 2, e.height / 2).translate(e.x, e.y);
    case "circle":
      return drawCircle(e.radius).translate(e.x, e.y);
    case "text": {
      const fontFamily = e.font ?? defaultFont;
      // Match SVG text-anchor using the advance, including kerning and spaces.
      const width = getFont(fontFamily).getAdvanceWidth(e.text, e.size);
      const offset =
        e.align === "right" ? width : e.align === "center" ? width / 2 : 0;
      return drawText(e.text, { fontSize: e.size, fontFamily }).translate(
        e.x - offset,
        e.y,
      );
    }
    case "polygon": {
      const [first, ...rest] = polygonPoints(e),
        pen = draw(first);
      rest.forEach((p) => pen.lineTo(p));
      return pen.close();
    }
    case "path": {
      if (!e.segments.length) throw Error("Add a line or an arc to the path.");
      // Replicad matches shared edges by their endpoints. Split the chord so
      // it can't mistake the arc for that edge when fusing adjacent profiles.
      if (e.segments.length <= 2) {
        const { curves } = sketchGeometry(e);
        const arcs = curves.filter((c) => c.kind === "arc");
        // A single arc has an implicit chord. A drawn chord can come first or last.
        if (arcs.length === 1 && curves.length <= 2) {
          const { a, b, mid } = arcs[0];
          return draw(a)
            .threePointsArcTo(b, mid)
            .lineTo([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
            .close();
        }
      }
      let start: Pt = [e.x, e.y];
      const pen = draw(start);
      for (const s of e.segments) {
        const { mid, end } = segmentAt(start, s);
        if (s.kind === "line") pen.lineTo(end);
        else pen.threePointsArcTo(end, mid);
        start = end;
      }
      return pen.close();
    }
  }
}
function faceInfo(face: Face, index: number): FaceRef {
  return {
    index,
    origin: face.center.toTuple(),
    normal: face.normalAt().normalized().toTuple(),
    surface: face.geomType,
  };
}
function mainSurface(faces: Face[], z: number) {
  return faces
    .filter(
      (f) =>
        f.geomType === "PLANE" &&
        Math.abs(f.center.z - z) < 0.00001 &&
        f.normalAt().normalized().z > 0.99999,
    )
    .sort((a, b) => measureArea(b) - measureArea(a))[0];
}
function movedPoint(point: Vec, oldZ: number | undefined, newZ: number): Vec {
  return [
    point[0],
    point[1],
    point[2] + (oldZ === undefined ? 0 : newZ - oldZ),
  ];
}
function attach(shape: Shape3D, ref: FaceRef, surfaceZ: number): FaceRef {
  const faces = shape.faces;
  const surface = ref.surface ?? "PLANE",
    original = ref.center ?? ref.origin;
  const matches = (f: Face) =>
    f.geomType === surface &&
    (surface !== "PLANE" ||
      dot(f.normalAt().normalized().toTuple(), ref.normal) > 0.99999);
  const candidates = faces
    .map((face, index) => ({ face, index }))
    .filter(({ face }) => matches(face));
  const target = movedPoint(original, ref.surfaceZ, surfaceZ);
  const at = (point: Vec) =>
    candidates.filter(
      ({ face }) => distance(face.center.toTuple(), point) < 0.001,
    );
  const moved = at(target),
    exact = at(original);
  const deck = ref.boxSurface ? mainSurface(faces, surfaceZ) : undefined;
  const match = ref.boxSurface
    ? candidates.find(({ face }) => deck && face.isSame(deck))
    : moved.length === 1
      ? moved[0]
      : exact.length === 1
        ? exact[0]
        : (candidates.find((f) => f.index === ref.index) ??
          (candidates.length === 1 ? candidates[0] : null));
  if (!match)
    throw Error(
      "The supporting face changed. Recreate this sketch on the new face.",
    );
  const { face, index } = match,
    info = faceInfo(face, index);
  info.surfaceZ = surfaceZ;
  if (surface === "PLANE") {
    if (
      ref.boxSurface ||
      (Math.abs(info.origin[2] - surfaceZ) < 0.00001 &&
        info.normal[2] > 0.99999 &&
        mainSurface(faces, surfaceZ)?.isSame(face))
    ) {
      return {
        ...info,
        boxSurface: true,
        center: info.origin,
        origin: [ref.origin[0], ref.origin[1], surfaceZ],
      };
    }
    return info;
  }
  // Recover the exact tangent plane from the picked mesh position. Translating
  // the pick with its face also supports edits to an upstream pocket depth.
  const projected = ref.origin.map(
    (v, i) => v + info.origin[i] - original[i],
  ) as Vec;
  const [u, v] = face.uvCoordinates(projected),
    limits = face.UVBounds;
  const origin = face
    .pointOnSurface(
      (u - limits.uMin) / (limits.uMax - limits.uMin),
      (v - limits.vMin) / (limits.vMax - limits.vMin),
    )
    .toTuple();
  return {
    ...info,
    center: info.origin,
    origin,
    normal: face.normalAt(origin).normalized().toTuple(),
  };
}
function distance(a: Vec, b: Vec) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
// A tangent profile needs an entry plane beyond the local curvature: a
// cylinder and a cutter that touch on a single line make a pinched STL.
function surfaceRange(
  face: Face,
  plane: Plane,
  profile: Drawing,
): [number, number] {
  if (face.geomType === "PLANE") return [0, 0];
  const [[u0, v0], [u1, v1]] = profile.boundingBox.bounds;
  const mesh = face.mesh({ tolerance: 0.02, angularTolerance: 0.09 });
  const axes = [plane.xDir, plane.yDir, plane.zDir].map((a) => a.toTuple());
  const center = plane.origin.toTuple(),
    points: Vec[] = [];
  for (let i = 0; i < mesh.vertices.length; i += 3) {
    const delta = mesh.vertices
      .slice(i, i + 3)
      .map((v, j) => v - center[j]) as Vec;
    points.push(axes.map((axis) => dot(axis, delta)) as Vec);
  }
  let min = 0,
    max = 0;
  for (let i = 0; i < mesh.triangles.length; i += 3) {
    const tri = mesh.triangles.slice(i, i + 3).map((id) => points[id]);
    if (
      tri.every((p) => p[0] < u0) ||
      tri.every((p) => p[0] > u1) ||
      tri.every((p) => p[1] < v0) ||
      tri.every((p) => p[1] > v1)
    )
      continue;
    const [a, b, c] = tri;
    if (
      cross(
        b.map((v, j) => v - a[j]) as Vec,
        c.map((v, j) => v - a[j]) as Vec,
      )[2] <= 0
    )
      continue;
    min = Math.min(min, ...tri.map((p) => p[2]));
    max = Math.max(max, ...tri.map((p) => p[2]));
  }
  return [min - 0.05, max + 0.05];
}
// A new rim or label can change OpenCascade's edge order and trim an end
// of the surface. Match the saved perimeter in face coordinates before solving.
function surfaceReferences(
  sketch: Sketch,
  boundary: Boundary[],
  boxSurface?: boolean,
) {
  const relations = sketch.relations ?? [],
    previous = sketch.boundary;
  if (
    !previous?.length ||
    (!relations.some((r) => "b" in r && "edge" in r.b) &&
      !sketch.entities.some((e) => e.projection))
  )
    return { relations, entities: sketch.entities };
  function bounds(points: Pt[]) {
    let left = Infinity,
      right = -Infinity,
      front = Infinity,
      back = -Infinity;
    for (const [x, y] of points) {
      left = Math.min(left, x);
      right = Math.max(right, x);
      front = Math.min(front, y);
      back = Math.max(back, y);
    }
    return [left, right, front, back];
  }
  function signatures(edges: Boundary[]) {
    const [left, right, front, back] = bounds(edges.flatMap((e) => e.points));
    const w = right - left || 1,
      h = back - front || 1;
    return edges.map((edge) => {
      const [x0, x1, y0, y1] = bounds(edge.points);
      const first = edge.points[0],
        last = edge.points.at(-1)!;
      return {
        edge,
        box: [
          (x0 - left) / w,
          (x1 - left) / w,
          (y0 - front) / h,
          (y1 - front) / h,
        ],
        angle: Math.atan2(last[1] - first[1], last[0] - first[0]),
      };
    });
  }
  const old = signatures(previous),
    current = signatures(boundary);
  function match(target: { edge: number; type: string }) {
    const from = old.find(
      (g) => g.edge.index === target.edge && g.edge.type === target.type,
    );
    if (!from) throw Error("The referenced surface edge is missing.");
    const candidates = current
      .filter(
        (g) =>
          g.edge.type === target.type &&
          (target.type !== "LINE" ||
            Math.abs(Math.sin(g.angle - from.angle)) < 0.01),
      )
      .map((g) => ({
        index: g.edge.index,
        error: Math.max(...g.box.map((v, i) => Math.abs(v - from.box[i]))),
      }))
      .sort((a, b) => a.error - b.error);
    const best = candidates[0];
    if (
      !best ||
      best.error > 0.3 ||
      (candidates[1] &&
        Math.abs(best.error - candidates[1].error) < 1e-6 &&
        best.index !== target.edge)
    )
      throw Error(
        "The referenced surface edge changed. Select the edge again.",
      );
    return boundary.find((edge) => edge.index === best.index)!;
  }
  return {
    relations: relations.map((r) => {
      if (
        !boxSurface ||
        (r.kind !== "distance" && r.kind !== "circleGap" && r.kind !== "tangent" &&
          r.kind !== "perpendicular") ||
        !("edge" in r.b)
      ) return r;
      return { ...r, b: { ...r.b, edge: match(r.b).index } };
    }),
    entities: sketch.entities.map((e) =>
      e.projection ? projectEdge(match(e.projection), e) : e,
    ),
  };
}
// OC keeps the identity of untouched faces. A boolean may also split a
// support plane, e.g. the top around a pocket. Keep that plane's old owner.
function trackFaces(features: FeatureGeometry) {
  let planes = new Map<number, string>();
  return (shape: Shape3D, id: string) => {
    const faces = shape.faces;
    const retained = new Set(faces.map(face => face.hashCode));
    const replaced = new Map<string, string>();
    // A surviving coplanar face is a different feature, e.g. two pockets
    // of equal depth. Only look for replacements of faces that disappeared.
    for (const [hash, key] of planes) {
      if (!retained.has(hash)) replaced.set(key, features.owners[hash]);
    }
    const next = new Map<number, string>();
    const owners: Record<number, string> = {};
    for (const face of faces) {
      const hash = face.hashCode;
      let owner = features.owners[hash];
      if (face.geomType === "PLANE") {
        let key = planes.get(hash);
        if (!key) {
          const n = face.normalAt().toTuple();
          key = [...n, dot(n, face.center.toTuple())]
            .map(v => Math.round(v * 1e5)).join("/");
        }
        owner ??= replaced.get(key) ?? id;
        next.set(hash, key);
      }
      owners[hash] = owner ?? id;
    }
    features.owners = owners;
    planes = next;
  };
}

// A live edit can reuse the same input solid for every size and selection.
export function finishShape(
  shape: Shape3D, s: Finish, surfaceZ: number, features?: FeatureGeometry,
  capture?: (id: string, points: Vec[]) => void,
) {
  const edges = shape.edges;
  // Resolve the entire selection before modifying the topology, so
  // adjacent edges share one corner treatment in OpenCascade.
  const resolvedEdges = finishEdges(s).map(ref => {
    const edge = findFinishEdge(ref, surfaceZ, edges, e => ({
      type: e.geomType, midpoint: e.pointAt(0.5).toTuple(),
    }));
    if (!edge) throw Error("The selected edge changed. Select it again.");
    return edge;
  });
  capture?.(s.id, resolvedEdges.map(e => e.pointAt(0.5).toTuple()));
  const selected = new Set(resolvedEdges.map(e => e.hashCode));
  if (features) {
    const parents = new Set<string>();
    for (const face of shape.faces) {
      const owner = features.owners[face.hashCode];
      if (owner && owner !== "base" && face.edges.some(e => selected.has(e.hashCode)))
        parents.add(owner);
    }
    if (parents.size) features.supports[s.id] = [...parents];
  }
  const radius = (e: typeof edges[number]) => selected.has(e.hashCode) ? s.size : null;
  return (
    s.kind === "fillet" ? shape.fillet(radius) : shape.chamfer(radius)
  ).simplify();
}

export function buildModel(
  doc: Project,
  resolved?: Record<string, Sketch>,
  operations?: BodyOperation[],
  includeUncoloredRegions = true,
  features?: FeatureGeometry,
  // Capture evaluated references before the next Boolean changes the face.
  references?: {
    finish?(id: string, points: Vec[]): void;
    push(id: string, face: Face, ref: FaceRef): void;
    range(id: string, range: [number, number]): void;
  },
) {
  const p = doc.presets[doc.mode];
  const regions: Extract<BodyOperation, { kind: "region" }>[] = [];
  let shape = doc.stock ? buildStock(doc.stock).simplify() : presetSolid(p, doc.mode, {
    ...cad,
    region: operations && ((name, color, mask) => {
      if (includeUncoloredRegions || color)
        regions.push({ kind: "region", name, color, tool: mask() });
    }),
    letter: (...args) => letterTab(operations, ...args),
    pane(body, tool, side) {
      operations?.push({ kind: "material", name: `Transparent window (${side})`, tool: body.intersect(tool) as Shape3D, pane: true, color: paneColor });
      return body;
    },
  }).simplify();
  // A glass slot can cross lettering on the rear shelf. Trim its material
  // regions to the same finished geometry before replaying custom operations.
  if (p.walls && Object.keys(p.walls).length && p.label && p.lettering?.text.trim() &&
      p.lettering.style !== "engraved" && operations?.length)
    operations.push({ kind: "intersect", tool: shape });
  // Reserve only surviving preset material, before replaying user sketches and cuts.
  for (const region of regions)
    operations?.push({ ...region, tool: shape.intersect(region.tool) as Shape3D });
  const steps=stepsFor(doc);
  if (!steps.length) return shape;
  const surfaceZ=doc.mode==="grid"?0:boxSettings(p,doc.mode).surfaceZ;
  // Retain the source tool, including holes, so patterns follow edits upstream.
  const tools=new Map<string,{solid:Shape3D;add:boolean}>();
  const patterned=new Set(steps.flatMap(s=>s.kind==="pattern" && !s.suppressed?[s.source]:[]));
  const sketches = new Map<
    string,
    { profile: Drawing; plane: Plane; range: [number, number] }
  >();
  const track = features && trackFaces(features);
  track?.(shape, "base");
  const suppressed = new Set<string>();
  function applyTool(tool:Shape3D,add:boolean,name:string){
    const oldVolume=measureVolume(shape);
    const next=(add?shape.fuse(tool):shape.cut(tool)).simplify();
    const volume=measureVolume(next);
    if(!Number.isFinite(volume)||volume<.001 || Math.abs(oldVolume-volume)<.00001)
      throw Error("The profile must intersect the part and leave some material.");
    if(Array.from(iterTopo(next.wrapped,"solid")).length!==1)
      throw Error("This operation would leave disconnected solids.");
    if(add) operations?.push({kind:"add",name,tool,previous:shape});
    else if(operations?.length) operations.push({kind:"cut",tool});
    shape=next;
  }
  for (const [index, s] of steps.entries()) {
    if (s.suppressed || ("sketch" in s && suppressed.has(s.sketch)) || (s.kind==="pattern" && suppressed.has(s.source))) {
      suppressed.add(s.id);
      continue;
    }
    try {
      if (s.kind === "sketch") {
        const face = attach(shape, s.face, surfaceZ);
        if (features) {
          const owner = features.owners[shape.faces[face.index].hashCode];
          if (owner && owner !== "base") features.supports[s.id] = owner;
        }
        const center = moduleCenterInSketch(face, p, doc.mode);
        let entities = s.entities;
        if (resolved || s.relations?.length || s.generators?.length || entities.some(e=>e.projection)) {
          const support = shape.faces[face.index];
          support.mesh({ tolerance: 0.035, angularTolerance: 0.14 });
          const { lines, edgeGroups } = support.meshEdges({
              tolerance: 0.035,
              angularTolerance: 0.14,
            }),
            edges = support.edges;
          const boundary = projectBoundary(
            edges.map((e) => e.hashCode),
            lines,
            edgeGroups,
            Object.fromEntries(edges.map((e) => [e.hashCode, e.geomType])),
            face,
          );
          const refs = surfaceReferences(s, boundary,face.boxSurface);
          const { relations, values } = resolveParameters(
            s.variables ?? [], refs.relations, p, doc.mode,
          );
          entities = solveSketch(
            refs.entities,
            relations,
            boundary,
            undefined,
            center,
          );
          if (resolved)
            resolved[s.id] = {
              ...s,
              relations,
              face,
              entities,
              boundary,
              outline: outlineFromBoundary(boundary),
            };
          if (s.generators?.length)
            entities = expandSketch(entities, s.generators, values, center).all;
        }
        const profiles = entities.filter(isProfile).map((e) => {
          if (!s.mirrorAxis) return drawing(e);
          const joined = joinedMirrorOutline(e, s.mirrorAxis, center);
          if (joined) return drawOutline(joined.edges);
          const original = drawing(e);
          const direction: Pt = s.mirrorAxis === "horizontal" ? [1, 0] : [0, 1];
          return original.fuse(original.mirror(direction, center, "plane"));
        });
        const loops = edgeLoops(entities, s.mirrorAxis, center);
        for (const loop of loops) profiles.push(drawOutline(loop));
        if (!profiles.length) continue;
        const plane = new Plane(face.origin, planeX(face.normal), face.normal);
        const profile = profiles.reduce((a, b) => a.fuse(b));
        if (features) {
          // A display-only tessellation must never invalidate a usable sketch.
          try {
            const placed = profile.sketchOnPlane(plane);
            const patch = "faces" in placed ? placed.faces() : placed.face();
            patch.mesh(meshOptions);
            features.profiles[s.id] = patch.meshEdges(meshOptions).lines;
            if (loops.length) {
              features.profileEdges ??= {};
              features.profileEdges[s.id] = loops.flat().map(edge => edge.id);
            }
          } catch { /* No displayable outline. */ }
        }
        const range = surfaceRange(shape.faces[face.index], plane, profile);
        references?.range(s.id, range);
        sketches.set(s.id, { plane, profile, range });
      } else if (s.kind === "cut" || s.kind === "extrude") {
        const source = sketches.get(s.sketch);
        if (!source)
          throw Error(
            "Choose a sketch with a closed profile for this feature.",
          );
        const entry = s.kind === "cut" ? source.range[1] : source.range[0];
        const start = source.plane.translate(source.plane.zDir.multiply(entry));
        const end = s.kind === "cut" ? -s.depth : s.depth;
        const tool = s.kind === "cut" && s.pocket && angledPocket(s.pocket)
          ? angledPocketTool(source.profile, source.plane, entry, s.depth, s.pocket)
          : source.profile.sketchOnPlane(start).extrude(end - entry) as Shape3D;
        const add=s.kind==="extrude";
        tools.set(s.id,{solid:tool,add});
        applyTool(tool,add,`Extrusion ${index + 1}`);
        track?.(shape,s.id);
      } else if (s.kind==="push"){
        if (!Number.isFinite(s.distance) || Math.abs(s.distance)<.01 || Math.abs(s.distance)>1000)
          throw Error("Choose a non-zero distance up to 1000 mm.");
        const ref=attach(shape,s.face,surfaceZ);
        const face=shape.faces[ref.index];
        if(face.geomType!=="PLANE") throw Error("Choose a planar face.");
        const owner=features?.owners[face.hashCode];
        if(features && owner && owner!=="base") features.supports[s.id]=owner;
        references?.push(s.id, face, ref);
        const tool=basicFaceExtrusion(face, new Vector(ref.normal).multiply(s.distance));
        const add=s.distance>0;
        tools.set(s.id,{solid:tool,add});
        applyTool(tool,add,`Pull ${index+1}`);
        track?.(shape,s.id);
      } else if(s.kind==="pattern"){
        const source=tools.get(s.source);
        if(!source) throw Error("Choose a preceding cut, extrusion, face edit or edge finish.");
        const axis:Vec=[0,0,0];
        axis[s.axis]=1;
        const count=s.layout==="mirror"?2:s.count;
        if(!Number.isInteger(count)||count<2||count>64) throw Error("Use 2 to 64 instances.");
        const step=s.sweep/(Math.abs(s.sweep)===360?count:count-1);
        for(let i=1;i<count;i++){
          const tool=source.solid.clone();
          const copy=s.layout==="mirror"?tool.mirror(axis,s.center)
            :s.layout==="linear"?tool.translate(axis.map(v=>v*s.spacing*i) as Vec)
            :tool.rotate(i*step,s.center,axis);
          applyTool(copy,source.add,`Pattern ${index+1} · ${i+1}`);
        }
        track?.(shape,s.id);
      } else if ("edge" in s) {
        const before = shape;
        shape = finishShape(shape, s, surfaceZ, features, references?.finish);
        if(patterned.has(s.id)){
          const add=measureVolume(shape)>measureVolume(before);
          tools.set(s.id,{solid:add?shape.cut(before):before.cut(shape),add});
        }
        track?.(shape, s.id);
        if (operations?.length)
          operations.push({ kind: "intersect", tool: shape });
      }
    } catch (error) {
      throw Error(
        `Step ${index + 1} · ${s.name || stepName(s.kind)} — ${error instanceof Error ? error.message : "This geometry could not be built. Try a smaller dimension."}`,
      );
    }
  }
  return shape;
}
export const meshOptions = { tolerance: 0.035, angularTolerance: 0.14 };

export function printBodies(
  shape: Shape3D,
  name: string,
  operations: BodyOperation[],
) {
  const parts: { name: string; shape: Shape3D; color?: string; pane?: boolean }[] = [];
  for (const op of operations) {
    if (op.kind === "material") {
      parts.push({ name: op.name, shape: op.tool, color: op.color, pane: op.pane });
    } else if (op.kind === "region") {
      // Panes and lettering already own their material across a rim or shelf.
      const region = parts.reduce((remaining, part) => remaining.cut(part.shape), op.tool);
      if (!iterTopo(region.wrapped, "solid").next().done)
        parts.push({ name: op.name, shape: region, color: op.color });
    } else if (op.kind === "add") {
      // Only newly added material belongs to this part, including on curved supports.
      parts.push({ name: op.name, shape: op.tool.cut(op.previous), color: op.color });
    } else {
      for (let i = parts.length - 1; i >= 0; i--) {
        const part = parts[i];
        const trimmed =
          op.kind === "cut"
            ? part.shape.cut(op.tool)
            : part.shape.intersect(op.tool);
        if (iterTopo(trimmed.wrapped, "solid").next().done) parts.splice(i, 1);
        else part.shape = trimmed as Shape3D;
      }
    }
  }
  let base = shape;
  for (const part of parts) base = base.cut(part.shape);
  if (!iterTopo(base.wrapped, "solid").next().done)
    parts.unshift({ name, shape: base });
  return parts;
}

export function modelMesh(shape: Shape3D, surfaceZ?: number) {
  const mesh = shape.mesh(meshOptions);
  const edges = shape.meshEdges({ tolerance: 0.035, angularTolerance: 0.14 });
  const faces: Record<number, FaceRef> = {},
    refs: Record<number, EdgeRef> = {};
  const faceEdges: Record<number, number[]> = {};
  const faceLoops: Record<number, number[][]> = {};
  const tangentEdges: Record<number, number[]> = {};
  const ends = new Map<string, { id: number; direction: Vec }[]>();
  // Compare exact outward tangents, independent of the mesh tessellation.
  function addEnd(id: number, point: Vec, direction: Vec) {
    const key = point.map(n => Math.round(n * 1e5)).join(",");
    const atVertex = ends.get(key) ?? [];
    for (const other of atVertex) {
      if (other.id === id || dot(direction, other.direction) > -0.99999) continue;
      (tangentEdges[id] ??= []).push(other.id);
      (tangentEdges[other.id] ??= []).push(id);
    }
    atVertex.push({ id, direction });
    ends.set(key, atVertex);
  }
  const shapeFaces = shape.faces,
    deck =
      surfaceZ === undefined ? undefined : mainSurface(shapeFaces, surfaceZ);
  shapeFaces.forEach((f, i) => {
    const loops = f.wires.map(wire => wire.edges.map(e => e.hashCode));
    faceLoops[f.hashCode] = loops;
    faceEdges[f.hashCode] = loops.flat();
    faces[f.hashCode] = {
      ...faceInfo(f, i),
      surfaceZ,
      boxSurface: deck?.isSame(f) || undefined,
    };
  });
  shape.edges.forEach((e, i) => {
    const curve = e.curve, type = curve.curveType;
    const midpoint = curve.pointAt(0.5).toTuple();
    let radius:number|undefined;
    if(type==="CIRCLE"){
      const a=curve.pointAt(0).toTuple(),b=curve.pointAt(.25).toTuple(),c=midpoint;
      const ab=b.map((v,i)=>v-a[i]) as Vec,ac=c.map((v,i)=>v-a[i]) as Vec;
      const twiceArea=Math.hypot(...cross(ab,ac));
      if(twiceArea>1e-12)radius=distance(a,b)*distance(b,c)*distance(c,a)/(2*twiceArea);
    }
    const length = e.length;
    const direction = type === "LINE" ? curve.tangentAt(.5).normalized().toTuple() : undefined;
    if (length > 1e-6 && !curve.isClosed) {
      const start = direction ?? curve.tangentAt(0).normalized().toTuple();
      const end = direction ?? curve.tangentAt(1).normalized().toTuple();
      addEnd(e.hashCode, curve.startPoint.toTuple(), start);
      addEnd(e.hashCode, curve.endPoint.toTuple(), [-end[0], -end[1], -end[2]]);
    }
    refs[e.hashCode] = { radius, length, direction, index: i, midpoint, surfaceZ, type };
  });
  const bounds: [Vec, Vec] = [
    [Infinity, Infinity, Infinity],
    [-Infinity, -Infinity, -Infinity],
  ];
  mesh.vertices.forEach((value, i) => {
    const axis = i % 3;
    bounds[0][axis] = Math.min(bounds[0][axis], value);
    bounds[1][axis] = Math.max(bounds[1][axis], value);
  });
  return {
    ...mesh,
    ...edges,
    faces,
    faceEdges,
    faceLoops,
    tangentEdges,
    edges: refs,
    bounds,
    volume: measureVolume(shape),
  };
}
