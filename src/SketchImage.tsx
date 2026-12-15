import { Field, Help } from "./help/Field";
import {
  Expand,
  FlipHorizontal2,
  FlipVertical2,
  Hand,
  ImagePlus,
  Lock,
  LockOpen,
  Minus,
  Move,
  MoveHorizontal,
  MoveVertical,
  Plus,
  Replace,
  RotateCcw,
  RotateCw,
  Ruler,
  Trash2,
} from "lucide-react";
import { useRef, useState } from "react";
import {
  calibrationEndpoint,
  calibrationHandle,
  rotateCalibrationLine,
  translateCalibrationLine,
} from "./calibrationLine";
import { maxCalibrationZoom, useCalibrationView } from "./calibrationView";
import {
  alignImage,
  flipImage,
  imageAngle,
  imageExtents,
  imageTransform,
  sketchAngle,
} from "./imageOrientation";
import type { Pt, SketchImage } from "./model";
import { numberField } from "./numberField";
import { angle, length, minus, plus } from "./sketchGeometry";

type Bounds = { left: number; right: number; bottom: number; top: number };

export function fitImage(aspect: number, face: Bounds, rotation = 0) {
  const { left, right, bottom, top } = face;
  const unit = imageExtents({ width: 1, source: { aspect }, rotation });
  return {
    x: (left + right) / 2,
    y: (bottom + top) / 2,
    width: Math.min((right - left) / unit.width, (top - bottom) / unit.height),
  };
}

export function onImage(image: SketchImage, [x, y]: Pt) {
  return (
    Math.abs(x - image.x) <= image.width / 2 &&
    Math.abs(y - image.y) <= image.width / image.source.aspect / 2
  );
}

export function calibrationPoints(image: SketchImage): [Pt, Pt] {
  const [a, b] = image.calibration ?? [
    [0.15, 0.15],
    [0.85, 0.15],
  ];
  const point = ([u, v]: Pt): Pt => [
    image.x + (u - 0.5) * image.width,
    image.y + ((0.5 - v) * image.width) / image.source.aspect,
  ];
  return [point(a), point(b)];
}

export function calibrateImage(
  image: SketchImage,
  start: Pt,
  end: Pt,
  knownLength: number,
  calibrationAngle?: number,
): SketchImage | null {
  const measured = length(minus(end, start));
  const width = image.width * (knownLength / measured);
  // Match the manual width field, without clamping to an incorrect scale.
  if (!Number.isFinite(width) || width < 0.01 || width > 10000) return null;
  const fraction = ([x, y]: Pt): Pt => [
    0.5 + (x - image.x) / image.width,
    0.5 - (y - image.y) / (image.width / image.source.aspect),
  ];
  return {
    ...image,
    width,
    calibration: [fraction(start), fraction(end)],
    calibrationAngle,
  };
}

function ImageOrientation({
  image,
  line,
  change,
}: {
  image: SketchImage;
  line?: [Pt, Pt];
  change: (label: string, next: SketchImage) => void;
}) {
  const rotation = image.rotation ?? 0;
  function rotate(degrees: number) {
    change("Rotate reference image", { ...image, rotation: degrees % 360 });
  }
  return (
    <div
      className="image-orientation"
      role="group"
      aria-label="Image orientation"
    >
      {numberField("imageRotate", "Image rotation (°)", rotation, rotate)}
      <div className="orientation-buttons">
        <button
          type="button"
          aria-label="Rotate image left"
          title="Rotate image left 90°"
          onClick={() => rotate(rotation + 90)}
        >
          <RotateCcw />
        </button>
        <button
          type="button"
          aria-label="Rotate image right"
          title="Rotate image right 90°"
          onClick={() => rotate(rotation - 90)}
        >
          <RotateCw />
        </button>
        <button
          type="button"
          aria-label="Flip image horizontally"
          title="Flip image horizontally"
          aria-pressed={!!image.flipX}
          onClick={() =>
            change("Flip image horizontally", flipImage(image, "flipX"))
          }
        >
          <FlipHorizontal2 />
        </button>
        <button
          type="button"
          aria-label="Flip image vertically"
          title="Flip image vertically"
          aria-pressed={!!image.flipY}
          onClick={() =>
            change("Flip image vertically", flipImage(image, "flipY"))
          }
        >
          <FlipVertical2 />
        </button>
      </div>
      {line && (
        <div className="align-image">
          Align image to line
          <div className="orientation-buttons">
            <button
              type="button"
              aria-label="Align image horizontally"
              title="Rotate the image until the reference line is horizontal"
              onClick={() =>
                change("Align image horizontally", alignImage(image, line, 0))
              }
            >
              <MoveHorizontal /> Horizontal
            </button>
            <button
              type="button"
              aria-label="Align image vertically"
              title="Rotate the image until the reference line is vertical"
              onClick={() =>
                change("Align image vertically", alignImage(image, line, 90))
              }
            >
              <MoveVertical /> Vertical
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function CalibrationLine({ start, end }: { start: Pt; end: Pt }) {
  // Round caps on zero-length segments mark the picks at any sketch scale.
  const dots = `M${start}h0 M${end}h0`;
  const line = `M${start}L${end}`;
  return (
    <g strokeLinecap="round" fill="none" cursor="grab">
      <title>Drag the line to move it, or drag an endpoint to adjust it.</title>
      <path
        d={line}
        stroke="transparent"
        strokeWidth="16"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={line}
        stroke="white"
        strokeWidth="4"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={line}
        stroke="#b04613"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={dots}
        stroke="#b04613"
        strokeWidth="16"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={dots}
        stroke="white"
        strokeWidth="10"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={dots}
        stroke="transparent"
        strokeWidth="28"
        vectorEffect="non-scaling-stroke"
      />
    </g>
  );
}

export function ImageCalibration({
  image: initialImage,
  apply,
  cancel,
}: {
  image: SketchImage;
  apply: (image: SketchImage) => void;
  cancel: () => void;
}) {
  const [image, setImage] = useState(initialImage);
  const { x, y } = image;
  const { width, height } = imageExtents(image);
  const [points, setPoints] = useState(() => calibrationPoints(image));
  const [start, end] = points;
  const [lockedAngle, setLockedAngle] = useState(image.calibrationAngle);
  const [angleEdit, setAngleEdit] = useState<{
    text: string;
    original: [Pt, Pt];
  }>();
  const localAngle = lockedAngle ?? angle(minus(end, start));
  const currentAngle = Number(sketchAngle(image, localAngle).toFixed(6));
  function setDirection(degrees: number, original = points) {
    const local = imageAngle(image, degrees);
    setLockedAngle(local);
    setPoints(rotateCalibrationLine(image, original, local));
  }
  const [value, setValue] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const view = useCalibrationView(image);
  const drawing = useRef<SVGGElement>(null);
  const measured = length(minus(end, start));
  const result = calibrateImage(
    image,
    start,
    end,
    value === undefined ? measured : Number(value),
    lockedAngle,
  );
  const drag = useRef<{
    pointer: number;
    down: Pt;
    original: [Pt, Pt];
    handle: ReturnType<typeof calibrationHandle>;
  } | null>(null);

  function pick(event: React.PointerEvent<SVGSVGElement>) {
    const matrix = drawing.current!.getScreenCTM()!;
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(
      matrix.inverse(),
    );
    return { point: [p.x, -p.y] as Pt, scale: Math.hypot(matrix.a, matrix.b) };
  }

  function begin(event: React.PointerEvent<SVGSVGElement>) {
    const action = view.begin(event);
    if (!action) return;
    setAngleEdit(undefined);
    if (action === "pan") {
      // When a second finger lands, undo any provisional one-finger edit.
      if (drag.current) setPoints(drag.current.original);
      drag.current = null;
      return;
    }
    const { point, scale } = pick(event);
    const handle = calibrationHandle(
      points,
      point,
      scale,
      event.pointerType === "touch",
    );
    if (handle === null && !onImage(image, point)) return;
    drag.current = {
      pointer: event.pointerId,
      down: point,
      original: points,
      handle,
    };
  }

  function move(event: React.PointerEvent<SVGSVGElement>) {
    const gesture = drag.current;
    view.move(event, !!gesture);
    if (!gesture || event.pointerId !== gesture.pointer) return;
    const { point, scale } = pick(event);
    const { down, original, handle } = gesture;
    const delta = minus(point, down);
    if (handle === "line") {
      setPoints(translateCalibrationLine(image, original, delta));
      return;
    }
    // Keep the existing line until a redraw has two distinct endpoints.
    if (handle === null && length(delta) * scale < 2) {
      setPoints(original);
      return;
    }
    const target = handle === null ? point : plus(original[handle], delta);
    const anchor = handle === null ? down : original[handle === 0 ? 1 : 0];
    const endpoint = calibrationEndpoint(image, anchor, target, lockedAngle);
    if (length(minus(endpoint, anchor)) * scale >= 2)
      setPoints(handle === 0 ? [endpoint, anchor] : [anchor, endpoint]);
  }

  return (
    <section className="image-calibration" aria-label="Calibrate image">
      <ImageOrientation
        image={image}
        line={points}
        change={(_, next) => {
          setImage(next);
          view.reset();
        }}
      />
      <svg
        ref={view.svg}
        className={view.panning ? "panning" : undefined}
        aria-label="Drag the reference line to move it, adjust either endpoint, or drag elsewhere to redraw"
        viewBox={`${x - width / 2} ${-y - height / 2} ${width} ${height}`}
        onContextMenu={(event) => event.preventDefault()}
        onPointerDown={begin}
        onPointerMove={move}
        onPointerUp={(event) => {
          move(event);
          view.end(event.pointerId);
          const gesture = drag.current;
          if (gesture?.pointer !== event.pointerId) return;
          drag.current = null;
          if (event.pointerType === "mouse" && gesture.handle !== "line")
            input.current?.select();
        }}
        onLostPointerCapture={(event) => {
          view.end(event.pointerId);
          if (drag.current?.pointer !== event.pointerId) return;
          setPoints(drag.current.original);
          drag.current = null;
        }}
      >
        <g transform={view.transform}>
          <ImageUnderlay image={image} opacity={100} />
          <g ref={drawing} transform={imageTransform(image)}>
            <g transform="scale(1 -1)">
              <CalibrationLine start={start} end={end} />
            </g>
          </g>
        </g>
      </svg>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (result) apply(result);
        }}
      >
        <div
          className="view-tools"
          role="group"
          aria-label="Calibration view"
          onMouseDown={(event) => event.preventDefault()}
        >
          <button
            type="button"
            title="Pan · Space-drag or middle-drag"
            aria-label="Pan"
            aria-pressed={view.pan}
            className={view.pan ? "active" : ""}
            onClick={view.togglePan}
          >
            <Hand />
          </button>
          <i />
          <button
            type="button"
            aria-label="Zoom out"
            title="Zoom out"
            disabled={view.zoom <= 1}
            onClick={() => view.zoomBy(1 / 1.5)}
          >
            <Minus />
          </button>
          <span>{Math.round(view.zoom * 100)}%</span>
          <button
            type="button"
            aria-label="Zoom in"
            title="Zoom in"
            disabled={view.zoom >= maxCalibrationZoom}
            onClick={() => view.zoomBy(1.5)}
          >
            <Plus />
          </button>
          <button
            type="button"
            aria-label="Fit image"
            title="Fit image"
            onClick={view.reset}
          >
            <Expand />
          </button>
        </div>
        <div
          className="view-tools calibration-angle"
          role="group"
          aria-label="Reference line direction"
        >
          <button
            type="button"
            title="Horizontal · 0°"
            aria-label="Horizontal"
            aria-pressed={lockedAngle !== undefined && currentAngle % 180 === 0}
            onClick={() => setDirection(0)}
          >
            <MoveHorizontal />
          </button>
          <button
            type="button"
            title="Vertical · 90°"
            aria-label="Vertical"
            aria-pressed={
              lockedAngle !== undefined && Math.abs(currentAngle % 180) === 90
            }
            onClick={() => setDirection(90)}
          >
            <MoveVertical />
          </button>
          <i />
          <Field topic="lineAngle" label="Angle (°)">
            <input
              type="number"
              step="any"
              title="Degrees counterclockwise from horizontal"
              value={angleEdit?.text ?? currentAngle}
              onFocus={(event) => event.target.select()}
              onChange={(event) => {
                const original = angleEdit?.original ?? points;
                const { value, valueAsNumber } = event.target;
                setAngleEdit({ text: value, original });
                if (Number.isFinite(valueAsNumber))
                  setDirection(valueAsNumber, original);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  event.currentTarget.blur();
                }
              }}
              onBlur={() => setAngleEdit(undefined)}
            />
          </Field>
          <button
            type="button"
            title={
              lockedAngle === undefined
                ? "Lock the current angle"
                : "Unlock for free dragging"
            }
            aria-label="Lock angle"
            aria-pressed={lockedAngle !== undefined}
            onClick={() =>
              setLockedAngle(lockedAngle === undefined ? localAngle : undefined)
            }
          >
            {lockedAngle === undefined ? <LockOpen /> : <Lock />}
          </button>
        </div>
        <Field topic="calibration" label="Known length (mm)">
          <input
            ref={input}
            required
            type="number"
            step="any"
            min="0"
            value={value ?? Number(measured.toPrecision(7))}
            onFocus={(event) => event.target.select()}
            onChange={(event) => setValue(event.target.value)}
            onBlur={() => {
              if (!result) setValue(undefined);
            }}
          />
        </Field>
        {!result && (
          <p role="alert">
            {Number(value) <= 0
              ? "Enter a length greater than zero."
              : "Image width must be between 0.01 and 10,000 mm."}
          </p>
        )}
        <div className="image-actions">
          <button type="button" className="secondary" onClick={cancel}>
            Cancel
          </button>
          <button className="action" disabled={!result}>
            Apply scale
          </button>
        </div>
      </form>
    </section>
  );
}

async function readImage(file: File): Promise<SketchImage["source"]> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const { naturalWidth: w, naturalHeight: h } = image;
    if (!w || !h) throw Error("Empty image");
    // Store a bounded, static copy even for large photos or animated files.
    const scale = Math.min(1, 2048 / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const context = canvas.getContext("2d");
    if (!context) throw Error("Cannot read image");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return {
      name: file.name,
      dataUrl: canvas.toDataURL("image/webp", 0.92),
      aspect: w / h,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function ImageUnderlay({
  image,
  opacity = image.opacity,
}: {
  image: SketchImage;
  opacity?: number;
}) {
  const { source, x, y, width } = image;
  const height = width / source.aspect;
  // The drawing's Y axis points up, but SVG image rows run down.
  return (
    <image
      href={source.dataUrl}
      transform={imageTransform(image)}
      x={x - width / 2}
      y={-y - height / 2}
      width={width}
      height={height}
      opacity={opacity / 100}
      pointerEvents="none"
      aria-hidden="true"
    />
  );
}

export function movedImage(image: SketchImage, [dx, dy]: Pt): SketchImage {
  const limit = (n: number) => Math.max(-10000, Math.min(10000, n));
  return { ...image, x: limit(image.x + dx), y: limit(image.y + dy) };
}

// This target sits above the vectors only while the Move image tool is active.
export function ImageMoveTarget({
  image,
  preview,
  commit,
}: {
  image: SketchImage;
  preview: (next?: SketchImage) => void;
  commit: (next: SketchImage) => void;
}) {
  const drag = useRef<{
    pointer: number;
    start: Pt;
    original: SketchImage;
  } | null>(null);
  const height = image.width / image.source.aspect;
  function point(event: React.PointerEvent<SVGRectElement>): Pt {
    // Drag in the sketch frame even when the hit target itself is rotated.
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(
      (event.currentTarget.parentNode as SVGGElement).getScreenCTM()!.inverse(),
    );
    return [p.x, p.y];
  }
  function update(event: React.PointerEvent<SVGRectElement>, finish: boolean) {
    const gesture = drag.current;
    if (gesture?.pointer !== event.pointerId) return;
    const next = movedImage(
      gesture.original,
      minus(point(event), gesture.start),
    );
    if (!finish) return preview(next);
    drag.current = null;
    preview();
    commit(next);
  }
  return (
    <rect
      className="image-move-target"
      transform={
        image.rotation
          ? `rotate(${image.rotation} ${image.x} ${image.y})`
          : undefined
      }
      x={image.x - image.width / 2}
      y={image.y - height / 2}
      width={image.width}
      height={height}
      fill="transparent"
      stroke="#b04613"
      strokeWidth="2"
      strokeDasharray="6 4"
      vectorEffect="non-scaling-stroke"
      onPointerDown={(event) => {
        if (event.button !== 0 || drag.current) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = {
          pointer: event.pointerId,
          start: point(event),
          original: image,
        };
      }}
      onPointerMove={(event) => update(event, false)}
      onPointerUp={(event) => update(event, true)}
      onLostPointerCapture={(event) => {
        if (drag.current?.pointer !== event.pointerId) return;
        drag.current = null;
        preview();
      }}
    />
  );
}

export function SketchImageControls({
  image,
  face,
  loading,
  setLoading,
  preview,
  setPreview,
  calibrate,
  moving,
  toggleMove,
  change,
}: {
  image?: SketchImage;
  face: Bounds;
  loading: boolean;
  setLoading: (loading: boolean) => void;
  preview?: number;
  setPreview: (value?: number) => void;
  calibrate: () => void;
  moving: boolean;
  toggleMove?: () => void;
  change: (label: string, image?: SketchImage) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const details = useRef<HTMLDetailsElement>(null);
  const [error, setError] = useState(false);
  async function upload(file: File) {
    setLoading(true);
    setError(false);
    try {
      const source = await readImage(file);
      change(image ? "Replace reference image" : "Add reference image", {
        source,
        ...fitImage(source.aspect, face),
        opacity: image?.opacity ?? 50,
      });
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  function adjust(label: string, delta: Partial<SketchImage>) {
    if (image) change(label, { ...image, ...delta });
  }
  const opacity = preview ?? image?.opacity;
  return (
    <div className="sketch-image" role="group" aria-label="Reference image">
      <input
        ref={input}
        type="file"
        hidden
        accept="image/*"
        aria-label="Upload reference image"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void upload(file);
        }}
      />
      <div className="image-actions">
        {image && <span title={image.source.name}>{image.source.name}</span>}
        <button
          className="secondary"
          disabled={loading}
          onClick={() => input.current?.click()}
          title={image ? "Replace reference image" : "Upload an image to trace"}
        >
          {image ? <Replace size={14} /> : <ImagePlus size={16} />}
          {loading ? "Loading…" : image ? "Replace" : "Add reference image"}
        </button>
        {image && (
          <button
            className="secondary"
            disabled={loading}
            aria-label="Remove reference image"
            title="Remove reference image"
            onClick={() => {
              setError(false);
              change("Remove reference image");
            }}
          >
            <Trash2 size={14} />
          </button>
        )}
      </div>
      {error && (
        <p role="alert">
          Couldn’t open this image. Try a PNG, JPEG or WebP file.
        </p>
      )}
      {image && (
        <>
          <div className="image-opacity">
            Opacity <Help topic="opacity" />
            <input
              type="range"
              aria-label="Image opacity"
              min={0}
              max={100}
              value={opacity}
              aria-valuetext={opacity + "%"}
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                setPreview(image.opacity);
              }}
              onChange={(event) => {
                const value = event.target.valueAsNumber;
                if (preview === undefined)
                  adjust("Image opacity", { opacity: value });
                else setPreview(value);
              }}
              onLostPointerCapture={(event) => {
                if (preview === undefined) return;
                setPreview();
                adjust("Image opacity", {
                  opacity: event.currentTarget.valueAsNumber,
                });
              }}
            />
            <span>{opacity}%</span>
          </div>
          <div className="image-tools">
            <button
              className="secondary"
              disabled={loading}
              onClick={calibrate}
              title="Drag the line endpoints to marks a known distance apart"
            >
              <Ruler size={16} />
              Calibrate image
            </button>
            <button
              className="secondary"
              aria-pressed={moving}
              disabled={loading || !toggleMove}
              title="Drag the reference image on the sketch"
              onClick={() => {
                if (!moving && details.current) details.current.open = true;
                toggleMove?.();
              }}
            >
              <Move size={16} />
              Move image
            </button>
          </div>
          <details>
            <summary>Rotate &amp; flip</summary>
            <ImageOrientation
              image={image}
              line={image.calibration && calibrationPoints(image)}
              change={change}
            />
          </details>
          <details ref={details}>
            <summary>Size &amp; position</summary>
            {numberField(
              "imageWidth",
              "Width (mm)",
              image.width,
              (width) => adjust("Resize image", { width }),
              0.01,
            )}
            {numberField("imageX", "Center X (mm)", image.x, (x) =>
              adjust("Move image", { x }),
            )}
            {numberField("imageY", "Center Y (mm)", image.y, (y) =>
              adjust("Move image", { y }),
            )}
            <button
              className="secondary"
              onClick={() =>
                adjust(
                  "Fit image to face",
                  fitImage(image.source.aspect, face, image.rotation),
                )
              }
            >
              Fit to face
            </button>
          </details>
        </>
      )}
    </div>
  );
}
