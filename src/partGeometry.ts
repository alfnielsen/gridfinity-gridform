import { deserializeShape, isShape3D, draw, drawRectangle, makeBox, makeCompound, makeCylinder, iterTopo, type Shape3D } from "replicad";
import type { PartStock } from "./model";
import { stockError } from "./partStock";

function plate(width: number, depth: number, radius: number, height: number, z = 0): Shape3D {
  return drawRectangle(width, depth, radius).sketchOnPlane("XY", z).extrude(height) as Shape3D;
}

export function buildStock(s: PartStock): Shape3D {
  if (s.kind === "imported") {
    if (s.format !== "step") throw Error("This part is a triangle mesh.");
    let solid = deserializeShape(s.source.geometryData);
    if (!isShape3D(solid)) throw Error("Could not read the imported solid.");
    if (s.scale !== 1) solid = solid.scale(s.scale);
    const axes = [[1,0,0], [0,1,0], [0,0,1]] as const;
    for (const [i, angle] of s.rotation.entries())
      if (angle) solid = solid.rotate(angle, [0,0,0], [...axes[i]]);
    return solid.translate(s.position);
  }
  const error = stockError(s);
  if (error) throw Error(error);
  if ("width" in s) {
    let base = plate(s.width, s.depth, s.radius, s.height);
    if (s.kind === "tray") {
      const wall = s.wall ?? 2;
      base = base.cut(plate(s.width - 2 * wall, s.depth - 2 * wall,
        Math.max(0, s.radius - wall), s.height, wall));
    }
    for (const o of s.openings) {
      const tools: Shape3D[] = [];
      const tool = o.width === o.depth && o.radius === o.width / 2
        ? makeCylinder(o.radius, s.height + 2, [0, 0, -1])
        : plate(o.width, o.depth, o.radius, s.height + 2, -1);
      for (let i = 0; i < o.columns; i++) {
        for (let j = 0; j < o.rows; j++) {
          tools.push(tool.clone().translate((i - (o.columns - 1) / 2) * o.pitch,
            o.y + (j - (o.rows - 1) / 2) * o.rowPitch, 0));
        }
      }
      base = base.cut(makeCompound(tools) as Shape3D);
    }
    if (s.openings.length && [...iterTopo(base.wrapped, "solid")].length !== 1)
      throw Error("The openings must leave a connected part.");
    return base;
  }
  const r = s.diameter / 2;
  if (s.kind === "axle") {
    const shaft = makeCylinder(r, s.length, [-s.length / 2, 0, r - s.flat], [1, 0, 0]);
    return s.flat ? shaft.intersect(makeBox([-s.length, -s.diameter, 0], [s.length, s.diameter, s.diameter])) as Shape3D : shaft;
  }
  const outside = makeCylinder(r, s.height);
  if (s.kind === "collar") return outside.cut(makeCylinder(s.bore / 2, s.height + 2, [0, 0, -1]));
  const cup = outside.cut(makeCylinder(r - s.wall, s.height, [0, 0, s.wall]));
  if (s.kind === "cup") return cup;

  let carousel = cup.fuse(makeCylinder(s.hub / 2, s.hubHeight));
  for (let i = 0; i < 3; i++)
    carousel = carousel.fuse(plate(s.diameter - s.wall, s.wall, 0, s.height - (i ? 4 : 1)).rotate(i * 60));
  const wedge = draw([0, 0]).lineTo([s.diameter, 0]).lineTo([r, r * Math.sqrt(3)]).close()
    .sketchOnPlane("XY").extrude(s.shelf) as Shape3D;
  return carousel.fuse(wedge.intersect(makeCylinder(r - s.wall / 2, s.shelf)) as Shape3D)
    .cut(makeCylinder(s.bore / 2, s.height + 2, [0, 0, -1]));
}
