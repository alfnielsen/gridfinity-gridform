import type { Pt } from "./model";

const degree = Math.PI / 180;

export function hookProfile(width: number, height: number, thickness: number,
  radius: number, requestedAngle?: number) {
  const half = thickness / 2;
  const bend = radius + half;
  const center: Pt = [width / 2 - half - bend, height - half - bend];
  const tangent = Math.atan2(center[1], center[0])
    + Math.asin(bend / Math.hypot(...center)) + Math.PI / 2;
  // On the return arc the tip approaches the straight arm. Keep a gap
  // there and stop before the rounded end crosses the stem joint.
  const clearance = 0.1;
  const armLimit = 2 * Math.PI - Math.acos(1 - (thickness + clearance) / bend);
  const room = (center[1] - half - clearance) / bend;
  const baseLimit = room >= 1 ? Infinity : tangent + Math.asin(room);
  const maxAngle = Math.floor(Math.min(armLimit, baseLimit) / degree * 100) / 100;
  // Earlier designs ended 20 degrees below the horizontal radius.
  const angle = Math.max(0, Math.min(requestedAngle ?? tangent / degree + 20, maxAngle));
  return curvedArm(half, bend, center, tangent, angle, maxAngle);
}

// Viewed from the side, the pull starts vertical and bends away from the grid.
export function pullProfile(rise: number, thickness: number, radius: number, angle: number) {
  const half = thickness / 2;
  const bend = radius + half;
  return curvedArm(half, bend, [bend, rise], Math.PI, angle, 180);
}

function curvedArm(half: number, bend: number, center: Pt, tangent: number,
  angle: number, maxAngle: number) {
  const turn = tangent - angle * degree;
  const tipAt = (degrees: number): Pt => {
    const a = tangent - degrees * degree;
    return [center[0] + bend * Math.cos(a), center[1] + bend * Math.sin(a)];
  };
  return { half, bend, center, tangent, angle, maxAngle, turn, tipAt };
}
export type HookProfile = ReturnType<typeof hookProfile>;

function arc([x, y]: Pt, r: number, start: number, end: number) {
  return (t: number): Pt => {
    const angle = start + (end - start) * t;
    return [x + r * Math.cos(angle), y + r * Math.sin(angle)];
  };
}

// Straight sides run tangent to the curl.
// Insetting just the stroke leaves the centerline fixed through the fillet.
export function hookArcs(profile: HookProfile, inset = 0) {
  const { half, bend, center, tangent, turn } = profile;
  const tip = profile.tipAt(profile.angle);
  const r = half - inset;
  return {
    root: arc([0, 0], r, tangent, tangent + Math.PI),
    inside: arc(center, bend - r, tangent, turn),
    end: arc(tip, r, turn - Math.PI, turn),
    outside: arc(center, bend + r, turn, tangent),
  };
}
