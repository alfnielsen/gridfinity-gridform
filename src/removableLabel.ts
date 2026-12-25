import type { ClipFit } from "./clipLabel";
import { defaultLettering, gridPitch, maxSurfaceOffset, rad, transparentColor, type Params, type Pt, type RemovableLabel } from "./model";
import type { PresetKernel } from "./presetSolid";

export const insertThickness = 1.2;
export const defaultInsertHeight = 8;
export const defaultInsertAngle = 45;
export const insertHeightRange = [4, 18] as const;
export const insertAngleRange = [0, 75] as const;
export const insertClearance = 0.2;
export const clearanceRange = [0.1, 0.5] as const;

export const defaultInsertColor = "#f8f8f6";
export function insertColor(p: Params) {
  return p.colorTab === false ? undefined : p.transparentTab ? transparentColor : p.tabColor ?? defaultInsertColor;
}

export const minSlotWidth = 5;
const slotWall = 1;

export function labelEntries(p: Params): RemovableLabel[] {
  return [{ text: p.lettering?.text ?? "", slotWidth: p.labelSlotWidth }, ...(p.additionalLabels ?? [])];
}

export function hasLabelText(p: Params) {
  return !!p.lettering?.text.trim() ||
    (p.labelStyle === "removable" && !!p.additionalLabels?.some(entry => entry.text.trim()));
}

function holderBounds(p: Params) {
  const edge = (p.cols * gridPitch - 0.5) / 2 - 4;
  const left = p.tabWidth === "right" ? 0 : -edge;
  const right = p.tabWidth === "left" ? 0 : edge;
  const capacity = Math.floor((right - left - slotWall) / (minSlotWidth + slotWall));
  return { left, right, capacity };
}

// Reserve a solid millimetre at each end and between openings. Auto slots
// share the remainder. With only fixed widths, distribute the spare space
// around the inserts so a single narrow opening stays centered.
export function labelLayout(p: Params) {
  const { left, right, capacity } = holderBounds(p);
  const gap = p.labelClearance ?? insertClearance;
  const entries = labelEntries(p);
  const count = entries.length;
  const available = right - left - (count + 1) * slotWall;
  const auto = entries.filter(entry => entry.slotWidth === undefined).length;
  const fixed = entries.reduce((sum, entry) => sum + (entry.slotWidth ?? 0), 0);
  const spare = available - fixed;
  const limited = spare < auto * minSlotWidth - 1e-8;
  // A narrower holder can force a resize. Retain the requested widths so
  // restoring the original holder restores every slot.
  const excess = fixed - (count - auto) * minSlotWidth;
  const scale = limited && excess > 0 ? Math.max(0, available - count * minSlotWidth) / excess : 1;
  const gutter = auto || limited ? 0 : spare / count;
  let cursor = left + slotWall + gutter / 2;
  const slots = entries.map(({ slotWidth: requested, text }, i) => {
    const slotWidth = requested === undefined
      ? Math.max(minSlotWidth, spare / auto)
      : minSlotWidth + (requested - minSlotWidth) * scale;
    const slotLeft = cursor, slotRight = cursor + slotWidth;
    cursor = slotRight + slotWall + gutter;
    const suffix = count > 1 ? " " + (i + 1) : "";
    return { requested, slotWidth, slotLeft, slotRight, x: (slotLeft + slotRight) / 2,
      width: slotWidth - 2 * gap, text, suffix };
  });
  const maxSlotWidth = available - (count - 1) * minSlotWidth;
  return { slots, capacity, maxSlotWidth, gap, left, right, limited };
}

export function removableLabelIssue(p: Params) {
  const rear = p.walls?.back;
  if (rear?.kind === "open") return "The label tab is hidden while the back is open.";
  if (rear?.kind === "window" || rear?.kind === "cutout" || (rear?.kind === "pattern" && rear.finish === "through"))
    return "The removable label needs a continuous back wall. Choose Plain, Transparent or an engraved pattern.";
  if (p.units < 2) return "The removable label needs a box at least 2 units high.";
  if (1 + (p.additionalLabels?.length ?? 0) > holderBounds(p).capacity)
    return "Too many labels for this holder. Remove a label or widen the holder.";
}

// Y increases toward the back. Keep the entire insertion path inside the
// narrowest section of the stacking rim, even on a thin-walled bin.
export function insertFit(p: Params, seat: number, wall: number) {
  const { left, right, gap, slots, limited } = labelLayout(p);
  const rear = (p.rows * gridPitch - 0.5) / 2;
  const top = 7 * p.units;
  const slotBack = rear - seat;
  const slotFront = slotBack - insertThickness - 2 * gap;
  const x = (left + right) / 2;
  const width = slots.at(-1)!.slotRight - slots[0].slotLeft - 2 * gap;
  const lip = slotFront - 1;
  const shoulderZ = top - 0.2;
  const shoulderY = slotBack - gap - insertThickness / Math.SQRT2;
  const slotFloor = shoulderZ - 6.25;
  const back = rear - wall;
  // The slot and the 45° ramp stay identical for all replacement inserts.
  const holder: Pt[] = [
    [back, shoulderZ - 2], [slotBack, shoulderZ - 2], [lip, shoulderZ + lip - shoulderY - 2.05],
    [lip, shoulderZ - 7.25], [back, shoulderZ - 7.25 - (back - lip)],
  ];
  if (back === slotBack) holder.shift();

  const angle = p.labelAngle ?? defaultInsertAngle;
  const sin = Math.sin(rad(angle)), cos = Math.cos(rad(angle));
  // For steep faces pivot the underside about the lip, preserving the
  // original 45° neck between that point and the vertical tongue.
  const pivotY = lip - shoulderY;
  const pivotZ = pivotY - insertThickness * Math.SQRT2;
  const shift = angle > 45 ? (pivotZ * cos + insertThickness) / sin - pivotY : 0;
  // The highest possible glyph is 1 mm down the face. Lower shallow
  // faces just enough to keep raised text below the stacking seat.
  const raised = p.lettering?.style === "raised" && hasLabelText(p) ? p.lettering.height : 0;
  const drop = Math.max(0, Math.min(raised, insertThickness) * cos - sin - 0.1);
  const y = shoulderY - shift, z = shoulderZ - drop;
  const available = maxSurfaceOffset(p.units) - (top - z) - insertThickness * cos - 0.25;
  const maxHeight = sin ? Math.min(insertHeightRange[1], Math.floor(100 * available / sin) / 100) : insertHeightRange[1];
  const height = Math.min(p.labelHeight ?? defaultInsertHeight, maxHeight);
  // Expose the entire face on shallow inserts and trim only the portions
  // of tall partitions that would obstruct it or its insertion path.
  const reliefFront = Math.min(rear - 12, y - height * cos - 1);
  const reliefBottom = Math.min(top - 7, z - height * sin - insertThickness * cos - 0.25);
  return {
    kind: "rail" as const, x, y, z, width, left, right, reliefFront, reliefBottom, slots, limited, slotFront, slotBack, slotFloor, holder,
    angle, height, maxHeight, sin, cos, shift, drop, pivotY, pivotZ,
  };
}

export type InsertFit = ReturnType<typeof insertFit>;

function railProfile(fit: InsertFit) {
  const { height, cos, sin, shift, drop, pivotY, pivotZ } = fit;
  const b = insertThickness / Math.SQRT2;
  const f = b - insertThickness;
  // Build flat so both kernels can engrave on the XY plane. Convert the
  // fixed tongue from its fitted orientation into the face coordinates.
  const flat = (y: number, z: number): Pt => [(y + shift) * cos + z * sin, z * cos - (y + shift) * sin];
  const profile: Pt[] = [[0, 0], [-height, 0], [-height, -insertThickness]];
  if (shift) {
    profile.push(flat(pivotY, pivotZ), flat(f, f - 2 * b));
  } else {
    // Intersect the underside with the tongue's front wall.
    profile.push([(f - insertThickness * sin) / cos, -insertThickness]);
  }
  profile.push(
    flat(f, -5.95 + drop), flat(f + 0.25, -6.2 + drop), flat(b - 0.25, -6.2 + drop),
    flat(b, -5.95 + drop), flat(b, -b),
  );
  if (shift) profile.push(flat(0, 0));
  return profile;
}

export function labelInsert<S>(
  p: Params, fit: InsertFit | ClipFit, slot: { width: number; text: string; suffix: string },
  k: Pick<PresetKernel<S>, "sidePrism" | "rotateZ" | "letter">,
) {
  const { width } = slot;
  const { height } = fit;
  // Rotate a front profile around Z so the clip legs run down the sides.
  const plate = fit.kind === "clip"
    ? k.rotateZ(k.sidePrism(fit.profile, 0, height), -90)
    : k.sidePrism(railProfile(fit), -width / 2, width);
  if (!slot.text.trim()) return plate;
  const label = { ...(p.lettering ?? defaultLettering), text: slot.text };
  if (label.style !== "raised" && label.height >= insertThickness)
    throw Error("Use a depth below 1.2 mm to keep the removable label intact.");
  if (label.style === "raised" && label.height > insertThickness)
    throw Error("Keep raised text at or below 1.2 mm to clear the stacking seat.");
  try {
    return k.letter(plate, label, [1 - width / 2, width / 2 - 1], -height, 0, 0, 0);
  } catch (error) {
    if (slot.suffix && error instanceof Error) throw Error("Label" + slot.suffix + " · " + error.message);
    throw error;
  }
}
