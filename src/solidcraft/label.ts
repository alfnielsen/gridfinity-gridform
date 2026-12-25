import { getFont } from "replicad";
import { defaultFont, type Pt } from "../model";
import { labelPosition } from "../presetSolid";
import { type InsertFit } from "../removableLabel";
import { activePartitions, boxInterior, labelReach, seatInset, shelfTipThickness } from "../wallFeatures";
import { Profile, plane, horizontal } from "./design";
import type { Parameters } from "./parameters";
import { textLink } from "./text";

export function buildLabel(
  params: Parameters,
  mode: "custom" | "box",
  id: string,
  top: string,
  wall: string,
) {
  const {
    design,
    project,
    defaults: { binWidth: w, binDepth: d },
  } = params;
  const p = project.presets[mode];
  const { wallThickness: t, ledge, cavityFloor, surfaceZ, topEdge, lettering, insert } = boxInterior(p, mode);
  if (insert?.kind === "clip") {
    const mm = (value: number) => Number(value.toFixed(8));
    for (const { name, operation, from, to, path, seatSide } of insert.sections) {
      const span = seatSide ? "binDepth/2" : "binWidth/2";
      const at = ({ anchor, offset }: typeof from) =>
        ["-" + span, "0", span][anchor + 1] + " + (" + mm(offset) + ")";
      const section = new Profile();
      const points = path.map(([u, z]) => section.point([u, z], {
        x: seatSide ? seatSide + " * (binWidth/2 - " + mm(w / 2 - Math.abs(u)) + ")"
          : "binDepth/2 - " + mm(d / 2 - u),
        y: top + " - (" + mm(7 * p.units - z) + ")",
      }));
      points.forEach((a, i) => section.curve("line", { a, b: points[(i + 1) % points.length] }));
      const sketch = design.feature("sketch", name + " profile", {
        plane: { type: "offset", base: plane([0, 0, 0], seatSide ? [0, -1, 0] : [1, 0, 0]), distance: at(from) }, sketch: section,
      });
      design.extrude(name, sketch, operation, at(to) + " - (" + at(from) + ")");
    }
    return;
  }
  if (insert) return buildLabelSlot(params, mode, insert, top, wall, surfaceZ);
  const stack = topEdge === "stackable",
    raised = lettering?.style === "raised";
  const height = lettering
    ? design.parameter("TextHeight", params.field(id, "Text height", lettering.height))
    : "0";
  const z = top + " - 0.1" + (stack && raised ? " - " + height : "");
  const reach = design.parameter("LabelReach", labelReach);
  const tip = design.parameter("LabelTip", shelfTipThickness);
  const left = p.tabWidth !== "right",
    right = p.tabWidth !== "left";
  const edge = "binWidth/2 - " + wall,
    half = p.centerRib ? wall + "/2" : "0";
  const lo = left ? "-binWidth/2 + " + wall : "-" + half;
  const hi = right ? edge : half;
  const start = left ? -w / 2 + t : p.centerRib ? -t / 2 : 0;
  const end = right ? w / 2 - t : p.centerRib ? t / 2 : 0;
  const y = d / 2 - t,
    back = "binDepth/2 - " + wall;
  const front = back + " - " + reach;
  if (cavityFloor < surfaceZ) {
    // A flush insert only opens beneath the label. Retain the rounded
    // returns where the shelf meets the outside corners of the box.
    function relief(inset: number, expr: string, level: string) {
      const s = new Profile();
      const r = 3.75 - inset,
        rr = "(3.75 - " + expr + ")";
      const low = front + " - 1.2",
        fy = y - labelReach - 1.2;
      const back = "binDepth/2 - (" + expr + ")";
      const x0 = left ? "-binWidth/2 + " + expr : lo;
      const x1 = right ? "binWidth/2 - (" + expr + ")" : hi;
      const a = s.point([left ? -w / 2 + inset : start, fy], { x: x0, y: low });
      let last = a;
      function line(b: number) {
        s.curve("line", { a: last, b });
        last = b;
      }
      line(s.point([right ? w / 2 - inset : end, fy], { x: x1, y: low }));
      if (right) {
        line(s.point([w / 2 - inset, d / 2 - 3.75], { x: x1, y: back + " - " + rr }));
        const c = s.point([w / 2 - 3.75, d / 2 - 3.75], { x: x1 + " - " + rr, y: back + " - " + rr });
        const b = s.point([w / 2 - 3.75, d / 2 - inset], { x: x1 + " - " + rr, y: back });
        s.curve("arc", { a: last, b, c });
        last = b;
      } else line(s.point([end, d / 2 - inset], { x: x1, y: back }));
      if (left) {
        line(s.point([-w / 2 + 3.75, d / 2 - inset], { x: x0 + " + " + rr, y: back }));
        const c = s.point([-w / 2 + 3.75, d / 2 - 3.75], { x: x0 + " + " + rr, y: back + " - " + rr });
        const b = s.point([-w / 2 + inset, d / 2 - 3.75], { x: x0, y: back + " - " + rr });
        s.curve("arc", { a: last, b, c });
        last = b;
      } else line(s.point([start, d / 2 - inset], { x: x0, y: back }));
      line(a);
      return design.feature("sketch", "Label relief profile", { plane: horizontal(level), sketch: s });
    }
    const ledgeDepth = stack && raised ? "2 + " + height : "2";
    const bottom = top + " - (" + ledgeDepth + ")";
    const bevel = stack && t < seatInset && p.units * 7 - surfaceZ < seatInset - t;
    const support = bevel ? top + " - " + seatInset + " + " + wall : "SurfaceZ";
    const sketch = relief(t, wall, support);
    if (bevel) {
      const inset = seatInset - (p.units * 7 - surfaceZ);
      const upper = relief(inset, `(${seatInset} - ${top} + SurfaceZ)`, "SurfaceZ");
      design.feature("loft", "Label shoulder", {
        operation: "cut",
        sections: [sketch, upper].map((sketch) => ({ sketch, profiles: { type: "all" } })),
      });
    }
    design.extrude("Label relief", sketch, "cut", support + " - (" + bottom + ")", true);
  }
  function section(name: string, offset: string, width: string, cap = false) {
    const s = new Profile();
    const rib = !cap && p.centerRib;
    const high = rib ? z + " - " + wall : z;
    const h = rib ? ledge - t : ledge;
    const drop = cap ? wall : tip;
    const points = [
      s.point([y, h], { x: back, y: high }),
      s.point([y - labelReach, h], { x: front, y: high }),
      s.point([y - labelReach, h - (cap ? t : shelfTipThickness)], { x: front, y: high + " - " + drop }),
      s.point([y, h - (cap ? t : labelReach + shelfTipThickness)], {
        x: back,
        y: high + " - " + drop + (cap ? "" : " - " + reach),
      }),
    ];
    points.forEach((a, i) => s.curve("line", { a, b: points[(i + 1) % 4] }));
    const sketch = design.feature("sketch", name + " profile", {
      plane: { type: "offset", base: plane([0, 0, 0], [1, 0, 0]), distance: offset },
      sketch: s,
    });
    design.extrude(name, sketch, "join", width);
  }
  section("Label shelf", lo, hi + " - (" + lo + ")", !!p.centerRib);
  if (p.centerRib && ledge - t > cavityFloor) {
    section("Center rib", "-" + half, wall);
    if (p.sideRibs && left) section("Left rib", lo, wall);
    if (p.sideRibs && right) section("Right rib", hi + " - " + wall, wall);
  }
  if (!lettering) return;
  const size = design.parameter("FontSize", params.field(id, "Font size", lettering.fontSize));
  const span: Pt = [Math.max(start, -w / 2 + 3.75) + 1, Math.min(end, w / 2 - 3.75) - 1];
  const pos = labelPosition(
    getFont(lettering.font ?? defaultFont),
    lettering,
    span,
    y - labelReach,
    d / 2 - (stack ? seatInset : t),
    ledge,
    cavityFloor,
  );
  const sketch = new Profile();
  const align = lettering.align;
  const anchor = align === "left" ? lo : align === "right" ? hi : "(" + lo + " + " + hi + ")/2";
  const center = align === "left" ? start : align === "right" ? end : (start + end) / 2;
  const x = center + (align === "left" ? 1 : align === "right" ? -1 : 0) * (4.75 - t);
  const baseline = design.parameter("LabelBaseline", pos.y - y + labelReach);
  textLink(design, sketch, lettering.text, [x, pos.y], lettering.fontSize, lettering.font, align, {
    x: anchor + " + (" + (x - center) + ")",
    y: front + " + " + baseline,
    size,
  });
  const profile = design.feature("sketch", "Label lettering", { plane: horizontal(z), sketch });
  // A colored inlay is flush with the shelf. Keep the text sketch available
  // without engraving away the material that would fill it.
  if (lettering.style !== "colored")
    design.extrude(
      raised ? "Raised lettering" : "Engraving",
      profile,
      raised ? "join" : "cut",
      height,
      !raised,
    );
}

// SolidCraft exports the box. The loose insert has its own STEP export.
function buildLabelSlot(
  params: Parameters, mode: "box" | "custom", fit: InsertFit, top: string, wall: string, floor: number,
) {
  const { design, defaults: { binDepth } } = params;
  const p = params.project.presets[mode];
  const rear = binDepth / 2, nominal = p.units * 7;
  const lo = p.tabWidth === "right" ? "0" : "-binWidth/2 + 4";
  const hi = p.tabWidth === "left" ? "0" : "binWidth/2 - 4";
  const span = design.parameter("LabelRailWidth", hi + " - (" + lo + ")");
  const center = "(" + hi + " + (" + lo + "))/2";
  const fromRear = (y: number) => "binDepth/2 - " + Number((rear - y).toFixed(8));
  const belowTop = (z: number) => top + " - " + Number((nominal - z).toFixed(8));
  function opening(name: string, length: string, front: number, bottom: number, x = center) {
    design.feature("box", name, {
      operation: "cut", centred: true, length, width: String(fit.slotBack - front),
      height: String(nominal - bottom + 0.1),
      corner: [x, fromRear((fit.slotBack + front) / 2), belowTop((nominal + 0.1 + bottom) / 2)],
    });
  }
  if (floor > fit.reliefBottom || activePartitions(p).length)
    opening("Label clearance", span, fit.reliefFront, fit.reliefBottom);

  // A low box can end partway down the ramp. Stop at the floor so the
  // joined profile never extends into the feet or a bottom recess.
  const limit = Math.min(floor, fit.reliefBottom);
  const section = fit.holder.slice(0, -2);
  const [lip, start] = fit.holder.at(-2)!;
  const [back, end] = fit.holder.at(-1)!;
  section.push([lip, Math.max(start, limit)]);
  if (end < limit && limit < start) section.push([lip + start - limit, limit]);
  section.push([back, Math.max(end, limit)]);
  const s = new Profile();
  const points = section.map(([y, z]) => s.point([y, z], {
    x: y === back ? "binDepth/2 - " + wall : fromRear(y),
    y: belowTop(z),
  }));
  points.forEach((a, i) => s.curve("line", { a, b: points[(i + 1) % points.length] }));
  const sketch = design.feature("sketch", "Label rail profile", {
    plane: { type: "offset", base: plane([0, 0, 0], [1, 0, 0]), distance: lo }, sketch: s,
  });
  design.extrude("Label rail", sketch, "join", span);
  const count = fit.slots.length;
  const auto = fit.slots.filter(slot => slot.requested === undefined).length;
  const widths = fit.slots.map((slot, i) => slot.requested === undefined ? undefined
    : design.parameter("LabelSlotWidth" + (i + 1), slot.slotWidth));
  const free = span + " - " + (count + 1) + widths.flatMap(w => w ? [" - " + w] : []).join("");
  const share = design.parameter("LabelSlotShare", "(" + free + ")/" + (auto || count));
  const extra = auto ? "0" : share;
  let cursor = "(" + lo + ") + 1 + " + extra + "/2";
  for (const [i, width] of widths.entries()) {
    const length = width ?? share;
    opening("Label slot", length, fit.slotFront, fit.slotFloor, cursor + " + " + length + "/2");
    cursor += " + " + length + " + 1 + " + extra;
  }
}
