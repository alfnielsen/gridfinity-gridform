import type { Manifold, ManifoldToplevel } from "manifold-3d";
import type { Font } from "opentype.js";
import {
  BufferGeometry,
  EdgesGeometry,
  Float32BufferAttribute,
  Path,
} from "three";
import {
  letteringColor,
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
function roundedProfile(api: ManifoldToplevel, sections: Section[]) {
  const vertices: number[] = [],
    triangles: number[] = [];
  const count = 4 * (cornerSegments + 1);
  // Connect matching points on each rounded rectangle, then close the end caps.
  for (const [layer, [w, h, r, z]] of sections.entries()) {
    for (let corner = 0; corner < 4; corner++) {
      const x = (w / 2 - r) * (corner === 0 || corner === 3 ? 1 : -1);
      const y = (h / 2 - r) * (corner < 2 ? 1 : -1);
      for (let step = 0; step <= cornerSegments; step++) {
        const angle = ((corner + step / cornerSegments) * Math.PI) / 2;
        vertices.push(x + r * Math.cos(angle), y + r * Math.sin(angle), z);
      }
    }
    if (!layer) continue;
    const start = (layer - 1) * count;
    for (let i = 0; i < count; i++) {
      const a = start + i,
        b = start + ((i + 1) % count);
      triangles.push(a, b, b + count, a, b + count, a + count);
    }
  }
  const last = (sections.length - 1) * count;
  for (let i = 1; i < count - 1; i++)
    triangles.push(0, i + 1, i, last, last + i, last + i + 1);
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
    const temporary = new Set<Manifold>();
    function keep(shape: Manifold) {
      temporary.add(shape);
      return shape;
    }
    const panes: Manifold[] = [];
    const regions: { name: string; color: string; shape: Manifold }[] = [];
    const kernel: PresetKernel<Manifold> = {
      profile: (sections) => keep(roundedProfile(api, sections)),
      prism(w, h, r, z, depth) {
        return this.profile([
          [w, h, r, z],
          [w, h, r, z + depth],
        ]);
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
          part === "feet" && params.magnets,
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
          // The scoop follows a clockwise quarter-circle from the floor to the wall.
          const [cy, cz] = segment.center;
          const radius = cz - points[points.length - 1][1];
          for (let i = 1; i <= 12; i++) {
            const angle = -Math.PI / 2 - (i * Math.PI) / 24;
            points.push([
              cy + radius * Math.cos(angle),
              cz + radius * Math.sin(angle),
            ]);
          }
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
        const tool = keep(
          letters.translate(x, y, raised ? z : z - label.height),
        );
        if (label.style === "colored") {
          regions.unshift({ name: "Colored lettering", shape: keep(body.intersect(tool)), color: letteringColor(label) });
          return body;
        }
        if (raised && label.material)
          regions.unshift({ name: "Raised lettering", shape: this.cut(tool, body), color: letteringColor(label) });
        return raised ? this.fuse(body, tool) : this.cut(body, tool);
      },
    };
    try {
      const shape = presetSolid(p, mode, kernel);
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
