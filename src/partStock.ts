import type { PartStock } from "./model";

export const stockNames = {
  imported: "Imported part", plate: "Plate", tray: "Tray", cup: "Cup", collar: "Collar", axle: "Axle", carousel: "Carousel",
};

export function stockError(s: PartStock): string {
  if ("width" in s) {
    if (2 * s.radius >= Math.min(s.width, s.depth))
      return "Corner radius must be less than half the shorter side.";
    const wall = s.kind === "tray" ? s.wall ?? 2 : 0;
    if (wall >= Math.min(s.width / 2, s.depth / 2, s.height))
      return "Reduce the wall thickness to leave room for the cavity.";
    let count = 0;
    for (const o of s.openings) {
      count += o.columns * o.rows;
      if (count > 256) return "Use at most 256 openings per part.";
      const circle = o.width === o.depth && o.radius === o.width / 2;
      if (!circle && 2 * o.radius >= Math.min(o.width, o.depth))
        return "Reduce the opening radius or use a circular hole.";
      if ((o.columns > 1 && o.pitch <= o.width) || (o.rows > 1 && o.rowPitch <= o.depth))
        return "Increase the pitch to leave material between openings.";
      if ((o.columns - 1) * o.pitch + o.width >= s.width - 2 * wall ||
          (o.rows - 1) * o.rowPitch + o.depth + 2 * Math.abs(o.y) >= s.depth - 2 * wall)
        return "The opening pattern must fit inside the part.";
    }
  } else {
    if (s.kind === "axle" && s.flat >= s.diameter / 2) return "The flat must be shallower than the radius.";
    if ("wall" in s && s.wall >= Math.min(s.diameter / 2, s.height)) return "Reduce the wall thickness.";
    if ("bore" in s && s.bore >= s.diameter) return "The bore must be smaller than the outer diameter.";
    if (s.kind === "carousel" && (s.hub <= s.bore || s.hub >= s.diameter - 2 * s.wall ||
        s.shelf >= s.height || s.hubHeight > s.height || s.height <= 4))
      return "Check the hub diameter, shelf and carousel heights.";
  }
  return "";
}
