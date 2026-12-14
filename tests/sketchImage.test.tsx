import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { SketchEditor } from "../src/SketchEditor";
import {
  calibrationEndpoint,
  calibrationHandle,
  rotateCalibrationLine,
  translateCalibrationLine,
} from "../src/calibrationLine";
import { angle, length, minus } from "../src/sketchGeometry";
import {
  alignImage,
  flipImage,
  imageAngle,
  imageExtents,
  imageTransform,
  sketchAngle,
} from "../src/imageOrientation";
import {
  maxCalibrationZoom,
  navigateCalibration,
} from "../src/calibrationView";
import {
  calibrateImage,
  calibrationPoints,
  fitImage,
  ImageCalibration,
  movedImage,
  onImage,
} from "../src/SketchImage";
import {
  parseHistory,
  recordChanges,
  serializeHistory,
  startHistory,
} from "../src/history";
import { hasSketchProfile, initialProject, type Sketch } from "../src/model";

test("reference images fit off-center faces without cropping or stretching", () => {
  const face = { left: -20, right: 40, bottom: 10, top: 50 };
  expect(fitImage(2, face)).toEqual({ x: 10, y: 30, width: 60 });
  expect(fitImage(0.5, face)).toEqual({ x: 10, y: 30, width: 20 });
});

const reference = {
  source: {
    name: "template.png",
    dataUrl: "data:image/png;base64,AA==",
    aspect: 2,
  },
  opacity: 50,
  x: 10,
  y: 30,
  width: 60,
};

test("calibration frames the full image without sketch overlays or fading", () => {
  const html = renderToStaticMarkup(
    <ImageCalibration image={reference} apply={() => {}} cancel={() => {}} />,
  );
  expect(html).toContain('viewBox="-20 -45 60 30"');
  expect(html).toMatch(/<image [^>]*opacity="1"/);
  expect(html).toContain("Known length (mm)");
  expect(html).toContain('aria-label="Align image horizontally"');
  expect(html).toContain('aria-label="Align image vertically"');
  expect(html).toContain('aria-label="Flip image horizontally"');
  expect(html).toContain('aria-label="Flip image vertically"');
  expect(html).toContain('aria-label="Horizontal"');
  expect(html).toContain('aria-label="Vertical"');
  expect(html).toContain("Angle (°)");
  expect(html).toContain('value="42"');
  expect(html).toContain('d="M-11,40.5L31,40.5"');
  expect(html).not.toMatch(/<input [^>]+disabled/);
  expect(html).toContain('aria-label="Fit image"');
  expect(html).not.toContain("sketch-vectors");
  expect(html).not.toContain("dots");
});

test("alignment takes the shortest turn, keeps the picked pixels and preserves scale", () => {
  const image = calibrateImage(reference, [-5, 37.5], [25, 22.5], 50)!;
  const points = calibrationPoints(image);
  const degrees = angle(minus(points[1], points[0]));
  const horizontal = alignImage(image, points, 0);
  expect(horizontal.rotation).toBeCloseTo(26.56505118);
  expect(sketchAngle(horizontal, degrees)).toBeCloseTo(0);
  const vertical = alignImage(image, points, 90);
  expect(vertical.rotation).toBeCloseTo(-63.43494882);
  expect(sketchAngle(vertical, degrees)).toBeCloseTo(-90);
  expect(alignImage(image, [points[1], points[0]], 90).rotation).toBeCloseTo(
    vertical.rotation!,
  );
  expect(calibrationPoints(vertical)).toEqual(points);
  expect(vertical.width).toBe(image.width);
  expect(vertical.source).toBe(image.source);
  expect([vertical.x, vertical.y]).toEqual([image.x, image.y]);
});

test("rotation and reflections preserve the line lock in image coordinates", () => {
  const rotated = { ...reference, rotation: 30 };
  const flipped = flipImage(rotated, "flipX");
  expect(sketchAngle(rotated, 12)).toBe(42);
  expect(sketchAngle(flipped, 12)).toBe(-42);
  expect(imageAngle(flipped, -42)).toBe(12);
  expect(imageTransform(flipped)).toBe(
    "translate(10 -30) rotate(30) scale(-1 1) translate(-10 30)",
  );
  const both = flipImage(flipped, "flipY");
  expect(sketchAngle(both, 12)).toBe(42);
  expect(imageTransform(both)).toContain("scale(-1 -1)");
  for (const image of [rotated, flipped, both]) {
    const points = rotateCalibrationLine(image, calibrationPoints(image), 12);
    const aligned = alignImage(image, points, 0);
    expect(sketchAngle(aligned, 12)).toBeCloseTo(0);
  }
});

test("fit and calibration framing use the rotated image bounds", () => {
  const face = { left: -20, right: 40, bottom: 10, top: 50 };
  const vertical = fitImage(2, face, 90);
  expect(vertical.width).toBeCloseTo(40);
  expect(imageExtents({ ...reference, rotation: 90 }).width).toBeCloseTo(30);
  const diagonal = imageExtents({
    ...reference,
    ...fitImage(2, face, -45),
    rotation: -45,
  });
  expect(diagonal.width).toBeCloseTo(40);
  expect(diagonal.height).toBeCloseTo(40);
  expect(imageTransform(reference)).toBeUndefined();
});

test("the center moves the line, the ends resize it and a miss redraws", () => {
  const points = calibrationPoints(reference);
  expect(calibrationHandle(points, [10, 40.5], 5, false)).toBe("line");
  expect(calibrationHandle(points, [-10, 40.5], 5, false)).toBe(0);
  expect(calibrationHandle(points, [31, 40.5], 5, false)).toBe(1);
  expect(calibrationHandle(points, [10, 38.5], 5, false)).toBeNull();
  expect(calibrationHandle(points, [10, 38.5], 5, true)).toBe("line");
  expect(calibrationHandle(points, [10, 38.5], 10, true)).toBeNull();
  expect(calibrationHandle(points, [10, 40.5], 0.5, true)).toBe("line");
});

test("moving an angled calibration line keeps both ends together at the image edges", () => {
  const points: [[number, number], [number, number]] = [
    [25, 21],
    [0, 40],
  ];
  const vector = minus(points[1], points[0]);
  expect(translateCalibrationLine(reference, points, [2.25, -5])).toEqual([
    [27.25, 16],
    [2.25, 35],
  ]);
  for (const delta of [
    [200, 150],
    [-300, -100],
    [100, 1],
  ] as [number, number][]) {
    const [a, b] = translateCalibrationLine(reference, points, delta);
    expect(onImage(reference, a)).toBe(true);
    expect(onImage(reference, b)).toBe(true);
    expect(minus(b, a)).toEqual(vector);
  }
});

test("angle presets keep endpoints inside wide images and enforce exact axes", () => {
  const horizontal = calibrationPoints(reference);
  expect(rotateCalibrationLine(reference, horizontal, 0)).toEqual(horizontal);
  expect(rotateCalibrationLine(reference, horizontal, 90)).toEqual([
    [10, 15],
    [10, 45],
  ]);
  expect(calibrationEndpoint(reference, [3, 25], [38, 40], 0)).toEqual([
    38, 25,
  ]);
  expect(calibrationEndpoint(reference, [3, 25], [38, 40], 90)).toEqual([
    3, 40,
  ]);
  expect(calibrationEndpoint(reference, [3, 25], [38, 40])).toEqual([38, 40]);
});

test("rotating preserves the span where it fits, including at the image edge", () => {
  for (const degrees of [-32.75, 38.25, 120, 179]) {
    const [a, b] = rotateCalibrationLine(
      reference,
      [
        [-20, 45],
        [0, 45],
      ],
      degrees,
    );
    expect(angle(minus(b, a))).toBeCloseTo(degrees, 9);
    expect(length(minus(b, a))).toBeCloseTo(20, 9);
    expect(onImage(reference, a)).toBe(true);
    expect(onImage(reference, b)).toBe(true);
  }
});

test("angle-locked dragging clips at the image boundary in either direction", () => {
  for (const sign of [-1, 1]) {
    const end = calibrationEndpoint(
      reference,
      [10, 30],
      [10 + 90 * sign, 30],
      45,
    );
    expect(end[0]).toBeCloseTo(10 + 15 * sign);
    expect(end[1]).toBeCloseTo(30 + 15 * sign);
  }
});

test("applying a custom direction retains the lock and unlocking clears it", () => {
  const points = rotateCalibrationLine(
    reference,
    calibrationPoints(reference),
    -15.5,
  );
  const saved = calibrateImage(reference, ...points, 25, -15.5)!;
  expect(saved.calibrationAngle).toBe(-15.5);
  const [a, b] = calibrationPoints(saved);
  expect(angle(minus(b, a))).toBeCloseTo(-15.5);
  expect(length(minus(b, a))).toBeCloseTo(25);
  expect(calibrateImage(saved, a, b, 25)?.calibrationAngle).toBeUndefined();
});

test("calibration zoom keeps the chosen detail under the cursor", () => {
  const fit = { center: [10, 30] as [number, number], zoom: 1 };
  const zoomed = navigateCalibration(reference, fit, 4, [-12, 8]);
  expect(zoomed).toEqual({ center: [1, 36], zoom: 4 });
  expect(navigateCalibration(reference, zoomed, 0.25, [-12, 8])).toEqual(fit);
  expect(navigateCalibration(reference, zoomed, 1, [0, 0], [8, -4])).toEqual({
    center: [-1, 37],
    zoom: 4,
  });
});

test("pinching moves the midpoint and keeps the image reachable", () => {
  const fit = { center: [10, 30] as [number, number], zoom: 1 };
  expect(navigateCalibration(reference, fit, 2, [-5, 2], [4, 6])).toEqual({
    center: [3, 29],
    zoom: 2,
  });
  expect(navigateCalibration(reference, fit, 1000).zoom).toBe(
    maxCalibrationZoom,
  );
  expect(navigateCalibration(reference, fit, 0.1, [0, 0], [500, -500])).toEqual(
    {
      center: [-20, 45],
      zoom: 1,
    },
  );
});

test("the initial line spans 70% of the width, 15% down from the top", () => {
  const image = {
    ...reference,
    width: 80,
    source: { ...reference.source, aspect: 0.5 },
  };
  const [start, end] = calibrationPoints(image);
  expect(start).toEqual([-18, 86]);
  expect(end).toEqual([38, 86]);
  expect(calibrateImage(image, start, end, 56)?.width).toBe(80);
});

test("calibration picks must fall within the image in sketch coordinates", () => {
  expect(onImage(reference, [-20, 45])).toBe(true);
  expect(onImage(reference, [40, 15])).toBe(true);
  expect(onImage(reference, [40.01, 30])).toBe(false);
  expect(onImage(reference, [10, 14.99])).toBe(false);
});

test("moving an image translates both calibration marks without rescaling", () => {
  const image = calibrateImage(
    reference,
    [-5, 37.5],
    [25, 22.5],
    Math.hypot(30, 15),
  )!;
  const moved = movedImage(image, [-3.25, 6.5]);
  expect(moved).toEqual({ ...image, x: 6.75, y: 36.5 });
  expect(moved.source).toBe(image.source);
  expect(calibrationPoints(moved)).toEqual([
    [-8.25, 44],
    [21.75, 29],
  ]);
  expect(image.x).toBe(10);
  expect(image.y).toBe(30);
});

test("calibration uses the full diagonal and preserves the center and aspect", () => {
  const scaled = calibrateImage(reference, [2.5, 25], [10, 35], 25)!;
  expect(scaled).toMatchObject({ ...reference, width: 120 });
  expect(scaled.source).toBe(reference.source);
  expect(reference.width).toBe(60);
  expect(calibrateImage(scaled, [10, 40], [10, 20], 5.5)?.width).toBeCloseTo(
    33,
  );
});

test("applied endpoints follow the image through resizing, moving and reopening", () => {
  const image = calibrateImage(
    reference,
    [-5, 37.5],
    [25, 22.5],
    Math.hypot(60, 30),
  )!;
  expect(image.calibration).toEqual([
    [0.25, 0.25],
    [0.75, 0.75],
  ]);
  const restored = JSON.parse(JSON.stringify(image));
  expect(calibrationPoints(restored)).toEqual([
    [-20, 45],
    [40, 15],
  ]);
  expect(calibrationPoints({ ...restored, x: 0, y: 0, width: 40 })).toEqual([
    [-10, 5],
    [10, -5],
  ]);
});

test("invalid calibration lengths and widths cannot change the image", () => {
  expect(calibrateImage(reference, [1, 21], [1, 21], 10)).toBeNull();
  for (const distance of [0, -5, NaN, Infinity, 0.0001, 100000]) {
    expect(calibrateImage(reference, [1, 21], [11, 21], distance)).toBeNull();
  }
});

function renderSketch(opacity?: number) {
  const sketch: Sketch = {
    id: "trace",
    kind: "sketch",
    face: { index: 0, origin: [0, 0, 0], normal: [0, 0, 1] },
    outline: [[-20, 10, 40, 50]],
    entities: [],
    referenceImage:
      opacity === undefined ? undefined : { ...reference, opacity },
  };
  expect(hasSketchProfile(sketch)).toBe(false);
  return renderToStaticMarkup(
    <SketchEditor
      sketch={sketch}
      params={initialProject().presets.custom}
      mode="custom"
      boxCenter={[0, 0]}
      optionsContainer={null}
      editing
      requiresProfile={false}
      onClose={() => {}}
      onSave={() => {}}
    />,
  );
}

test("the image sits upright behind the drawing and never intercepts picks", () => {
  const html = renderSketch(35);
  const image = html.match(/<image [^>]+>/)?.[0];
  expect(image).toContain('x="-20" y="-45" width="60" height="30"');
  expect(image).toContain('opacity="0.35"');
  expect(image).toContain('pointer-events="none"');
  expect(html.indexOf("<image ")).toBeLessThan(
    html.indexOf('fill="url(#dots)"'),
  );
  expect(html.indexOf("<image ")).toBeLessThan(
    html.indexOf('id="sketch-vectors"'),
  );
});

test("zero and full opacity survive reopening and older sketches have no image", () => {
  expect(renderSketch(0)).toMatch(/<image [^>]*opacity="0"/);
  expect(renderSketch(100)).toMatch(/<image [^>]*opacity="1"/);
  expect(renderSketch()).not.toContain("<image ");
});

test("history stores each image once and distinguishes replacements from opacity edits", () => {
  const first = {
    name: "trace.png",
    dataUrl: "data:image/png;base64,AAAA",
    aspect: 1,
  };
  const second = { ...first, dataUrl: "data:image/png;base64,BBBB" };
  const sketch = { referenceImage: { source: first, opacity: 50 } };
  const faded = { referenceImage: { source: first, opacity: 20 } };
  const replacement = { referenceImage: { source: second, opacity: 20 } };
  const history = recordChanges(startHistory("Upload", sketch), [
    { label: "No change", value: structuredClone(sketch) },
    { label: "Fade", value: faded },
    { label: "Replace", value: replacement },
    { label: "Restore", value: sketch },
  ]);
  expect(history.entries.map((entry) => entry.label)).toEqual([
    "Upload",
    "Fade",
    "Replace",
    "Restore",
  ]);
  const backup = serializeHistory(history);
  expect(backup.match(/data:image/g)).toHaveLength(2);
  expect(parseHistory(backup)).toEqual(history);
  expect(parseHistory(JSON.stringify(history))).toEqual(history);
});
