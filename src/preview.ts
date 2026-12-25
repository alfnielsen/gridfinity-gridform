import { boxInterior } from "./wallFeatures";
import { insertColor, labelInsert } from "./removableLabel";
import type { Manifold, ManifoldToplevel } from "manifold-3d";
import { hookArcs } from "./handleHook";
import { minimalFilament } from "./gridFeatures";
import type { Font } from "opentype.js";
import {
  BufferGeometry,
  EdgesGeometry,
  Float32BufferAttribute,
  Path,
} from "three";
import {
  letteringColor,
  defaultRailThickness,
  type Mode,
  type ModelMesh,
  type Params,
  type Pt,
} from "./model";
import {
  cellCenters,
  labelPosition,
  presetSolid,
  type PresetKernel,
  type Section,
} from "./presetSolid";

const cornerSegments = 6;
function filletLayers(depth: number, radius: number) {
  const front: Pt[] = [];
  for (let i = 0; i <= (radius ? cornerSegments : 0); i++) {
    const angle = (i / cornerSegments) * Math.PI / 2;
    front.push([radius * (1 - Math.sin(angle)), radius * (1 - Math.cos(angle))]);
  }
  const back = front.map(([inset, z]): Pt => [inset, depth - z]);
  return [...front, ...back.reverse()];
}

function roundedProfile(api: ManifoldToplevel, sections: Section[], bendRadius?: number) {
  const vertices: number[] = [];
  // Circles and capsule ends have no straight segment between adjacent arcs.
  const [width, height, radius] = sections[0];
  const fullX = Math.abs(width - radius * 2) < 1e-8;
  const fullY = Math.abs(height - radius * 2) < 1e-8;
  const segments = fullX || fullY ? 16 : sections.every(([, , r]) => r === 0) ? 0 : cornerSegments;
  const count = 4 * (segments + 1) - (fullX ? 2 : 0) - (fullY ? 2 : 0);
  for (const [w, h, r, z] of sections) {
    for (let corner = 0; corner < 4; corner++) {
      const x = (w / 2 - r) * (corner === 0 || corner === 3 ? 1 : -1);
      const y = (h / 2 - r) * (corner < 2 ? 1 : -1);
      const skipStart = corner % 2 ? fullX : fullY;
      for (let step = skipStart ? 1 : 0; step <= segments; step++) {
        const angle = ((corner + step / (segments || 1)) * Math.PI) / 2;
        const px = x + r * Math.cos(angle), py = y + r * Math.sin(angle);
        if (bendRadius === undefined) vertices.push(px, py, z);
        else {
          // For a bend each section is located by its rotation about X.
          const radial = bendRadius + h / 2 + py;
          vertices.push(px, radial * Math.cos(z) - bendRadius - h, radial * Math.sin(z));
        }
      }
    }
  }
  return profileMesh(api, vertices, count);
}

// Connect corresponding points of successive contours, then close both ends.
function profileMesh(api: ManifoldToplevel, vertices: number[], count: number, cap?: number[][]) {
  const triangles: number[] = [];
  const last = vertices.length / 3 - count;
  for (let start = 0; start < last; start += count) {
    for (let i = 0; i < count; i++) {
      const a = start + i,
        b = start + ((i + 1) % count);
      triangles.push(a, b, b + count, a, b + count, a + count);
    }
  }
  if (cap) {
    for (const [a, b, c] of cap)
      triangles.push(a, c, b, last + a, last + b, last + c);
  } else {
    for (let i = 1; i < count - 1; i++)
      triangles.push(0, i + 1, i, last, last + i, last + i + 1);
  }
  return new api.Manifold(
    new api.Mesh64({
      numProp: 3,
      vertProperties: new Float64Array(vertices),
      triVerts: new Uint32Array(triangles),
    }),
  );
}

function signedArea(path: Pt[]) {
  return path.reduce((area, [x, y], i) => {
    const next = path[(i + 1) % path.length];
    return area + x * next[1] - y * next[0];
  }, 0);
}

function glyphContours(font: Font, text: string, size: number) {
  const contours: Pt[][] = [];
  let path = new Path();
  for (const c of font.getPath(text, 0, 0, size).commands) {
    switch (c.type) {
      case "M":
        path = new Path();
        path.moveTo(c.x, -c.y);
        break;
      case "L":
        path.lineTo(c.x, -c.y);
        break;
      case "Q":
        path.quadraticCurveTo(c.x1, -c.y1, c.x, -c.y);
        break;
      case "C":
        path.bezierCurveTo(c.x1, -c.y1, c.x2, -c.y2, c.x, -c.y);
        break;
      case "Z":
        contours.push(path.getPoints(5).map((p) => [p.x, p.y]));
        break;
    }
  }
  // Manifold uses positive winding for filled areas. Keep glyph counters hollow.
  if (contours.reduce((sum, p) => sum + signedArea(p), 0) < 0)
    contours.forEach((p) => p.reverse());
  return contours;
}

function surface(shape: Manifold) {
  const shaded = shape.calculateNormals(25);
  try {
    const { vertProperties, triVerts, numProp } = shaded.getMesh();
    const vertices: number[] = [],
      normals: number[] = [];
    for (let i = 0; i < vertProperties.length; i += numProp) {
      vertices.push(
        vertProperties[i],
        vertProperties[i + 1],
        vertProperties[i + 2],
      );
      normals.push(
        vertProperties[i + 3],
        vertProperties[i + 4],
        vertProperties[i + 5],
      );
    }
    return { vertices, normals, triangles: Array.from(triVerts) };
  } finally {
    shaded.delete();
  }
}

export function previewBuilder(api: ManifoldToplevel) {
  const M = api.Manifold;
  const patterns = new Map<string, { key: string; shape: Manifold }>();
  return function preview(p: Params, mode: Mode, font?: Font): ModelMesh {
    const looseLabel = p.labelStyle === "removable" || p.labelStyle === "clip";
    const temporary = new Set<Manifold>();
    function keep(shape: Manifold) {
      temporary.add(shape);
      return shape;
    }
    const panes: Manifold[] = [];
    const regions: { name: string; color: string; shape: Manifold }[] = [];
    const kernel: PresetKernel<Manifold> = {
      handleBend(width, depth, fillet, radius, angle) {
        const n = Math.ceil(angle / 4);
        const sections = Array.from({ length: n + 1 }, (_, i): Section =>
          [width, depth, fillet, i / n * angle * Math.PI / 180]);
        return keep(roundedProfile(api, sections, radius));
      },
      profile: (sections) => keep(roundedProfile(api, sections)),
      prism(w, h, r, z, depth) {
        return this.profile([
          [w, h, r, z],
          [w, h, r, z + depth],
        ]);
      },
      hookArm(profile, depth, fillet) {
        const vertices: number[] = [];
        let face: Pt[] = [];
        const steps = Math.ceil(profile.angle / 5);
        for (const [inset, z] of filletLayers(depth, fillet)) {
          const { root, inside, end, outside } = hookArcs(profile, inset);
          face = [root(0)];
          for (let i = 1; i <= 16; i++) face.push(root(i / 16));
          face.push(inside(0));
          for (let i = 1; i <= steps; i++) face.push(inside(i / steps));
          for (let i = 1; i <= 16; i++) face.push(end(i / 16));
          for (let i = 1; i <= steps; i++) face.push(outside(i / steps));
          for (const [x, y] of face) vertices.push(x, y, z);
        }
        return keep(profileMesh(api, vertices, face.length, api.triangulate([face])));
      },
      handlePrism(w, h, r, depth, fillet, opening) {
        // Sweep quarter circles in depth. The opening flares out by the
        // same distance the outside perimeter retreats from each face.
        const rim = (width: number, height: number, radius: number, sign: number) => {
          return this.profile(filletLayers(depth, fillet).map(([offset, z]) => {
            const inset = sign * offset;
            return [width - 2 * inset, height - 2 * inset, radius ? radius - inset : 0, z];
          }));
        };
        const part = rim(w, h, r, 1);
        if (!opening) return part;
        const { width, height, radius, y } = opening;
        return this.cut(part, this.translate(rim(width, height, radius, -1), 0, y, 0));
      },
      copyAt: (shape, offset) => keep(shape.translate(offset)),
      rotateX: (shape, degrees) => keep(shape.rotate([degrees, 0, 0])),
      rotateZ: (shape, degrees) => keep(shape.rotate([0, 0, degrees])),
      intersect: (shape, tool) => keep(shape.intersect(tool)),
      region(name, color, mask) {
        if (color) regions.push({ name, color, shape: mask() });
      },
      pane(body, tool) {
        panes.push(keep(body.intersect(tool)));
        return body;
      },
      translate: (shape, x, y, z) => keep(shape.translate(x, y, z)),
      block(lo, hi) {
        const cube = keep(
          M.cube([hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]]),
        );
        return keep(cube.translate(lo));
      },
      frustum(bottom, top, height, z) {
        return keep(keep(M.cylinder(height, bottom, top, 24)).translate(0, 0, z));
      },
      cylinder(r, depth, origin) {
        const cylinder = keep(M.cylinder(depth, r, r, 24));
        return keep(cylinder.translate(origin));
      },
      fuse: (shape, tool) => keep(shape.add(tool)),
      cut: (shape, tool) => keep(shape.subtract(tool)),
      group: (shapes) => keep(M.union(shapes)),
      repeat(params, part, build) {
        const key = [
          params.cols,
          params.rows,
          part === "magnets" && params.magnetCount,
          part === "magnets" && params.magnetPitch,
          part === "magnets" && params.magnetDiameter,
          part === "magnets" && params.magnetDepth,
          part === "screws" && params.screwCount,
          part === "screws" && params.screwPitch,
          part === "screws" && params.screwDiameter,
          part === "screws" && params.screwDepth,
          part === "slim-sockets" && (minimalFilament(params)?.thickness ?? defaultRailThickness),
        ].join("/");
        const cached = patterns.get(part);
        if (cached?.key === key) return cached.shape;
        const unit = build();
        const copies = cellCenters(params).map(([x, y]) =>
          keep(unit.translate(x, y, 0)),
        );
        const shape = M.union(copies);
        patterns.set(part, { key, shape });
        cached?.shape.delete();
        return shape;
      },
      sidePrism(path, x, depth) {
        const points: Pt[] = [];
        for (const segment of path) {
          if (!("end" in segment)) {
            points.push(segment);
            continue;
          }
          const [cy, cz] = segment.center;
          const [y, z] = points[points.length - 1];
          const radius = Math.hypot(y - cy, z - cz);
          const start = Math.atan2(z - cz, y - cy);
          // Both the scoop and the wall corners use the short arc, in either direction.
          const delta = Math.atan2(segment.end[1] - cz, segment.end[0] - cy) - start;
          const sweep = Math.atan2(Math.sin(delta), Math.cos(delta));
          for (let i = 1; i < 12; i++) {
            const angle = start + sweep * i / 12;
            points.push([
              cy + radius * Math.cos(angle),
              cz + radius * Math.sin(angle),
            ]);
          }
          points.push(segment.end);
        }
        if (signedArea(points) < 0) points.reverse();
        const extrusion = keep(M.extrude(points, depth));
        return keep(
          extrusion.transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, x, 0, 0, 1]),
        );
      },
      letter(body, label, textSpan, front, back, z, floor) {
        if (!font) throw Error("The label font could not be loaded.");
        const { text, x, y } = labelPosition(
          font,
          label,
          textSpan,
          front,
          back,
          z,
          floor,
        );
        const letters = keep(
          M.extrude(glyphContours(font, text, label.fontSize), label.height),
        );
        const raised = label.style === "raised";
        const tool = keep(letters.translate(x, y, raised ? z : z - label.height));
        if (label.style === "colored") {
          regions.unshift({ name: "Colored lettering", shape: keep(body.intersect(tool)), color: letteringColor(label) });
          return body;
        }
        if (raised && (label.material || looseLabel))
          regions.unshift({ name: "Raised lettering", shape: this.cut(tool, body), color: letteringColor(label) });
        return raised ? this.fuse(body, tool) : this.cut(body, tool);
      },
    };
    try {
      let shape = presetSolid(p, mode, kernel);
      if (mode !== "grid" && looseLabel && !p.hideLabelInsert) {
        const { insert } = boxInterior(p, mode);
        if (insert) {
          const plates = insert.slots.map(slot => {
            const place = (part: Manifold) => kernel.translate(kernel.rotateX(part, insert.angle), slot.x, insert.y, insert.z);
            const count = regions.length;
            const plate = place(labelInsert(p, insert, slot, kernel));
            // Lettering is prepended so its material takes precedence.
            for (const region of regions.slice(0, regions.length - count)) {
              region.shape = place(region.shape);
              region.name += slot.suffix;
            }
            kernel.region?.("Label insert" + slot.suffix, insertColor(p), () => plate);
            return plate;
          });
          shape = kernel.group([shape, ...plates]);
        }
      }
      let frame = panes.reduce((frame, pane) => kernel.cut(frame, pane), shape);
      const mesh = surface(frame);
      const coloredParts = [];
      for (const region of regions) {
        const part = kernel.intersect(frame, region.shape);
        if (part.isEmpty()) continue;
        coloredParts.push({ name: region.name, color: region.color, ...surface(part) });
        frame = kernel.cut(frame, part);
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute(
        "position",
        new Float32BufferAttribute(mesh.vertices, 3),
      );
      geometry.setIndex(mesh.triangles);
      const edges = new EdgesGeometry(geometry, 25);
      const lines = Array.from(edges.getAttribute("position").array);
      edges.dispose();
      geometry.dispose();
      const bounds = shape.boundingBox();
      return {
        ...mesh,
        frame: coloredParts.length ? surface(frame) : undefined,
        coloredParts,
        panes: panes.map(surface),
        lines,
        faceGroups: [],
        edgeGroups: [],
        edges: {},
        faces: {},
        bounds: [bounds.min, bounds.max],
        volume: shape.volume(),
      };
    } finally {
      temporary.forEach((shape) => shape.delete());
    }
  };
}
