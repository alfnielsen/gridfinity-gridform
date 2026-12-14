import { rad, type Pt, type SketchImage } from "./model";
import { angle, minus } from "./sketchGeometry";

// Calibration points stay in the source image's coordinate system. The SVG
// uses downward Y, so sketch rotations have the opposite sign on screen.
export function imageTransform({
  x,
  y,
  rotation = 0,
  flipX,
  flipY,
}: SketchImage) {
  if (!rotation && !flipX && !flipY) return undefined;
  return `translate(${x} ${-y}) rotate(${-rotation}) scale(${flipX ? -1 : 1} ${flipY ? -1 : 1}) translate(${-x} ${y})`;
}

export function imageExtents({
  width,
  source,
  rotation = 0,
}: {
  width: number;
  source: { aspect: number };
  rotation?: number;
}) {
  const height = width / source.aspect;
  const cos = Math.abs(Math.cos(rad(rotation)));
  const sin = Math.abs(Math.sin(rad(rotation)));
  return {
    width: width * cos + height * sin,
    height: width * sin + height * cos,
  };
}

export function flipImage(
  image: SketchImage,
  axis: "flipX" | "flipY",
): SketchImage {
  // Reflect across the sketch axes even when the image is already rotated.
  return { ...image, [axis]: !image[axis], rotation: -(image.rotation ?? 0) };
}

// The line is undirected. Either single reflection reverses its angular sense.
function sense(image: SketchImage) {
  return !!image.flipX === !!image.flipY ? 1 : -1;
}

export function sketchAngle(image: SketchImage, local: number) {
  return (image.rotation ?? 0) + sense(image) * local;
}

export function imageAngle(image: SketchImage, degrees: number) {
  return sense(image) * (degrees - (image.rotation ?? 0));
}

export function alignImage(
  image: SketchImage,
  [start, end]: [Pt, Pt],
  target: 0 | 90,
): SketchImage {
  const current = sketchAngle(image, angle(minus(end, start)));
  // Either end can lead. Take the shortest turn to the requested axis.
  const delta = (target - current) % 180;
  const turn = Math.abs(delta) > 90 ? delta - Math.sign(delta) * 180 : delta;
  return { ...image, rotation: ((image.rotation ?? 0) + turn) % 360 };
}
