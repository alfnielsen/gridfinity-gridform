import { edgeChain, type Chain } from "./finishEdges";
import { sectionGeometry, type Section, type Probe } from "./modelInspection";
import { useEffect, useRef, useState } from "react";
import {
  DimensionHandles,
  type DimensionLayer,
  type DimensionProps,
} from "./DimensionHandles";
import * as T from "three";
import { dispose, referenceLayer, type LayoutContext } from "./layoutObjects";
import type { Instance } from "./layoutPlacement";
import { layoutDrag } from "./layoutDrag";
import { surfaceGeometry } from "./surfaceGeometry";
import { createFeaturePicker, featureHighlight } from "./featureHighlight";
import { featureFrame, type FeatureView } from "./featureView";
import type { MenuAnchor } from "./FeatureMenu";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  Box,
  ChevronDown,
  Expand,
  Focus,
  Scan,
  Grid2X2,
  Layers3,
  Move,
  Hand,
  Maximize,
  Minus,
  MousePointer2,
  Plus,
  Ruler,
  Rotate3D,
  X,
} from "lucide-react";
import {
  bodyColor,
  clearOpacity,
  paneColor,
  transparentColor,
  type DisplayMesh,
  round,
  type EdgeRef,
  type FaceRef,
  type ModelMesh,
  type Project,
  type Vec,
} from "./model";

import { projectBoundary, outlineFromBoundary } from "./sketchGeometry";
import type { Boundary } from "./model";
export type Pick = "face" | "edge" | "push" | null;
export type Selection =
  | {
      point: Vec;
      owner: string;
      face: FaceRef;
      outline: number[][];
      boundary: Boundary[];
    }
  | { point: Vec; edge: EdgeRef; group: EdgeRef[] };
type Props = DimensionProps & {
  layoutContext?: LayoutContext;
  placements?: Instance[];
  onMove?: (items: Instance[]) => void;
  finishMove: () => void;
  adjusting: boolean;
  probes: Probe[];
  section: Section | null;
  measuring: boolean;
  tools: React.ReactNode;
  mesh: ModelMesh | null;
  thumbnailKey?: string;
  onThumbnail: (image: { key: string; src: string }) => void;
  finishPreview?: DisplayMesh;
  project: Project;
  featureId: string | null;
  sketchPreview: number[] | null;
  inspect: boolean;
  detail: FeatureView | null;
  detailTitle: string;
  onShowAll: () => void;
  onContext: (anchor: MenuAnchor) => void;
  pointedTitle?: string;
  onPoint: (id: string | null) => void;
  onFeature: (id: string | null) => void;
  pick: Pick;
  chain: Chain;
  selectedEdges: EdgeRef[];
  onPick: (s: Selection) => void;
  cancel: () => void;
  busy: boolean;
  error: string;
  title: string;
  subtitle: string;
};
const vec = (v: Vec) => new T.Vector3(...v);
const isometric: Vec = [0.92, -1.3, 1.05];

// Use the existing GPU buffers with a separate camera and no editor overlays.
function renderThumbnail(renderer: T.WebGLRenderer, model: T.Group, lights: T.Light[], bounds: ModelMesh["bounds"]) {
  const width = 384, height = 288;
  const box = new T.Box3(vec(bounds[0]), vec(bounds[1]));
  const center = box.getCenter(new T.Vector3());
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 12000);
  camera.up.set(0, 0, 1);
  camera.position.copy(center).addScaledVector(vec(isometric), box.getSize(new T.Vector3()).length());
  camera.lookAt(center);
  camera.updateMatrixWorld();
  const size = box.applyMatrix4(camera.matrixWorldInverse).getSize(new T.Vector3());
  const scale = Math.max(size.x / width, size.y / height) * 1.1;
  camera.right = width * scale / 2;
  camera.left = -camera.right;
  camera.top = height * scale / 2;
  camera.bottom = -camera.top;
  camera.updateProjectionMatrix();

  const scene = new T.Scene();
  const copy = model.clone();
  copy.visible = true;
  scene.add(copy, ...lights.map(light => light.clone()));
  const target = new T.WebGLRenderTarget(width, height, { samples: 4, colorSpace: T.SRGBColorSpace });
  const pixels = new Uint8Array(width * height * 4);
  const previous = renderer.getRenderTarget();
  const clipping = renderer.localClippingEnabled;
  const shadows = renderer.shadowMap.enabled;
  try {
    renderer.localClippingEnabled = false;
    renderer.shadowMap.enabled = false;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
  } finally {
    renderer.setRenderTarget(previous);
    renderer.localClippingEnabled = clipping;
    renderer.shadowMap.enabled = shadows;
    target.dispose();
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d")!;
  const image = context.createImageData(width, height);
  // WebGL reads rows from the bottom up.
  const stride = width * 4;
  for (let y = 0; y < height; y++)
    image.data.set(pixels.subarray(y * stride, (y + 1) * stride), (height - y - 1) * stride);
  context.putImageData(image, 0, 0);
  return canvas.toDataURL("image/webp", 0.86);
}

function createView(
  host: HTMLDivElement,
  overlay: SVGSVGElement,
  axis: SVGSVGElement,
  select: (s: Selection) => void,
  point: Props["onPoint"],
  choose: Props["onFeature"],
  context: Props["onContext"],
  redrawDimensions: () => void,
) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  host.prepend(renderer.domElement);
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-100, 100, 100, -100, 0.1, 12000);
  camera.up.set(0, 0, 1);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.maxPolarAngle = Math.PI;
  controls.minZoom = 0.12;
  controls.maxZoom = 12;
  const grid = new T.GridHelper(1800, 180, "#b8bbae", "#cdd0c4");
  grid.rotation.x = Math.PI / 2;
  grid.position.z = -0.42;
  grid.material.transparent = true;
  grid.material.opacity = 0.37;
  const floor = new T.Mesh(
    new T.PlaneGeometry(2000, 2000),
    new T.ShadowMaterial({ opacity: 0.18 }),
  );
  floor.position.z = -0.27;
  floor.receiveShadow = true;
  const light = new T.DirectionalLight(0xfff0d7, 2.4);
  light.position.set(-100, -160, 300);
  light.castShadow = true;
  Object.assign(light.shadow.camera, {
    left: -260,
    right: 260,
    top: 260,
    bottom: -260,
    far: 800,
  });
  light.shadow.mapSize.set(2048, 2048);
  light.shadow.normalBias = 0.18;
  const fill = new T.DirectionalLight(0xffede6, 1.05);
  fill.position.set(130, 100, 120);
  const lights = [light, fill, new T.HemisphereLight(0xfffaf3, 0x89765a, 1.6)];
  scene.add(grid, floor, ...lights);
  const plastic = new T.MeshStandardMaterial({
    color: bodyColor,
    roughness: 0.7,
    metalness: 0.015,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  const outline = new T.LineBasicMaterial({
    color: 0x9b4726,
    transparent: true,
    opacity: 0.48,
  });
  const surface = new T.Mesh(new T.BufferGeometry(), plastic),
    edges = new T.LineSegments(new T.BufferGeometry(), outline);
  surface.castShadow = true;
  surface.receiveShadow = true;
  const coloredParts = new T.Group();
  const paneMaterial = new T.MeshStandardMaterial({
    color: paneColor,
    transparent: true,
    opacity: clearOpacity,
    roughness: 0.22,
    depthWrite: false,
  });
  const panes = new T.Group();
  const assembled = new T.Mesh(new T.BufferGeometry(), plastic);
  const model = new T.Group();
  // Keep the original edges available for raycasting and selection overlays.
  const previewOutline = new T.LineSegments(new T.BufferGeometry(), outline);
  previewOutline.visible = false;
  model.add(surface, edges, previewOutline, coloredParts, panes);
  const solo = new T.Mesh(
    new T.BufferGeometry(),
    new T.MeshStandardMaterial({
      color: bodyColor,
      side: T.DoubleSide,
      flatShading: true,
      roughness: 0.7,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    }),
  );
  const soloEdges = new T.LineSegments(
    new T.BufferGeometry(),
    new T.LineBasicMaterial({
      color: 0x874325,
      transparent: true,
      opacity: 0.7,
    }),
  );
  solo.visible = soloEdges.visible = false;
  scene.add(model, solo, soloEdges);
  const highlight = new T.Mesh(
    new T.BufferGeometry(),
    new T.MeshBasicMaterial({
      color: 0xffe6a1,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  function edgeOverlay(color: number, linewidth: number, order: number) {
    const lines = new LineSegments2(
      new LineSegmentsGeometry(),
      new LineMaterial({ color, linewidth, transparent: true, depthTest: false, depthWrite: false }),
    );
    lines.visible = false;
    lines.renderOrder = order;
    scene.add(lines);
    return lines;
  }
  const pickedEdges = edgeOverlay(0x006683, 4, 5);
  const edgeLight = edgeOverlay(0x32ffeb, 5, 6);
  let chain: Chain = "off";
  let hoveredEdges: number[] = [];
  function drawEdges(lines: LineSegments2, ids: Set<number>) {
    lines.visible = false;
    if (!data || !ids.size) return;
    const positions: number[] = [];
    for (const { start, count, edgeId } of data.edgeGroups) {
      if (!ids.has(edgeId)) continue;
      for (let i = start * 3; i < (start + count) * 3; i++) positions.push(data.lines[i]);
    }
    if (!positions.length) return;
    lines.geometry.dispose();
    lines.geometry = new LineSegmentsGeometry().setPositions(positions);
    lines.visible = true;
  }
  const tint = new T.Mesh(
    new T.BufferGeometry(),
    new T.MeshBasicMaterial({
      color: 0x13bfc2,
      transparent: true,
      opacity: 0.76,
      side: T.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      depthWrite: false,
    }),
  );
  // A faint second pass keeps features on the underside discoverable.
  const hidden = new T.Mesh(
    tint.geometry,
    new T.MeshBasicMaterial({
      color: 0x035864,
      transparent: true,
      opacity: 0.15,
      side: T.DoubleSide,
      depthFunc: T.GreaterDepth,
      depthWrite: false,
    }),
  );
  const profile = new T.LineSegments(
    new T.BufferGeometry(),
    new T.LineBasicMaterial({
      color: 0x004b55,
      depthTest: false,
      transparent: true,
    }),
  );
  tint.renderOrder = 2;
  hidden.renderOrder = 1;
  profile.renderOrder = 3;
  // Keep the selected sketch on its work plane, independent of hover highlights.
  const selectedProfile = new LineSegments2(
    new LineSegmentsGeometry(),
    new LineMaterial({
      color: 0x005466,
      linewidth: 2.5,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  );
  selectedProfile.visible = false;
  selectedProfile.renderOrder = 4;
  scene.add(highlight, tint, hidden, profile, selectedProfile);
  const cutFace = new T.Mesh(
    new T.BufferGeometry(),
    new T.MeshBasicMaterial({
      color: 0x16877e,
      side: T.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  const cutEdges = new T.LineSegments(
    new T.BufferGeometry(),
    new T.LineBasicMaterial({ color: 0x093c39 }),
  );
  const markers = new T.Points(
    new T.BufferGeometry(),
    new T.PointsMaterial({
      color: 0x006a67,
      size: 11,
      sizeAttenuation: false,
      depthTest: false,
      transparent: true,
    }),
  );
  const ruler = new T.Line(
    new T.BufferGeometry(),
    new T.LineBasicMaterial({
      color: 0x006a67,
      depthTest: false,
      transparent: true,
    }),
  );
  markers.renderOrder = 10;
  ruler.renderOrder = 9;
  scene.add(cutFace, cutEdges, markers, ruler);
  let clip: T.Plane | null = null;
  renderer.localClippingEnabled = true;
  let data: ModelMesh | null = null,
    pick: Pick = null,
    dims = true,
    span = 160,
    view = "Isometric",
    picker: ReturnType<typeof createFeaturePicker> | null = null,
    detail: FeatureView | null = null,
    frame: ReturnType<typeof featureFrame> | null = null,
    down: PointerEvent | null = null,
    hoverFrame = 0,
    width = 1,
    height = 1;
  function pose() {
    return {
      position: camera.position.clone(),
      target: controls.target.clone(),
      zoom: camera.zoom,
      span,
      view,
      bounds: JSON.stringify(data?.bounds),
    };
  }
  let previous: ReturnType<typeof pose> | null = null;
  const ray = new T.Raycaster(),
    mouse = new T.Vector2();
  const project = (x: number, y: number, z: number) => {
    const a = new T.Vector3(x, y, z).project(camera);
    return [((a.x + 1) * width) / 2, ((1 - a.y) * height) / 2];
  };
  function render() {
    renderer.render(scene, camera);
    redrawDimensions();
    const directions: Vec[] = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ];
    const colors = ["#b65c45", "#68855e", "#7186a4"];
    const axes = directions
      .map((v, i) => ({
        v: vec(v).applyQuaternion(camera.quaternion.clone().invert()),
        i,
      }))
      .sort((a, b) => a.v.z - b.v.z);
    axis.innerHTML =
      axes
        .map(({ v, i }) => {
          const x = 31 + v.x * 21,
            y = 31 - v.y * 21;
          return (
            '<path d="M31 31 L' +
            x +
            " " +
            y +
            '" stroke="' +
            colors[i] +
            '" stroke-width="1.8"/><text x="' +
            (31 + v.x * 28) +
            '" y="' +
            (34 - v.y * 28) +
            '" text-anchor="middle" fill="' +
            colors[i] +
            '">' +
            "XYZ"[i] +
            "</text>"
          );
        })
        .join("") + '<circle cx="31" cy="31" r="2" fill="#65715b"/>';

    if (!data || !dims) {
      overlay.innerHTML = "";
      return;
    }
    const [[a, b, c], [d, e]] = detail
      ? [detail.region.bounds.min.toArray(), detail.region.bounds.max.toArray()]
      : data.bounds;
    const gap = detail
      ? (36 * (camera.top - camera.bottom)) / (height * camera.zoom)
      : Math.max(9, Math.max(d - a, e - b) * 0.085);
    // A clipped triangle mesh gives approximate extents on curved surfaces.
    const extent = (mm: number) =>
      detail ? "≈" + round(mm) : String(round(mm));
    function dimension(
      start: Vec,
      end: Vec,
      axis: "x" | "y",
      offset: number,
      label: string,
    ) {
      const offsetPt = (v: Vec, k: number): Vec =>
        axis === "x"
          ? [v[0], v[1] + offset * k, v[2]]
          : [v[0] + offset * k, v[1], v[2]];
      const p = project(...offsetPt(start, 1)),
        q = project(...offsetPt(end, 1));
      let angle = (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI;
      if (angle > 90) angle -= 180;
      if (angle < -90) angle += 180;
      const ex = (v: Vec) => {
        const f = project(...offsetPt(v, 0.22)),
          t = project(...offsetPt(v, 1.25));
        return '<path d="M' + f + " L" + t + '"/>';
      };
      return (
        '<g stroke="#70786a" stroke-width=".9" fill="none">' +
        ex(start) +
        ex(end) +
        '<path d="M' +
        p +
        " L" +
        q +
        '"/></g><g transform="translate(' +
        (p[0] + q[0]) / 2 +
        " " +
        (p[1] + q[1]) / 2 +
        ") rotate(" +
        angle +
        ')"><rect x="-32" y="-9" width="64" height="18" rx="3" fill="#eceee6"/><text text-anchor="middle" dy="4" fill="#4a5347" font-size="11">' +
        label +
        " mm</text></g>"
      );
    }
    const front = camera.position.y < controls.target.y ? b : e,
      side = camera.position.x > controls.target.x ? d : a;
    overlay.innerHTML =
      (d - a < 0.01
        ? ""
        : dimension(
            [a, front, c],
            [d, front, c],
            "x",
            front === b ? -gap : gap,
            extent(d - a),
          )) +
      (e - b < 0.01
        ? ""
        : dimension(
            [side, b, c],
            [side, e, c],
            "y",
            side === d ? gap : -gap,
            extent(e - b),
          ));
  }
  function resize() {
    // Keep the camera intact while the sketch workspace hides the model.
    if (!host.clientWidth || !host.clientHeight) return;
    width = host.clientWidth;
    height = host.clientHeight;
    const aspect = width / height;
    const vertical = frame
      ? frame.heightFor(aspect)
      : span / Math.min(aspect, 1.52);
    camera.left = (-vertical * aspect) / 2;
    camera.right = -camera.left;
    camera.top = vertical / 2;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    render();
  }
  let referenceContext: LayoutContext | undefined;
  let reference: ReturnType<typeof referenceLayer> | undefined;
  let wide = false;
  function fit(changeView?: string, keepDirection = false, fitLayout = wide) {
    wide = fitLayout;
    if (changeView) view = changeView;
    if (!data) return;
    const bounds = wide && reference ? reference.bounds : new T.Box3(vec(data.bounds[0]), vec(data.bounds[1]));
    const center = bounds.getCenter(new T.Vector3());
    const size = bounds.getSize(new T.Vector3());
    span =
      Math.max(size.x + size.y * 0.55, size.y + size.x * 0.55, size.z * 1.6) *
      1.18;
    const directions: Record<string, Vec> = {
      Isometric: isometric,
      Top: [0, -0.00001, 1],
      Front: [0, -1, 0.00001],
      Right: [1, 0, 0.00001],
      Bottom: [0, -0.00001, -1],
    };
    const direction = keepDirection
      ? camera.position.clone().sub(controls.target)
      : vec(directions[view]);
    camera.position
      .copy(center)
      .add(direction.normalize().multiplyScalar(Math.max(320, span * 1.5)));
    controls.target.copy(center);
    camera.zoom = 1;
    controls.update();
    if (detail) frameDetail(detail);
    else resize();
  }
  function frameDetail(target: FeatureView) {
    frame = featureFrame(target.region, camera.quaternion);
    camera.position.add(frame.center).sub(controls.target);
    controls.target.copy(frame.center);
    camera.zoom = 1;
    controls.update();
    resize();
  }
  function showDetail(next: FeatureView | null, adjusting: boolean) {
    if (!detail && !next) return view;
    if (!detail) previous = pose();
    if (detail?.isolated) {
      solo.geometry.dispose();
      soloEdges.geometry.dispose();
      solo.geometry = new T.BufferGeometry();
      soloEdges.geometry = new T.BufferGeometry();
    }
    detail = next;
    model.visible = !detail?.isolated;
    if (reference) reference.group.visible = !detail?.isolated;
    solo.visible = !!detail?.isolated && !!detail.region.positions.length;
    soloEdges.visible = !!detail?.isolated;
    if (detail?.isolated) {
      const { positions, lines } = detail.region;
      solo.geometry.setAttribute(
        "position",
        new T.Float32BufferAttribute(positions, 3),
      );
      soloEdges.geometry = lines.length
        ? new T.BufferGeometry().setAttribute(
            "position",
            new T.Float32BufferAttribute(lines, 3),
          )
        : new T.EdgesGeometry(solo.geometry, 30);
      soloEdges.material.color.set(lines.length ? 0x005f60 : 0x874325);
      soloEdges.material.opacity = lines.length ? 1 : 0.7;
    }
    if (detail) {
      if (adjusting) render();
      else frameDetail(detail);
    } else if (previous) {
      const saved = previous;
      frame = null;
      previous = null;
      view = saved.view;
      if (saved.bounds === JSON.stringify(data?.bounds)) {
        camera.position.copy(saved.position);
        controls.target.copy(saved.target);
        camera.zoom = saved.zoom;
        span = saved.span;
        controls.update();
        resize();
      } else fit();
    }
    return view;
  }
  const obs = new ResizeObserver(resize);
  obs.observe(host);
  controls.addEventListener("change", () => {
    hideHighlight();
    render();
  });
  function hideHighlight() {
    highlight.visible = false;
    edgeLight.visible = false;
  }
  function hit(ev: MouseEvent, action: "hover" | "select" | "menu" = "hover") {
    const commit = action === "select";
    hideHighlight();
    if ((!pick && !picker) || !data) return;
    const rect = host.getBoundingClientRect();
    mouse.set(
      ((ev.clientX - rect.left) / width) * 2 - 1,
      (-(ev.clientY - rect.top) / height) * 2 + 1,
    );
    ray.setFromCamera(mouse, camera);
    const pickSurface = data.frame || previewOutline.visible ? assembled : surface;
    const visible = (hit: T.Intersection) =>
      !clip || clip.distanceToPoint(hit.point) >= -1e-5;
    if (!pick && picker) {
      // Preview panes are separate meshes. Exact models already include them.
      let id: string | null = null;
      if (detail?.isolated) {
        ray.params.Line = {
          threshold: ((camera.right - camera.left) / camera.zoom / width) * 6,
        };
        const target = solo.visible ? solo : soloEdges;
        if (ray.intersectObject(target).length) id = detail.id;
      } else {
        const first =
          data.faceGroups.length || !panes.children.length
            ? ray.intersectObject(pickSurface).find(visible)
            : ray
                .intersectObjects<T.Mesh>([pickSurface, ...panes.children])
                .find(visible);
        if (first && first.faceIndex != null)
          id = picker(first.point.toArray() as Vec, first.faceIndex);
      }
      if (action === "menu") {
        if (id)
          context({
            id,
            trigger: canvas,
            rename: false,
            point: { x: ev.clientX, y: ev.clientY },
          });
      } else if (commit) choose(id);
      else point(id);
      return;
    }
    const faceHit = ray.intersectObject(pickSurface).find(visible);
    if (
      (pick === "face" || pick === "push") &&
      faceHit &&
      faceHit.faceIndex != null
    ) {
      const idx = faceHit.faceIndex * 3,
        g = data.faceGroups.find(
          (g) => idx >= g.start && idx < g.start + g.count,
        );
      if (
        g &&
        data.faces[g.faceId] &&
        (pick !== "push" || data.faces[g.faceId].surface === "PLANE")
      ) {
        highlight.geometry.dispose();
        highlight.geometry = new T.BufferGeometry();
        highlight.geometry.setAttribute(
          "position",
          pickSurface.geometry.getAttribute("position"),
        );
        highlight.geometry.setIndex(
          data.triangles.slice(g.start, g.start + g.count),
        );
        highlight.visible = true;
        if (commit) {
          const base = data.faces[g.faceId];
          const normal = (faceHit.normal ?? faceHit.face!.normal)
            .clone()
            .normalize();
          const face =
            base.surface && base.surface !== "PLANE"
              ? {
                  ...base,
                  center: base.origin,
                  origin: faceHit.point.toArray() as Vec,
                  normal: normal.toArray() as Vec,
                }
              : base;
          const boundary = projectBoundary(
            data.faceEdges?.[g.faceId] ?? [],
            data.lines,
            data.edgeGroups,
            Object.fromEntries(
              Object.entries(data.edges).map(([id, e]) => [id, e.type]),
            ),
            face,
          );
          const point = faceHit.point.toArray() as Vec;
          select({
            point,
            owner:
              picker?.(point, faceHit.faceIndex) ??
              data.features?.owners[g.faceId] ??
              "base",
            face,
            boundary,
            outline: outlineFromBoundary(boundary),
          });
        }
      }
    } else if (pick === "edge") {
      const tol = ((camera.right - camera.left) / camera.zoom / width) * 8;
      ray.params.Line = { threshold: tol };
      const h = ray
        .intersectObject(edges)
        .filter(visible)
        .filter((h) => !faceHit || h.distance <= faceHit.distance + tol)
        // LineSegments reports the closest point on the edge, but no distanceToRay.
        .sort((a, b) => ray.ray.distanceSqToPoint(a.point) - ray.ray.distanceSqToPoint(b.point))[0];
      if (h && h.index != null) {
        const i = h.index,
          g = data.edgeGroups.find(
            (g) => i >= g.start && i < g.start + g.count,
          );
        if (g && data.edges[g.edgeId]) {
          const triangle = faceHit?.faceIndex;
          const faceId = chain === "loop" && triangle != null
            ? data.faceGroups.find(f => triangle * 3 >= f.start && triangle * 3 < f.start + f.count)?.faceId
            : undefined;
          const ids = edgeChain(data, g.edgeId, chain, faceId, ray.ray.direction.clone().negate().toArray());
          if (ids.length === hoveredEdges.length && ids.every((id, i) => id === hoveredEdges[i])) {
            edgeLight.visible = true;
          } else {
            drawEdges(edgeLight, new Set(ids));
            hoveredEdges = ids;
          }
          if (commit) {
            const refs = data.edges;
            select({ point: h.point.toArray(), edge: refs[g.edgeId], group: ids.map(id => refs[id]) });
          }
        }
      }
    }
    render();
  }
  const canvas = renderer.domElement;
  canvas.tabIndex = -1;
  // Some browsers dispatch contextmenu before pointerup. Wait for release
  // so a secondary-button camera pan never opens a feature menu.
  canvas.oncontextmenu = (e) => {
    e.preventDefault();
    if (picker && down?.pointerType === "touch") {
      down = null;
      hit(e, "menu");
    }
  };
  function clearPoint() {
    cancelAnimationFrame(hoverFrame);
    hoverFrame = 0;
    point(null);
  }
  canvas.onpointerdown = (e) => {
    down = e.isPrimary && (e.button === 0 || e.button === 2) ? e : null;
    if (!down || e.button === 2) clearPoint();
  };
  canvas.onpointerup = (e) => {
    const start = down;
    down = null;
    if (
      !start ||
      start.pointerId !== e.pointerId ||
      Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) >= 4
    )
      return;
    if (start.button === 2 || start.ctrlKey) {
      if (picker && !pick) hit(e, "menu");
    } else hit(e, "select");
  };
  canvas.onpointercancel = () => {
    down = null;
    clearPoint();
  };
  canvas.onpointermove = (e) => {
    if (
      down &&
      Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) >= 4
    ) {
      down = null;
      clearPoint();
      hideHighlight();
    }
    if (e.buttons || e.pointerType === "touch") return;
    if (pick || picker) {
      cancelAnimationFrame(hoverFrame);
      hoverFrame = requestAnimationFrame(() => hit(e));
    }
  };
  canvas.onpointerleave = () => {
    clearPoint();
    if (pick) {
      hideHighlight();
      render();
    }
  };
  canvas.onwheel = clearPoint;
  let deferredFit = false;
  return {
    projection: () => ({ width, height, project }),
    finishAdjustment() {
      if (deferredFit && !detail) fit(undefined, true);
      deferredFit = false;
    },
    showDetail,
    thumbnail() {
      if (data && !renderer.getContext().isContextLost())
        return renderThumbnail(renderer, model, lights, data.bounds);
    },
    inspect(doc: Project | null) {
      clearPoint();
      down = null;
      picker = doc && data ? createFeaturePicker(doc, data) : null;
    },
    mesh(source: ModelMesh, adjusting: boolean, preview?: DisplayMesh) {
      const old = data;
      if (source !== old) {
        data = source;
        hoveredEdges = [];
        hideHighlight();
        edges.geometry.dispose();
        edges.geometry = new T.BufferGeometry().setAttribute(
          "position", new T.Float32BufferAttribute(source.lines, 3),
        );
        assembled.geometry.dispose();
        assembled.geometry = new T.BufferGeometry();
      }
      if ((source.frame || preview) && !assembled.geometry.hasAttribute("position"))
        assembled.geometry = surfaceGeometry(source);
      edges.visible = !preview;
      previewOutline.visible = !!preview;
      previewOutline.geometry.dispose();
      if (preview) previewOutline.geometry = new T.BufferGeometry().setAttribute(
        "position", new T.Float32BufferAttribute(preview.lines, 3),
      );
      const m = preview ?? source;
      surface.geometry.dispose();
      surface.geometry = surfaceGeometry(m.frame ?? m);
      const coloredLayout = source.layout?.some(part => part.color) ?? false;
      if (plastic.vertexColors !== coloredLayout) {
        plastic.vertexColors = coloredLayout;
        plastic.needsUpdate = true;
      }
      plastic.color.set(coloredLayout ? "#ffffff" : m.color ?? bodyColor);
      if (coloredLayout) {
        const colors = new Float32Array(source.vertices.length);
        for (const part of source.layout!) {
          const color = new T.Color(part.color ?? bodyColor);
          for (let i = part.start; i < part.end; i++) color.toArray(colors, 3 * source.triangles[i]);
        }
        surface.geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
      }
      for (const pane of panes.children) (pane as T.Mesh).geometry.dispose();
      panes.clear();
      for (const pane of m.panes ?? [])
        panes.add(new T.Mesh(surfaceGeometry(pane), paneMaterial));
      for (const child of coloredParts.children) {
        const part = child as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
        part.geometry.dispose();
        part.material.dispose();
      }
      coloredParts.clear();
      for (const part of m.coloredParts ?? []) {
        if (part.color === transparentColor) {
          panes.add(new T.Mesh(surfaceGeometry(part), paneMaterial));
          continue;
        }
        const material = plastic.clone();
        material.color.set(part.color);
        const object = new T.Mesh(surfaceGeometry(part), material);
        object.castShadow = object.receiveShadow = true;
        coloredParts.add(object);
      }
      if (
        !detail && source !== old &&
        (!old || JSON.stringify(old.bounds) !== JSON.stringify(source.bounds))
      ) {
        if (!adjusting) return fit();
        deferredFit = true;
      }
      render();
    },
    previewSketch(lines: number[] | null) {
      selectedProfile.geometry.dispose();
      selectedProfile.geometry = new LineSegmentsGeometry();
      selectedProfile.visible = !!lines?.length;
      if (lines?.length) selectedProfile.geometry.setPositions(lines);
      render();
    },
    mark(doc: Project, id: string | null) {
      if (!data || (!id && !tint.geometry.hasAttribute("position"))) return;
      tint.geometry.dispose();
      profile.geometry.dispose();
      hidden.geometry = tint.geometry = new T.BufferGeometry();
      profile.geometry = new T.BufferGeometry();
      if (id) {
        const { positions, lines } =
          detail?.id === id ? detail.region : featureHighlight(doc, data, id);
        tint.geometry.setAttribute(
          "position",
          new T.Float32BufferAttribute(positions, 3),
        );
        profile.geometry.setAttribute(
          "position",
          new T.Float32BufferAttribute(lines, 3),
        );
      }
      render();
    },
    measure(points: Probe[]) {
      for (const obj of [markers, ruler]) {
        obj.geometry.dispose();
        obj.geometry = new T.BufferGeometry().setFromPoints(
          points.map((p) => vec(p.point)),
        );
        obj.visible = points.length > 0;
      }
      render();
    },
    section(value: Section | null) {
      const direction = new T.Vector3();
      if (value) direction.setComponent(value.axis, value.reverse ? 1 : -1);
      clip = value
        ? new T.Plane(direction, (value.reverse ? -1 : 1) * value.position)
        : null;
      for (const group of [
        model,
        solo,
        soloEdges,
        highlight,
        edgeLight,
        pickedEdges,
        tint,
        hidden,
        profile,
      ])
        group.traverse((o) => {
          if (o instanceof T.Mesh || o instanceof T.Line) {
            const material = o.material as T.Material;
            material.clipShadows = !!clip;
            material.clippingPlanes = clip ? [clip] : null;
          }
        });
      cutFace.visible = cutEdges.visible = !!(value && data);
      if (value && data) {
        const { fill, lines } = sectionGeometry(data, value);
        for (const obj of [cutFace, cutEdges]) {
          obj.geometry.dispose();
          obj.geometry = new T.BufferGeometry().setAttribute(
            "position",
            new T.Float32BufferAttribute(obj === cutFace ? fill : lines, 3),
          );
        }
      }
      render();
    },
    markEdges(selected: EdgeRef[]) {
      if (!selected.length && !pickedEdges.visible) return;
      const indices = new Set(selected.map(e => e.index));
      const ids = new Set<number>();
      if (data && indices.size)
        for (const [id, edge] of Object.entries(data.edges))
          if (indices.has(edge.index)) ids.add(+id);
      drawEdges(pickedEdges, ids);
      render();
    },
    setPick(v: Pick, mode: Chain) {
      pick = v;
      chain = mode;
      hideHighlight();
      render();
    },
    fit,
    layout(next?: LayoutContext, positions?: Instance[]) {
      const changed = next !== referenceContext;
      if (changed) {
        if (reference) dispose(reference.group);
        referenceContext = next;
        reference = next ? referenceLayer(next) : undefined;
        if (reference) scene.add(reference.group);
        floor.visible = !reference;
      }
      if (reference && next) {
        const items = positions ?? next.layout.items;
        const previousOrigin = reference.group.position.clone();
        reference.update(items);
        // Keep the drawer still on screen when the edited solid becomes
        // the local origin again after a drag, undo or redo.
        if (!changed && !detail) {
          const delta = reference.group.position.clone().sub(previousOrigin);
          camera.position.add(delta);
          controls.target.add(delta);
          controls.update();
        }
        reference.group.visible = !detail?.isolated;
        grid.position.z = reference.group.position.z - 0.42;
      } else grid.position.z = -0.42;
      if (changed) fit(undefined, true, !!reference);
      else if (reference) render();
    },
    moveModule(items: Instance[], commit: (items: Instance[]) => void, hint: (message: string) => void) {
      const layer = reference;
      const active = items.find(m => m.id === referenceContext?.item.id);
      if (!active || !layer || !referenceContext) return;
      clearPoint();
      hideHighlight();
      const drag = layoutDrag(canvas, camera, controls,
        { items, surface: referenceContext.layout.surface, move: commit },
        m => m === active ? model : undefined,
        (next, invalid) => {
          const moved = next.find(m => m.id === active.id)!;
          model.position.set(moved.x - active.x, moved.y - active.y, moved.z - active.z)
            .applyQuaternion(layer.group.quaternion);
          plastic.emissive.set(invalid ? "#92130c" : "#000000");
          layer.update(next, active);
          render();
        }, hint, active);
      return drag.dispose;
    },
    grid(v: boolean) {
      grid.visible = v;
      render();
    },
    dimensions(v: boolean) {
      dims = v;
      render();
    },
    pan(v: boolean) {
      controls.mouseButtons.LEFT = v ? T.MOUSE.PAN : T.MOUSE.ROTATE;
    },
    zoom(factor: number) {
      camera.zoom = T.MathUtils.clamp(camera.zoom * factor, 0.12, 12);
      camera.updateProjectionMatrix();
      render();
    },
    dispose() {
      cancelAnimationFrame(hoverFrame);
      obs.disconnect();
      controls.dispose();
      scene.traverse((o) => {
        if (o instanceof T.Mesh || o instanceof T.LineSegments) {
          o.geometry.dispose();
          o.material.dispose();
        }
      });
      assembled.geometry.dispose();
      paneMaterial.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
export function Viewport({
  layoutContext,
  placements,
  onMove,
  finishMove,
  dimensions,
  onDimension,
  cancelDimension,
  adjusting,
  section,
  probes,
  measuring,
  tools,
  validating,
  mesh,
  thumbnailKey,
  onThumbnail,
  finishPreview,
  project,
  featureId,
  sketchPreview,
  inspect,
  detail,
  detailTitle,
  onShowAll,
  onContext,
  pointedTitle,
  onPoint,
  onFeature,
  pick,
  chain,
  selectedEdges,
  onPick,
  cancel,
  busy,
  error,
  title,
  subtitle,
}: Props) {
  const axis = useRef<SVGSVGElement>(null),
    handleLayer = useRef<DimensionLayer>(null),
    host = useRef<HTMLDivElement>(null),
    overlay = useRef<SVGSVGElement>(null),
    engine = useRef<ReturnType<typeof createView> | null>(null),
    cb = useRef({ onPick, onPoint, onFeature, onContext, onMove });
  cb.current = { onPick, onPoint, onFeature, onContext, onMove };
  const moving = !!onMove;
  const [moveHint, setMoveHint] = useState("");
  const [grid, showGrid] = useState(true),
    [dims, showDims] = useState(true),
    [pan, setPan] = useState(false),
    [view, setView] = useState("Isometric"),
    [gpu, setGpu] = useState("");
  useEffect(() => {
    try {
      engine.current = createView(
        host.current!,
        overlay.current!,
        axis.current!,
        (s) => cb.current.onPick(s),
        (id) => cb.current.onPoint(id),
        (id) => cb.current.onFeature(id),
        (anchor) => cb.current.onContext(anchor),
        () => handleLayer.current?.redraw(),
      );
    } catch {
      setGpu("Enable WebGL to display the 3D viewport.");
    }
    return () => engine.current?.dispose();
  }, []);
  useEffect(() => {
    engine.current?.layout(layoutContext, placements);
  }, [layoutContext, placements]);
  useEffect(() => {
    if (mesh) engine.current?.mesh(mesh, adjusting, finishPreview);
  }, [mesh, finishPreview]);
  useEffect(() => {
    if (!moving || !placements || !layoutContext) return;
    setMoveHint("");
    return engine.current?.moveModule(placements, items => cb.current.onMove?.(items), setMoveHint);
  }, [moving, placements, layoutContext]);
  const captured = useRef<string>(undefined);
  useEffect(() => {
    if (!mesh || !thumbnailKey || finishPreview || captured.current === thumbnailKey) return;
    try {
      const src = engine.current?.thumbnail();
      if (src) {
        captured.current = thumbnailKey;
        onThumbnail({ key: thumbnailKey, src });
      }
    } catch { /* The design is still editable and saveable without an image. */ }
  }, [mesh, thumbnailKey, finishPreview, onThumbnail]);
  useEffect(() => {
    if (!adjusting) engine.current?.finishAdjustment();
  }, [adjusting]);
  useEffect(() => {
    engine.current?.inspect(inspect || pick === "push" ? project : null);
  }, [mesh, project, inspect, pick]);
  useEffect(() => engine.current?.measure(probes), [probes]);
  useEffect(() => engine.current?.dimensions(dims && !moving), [dims, moving]);
  useEffect(() => engine.current?.section(section), [section, mesh]);
  useEffect(() => {
    if (engine.current) setView(engine.current.showDetail(detail, adjusting));
  }, [detail, adjusting]);
  useEffect(() => engine.current?.previewSketch(sketchPreview), [sketchPreview]);
  useEffect(() => {
    engine.current?.mark(
      project,
      detail?.isolated ? null : (featureId ?? detail?.id ?? null),
    );
  }, [mesh, project, featureId, detail]);
  useEffect(() => {
    engine.current?.setPick(pick, chain);
  }, [pick, chain]);
  useEffect(() => engine.current?.markEdges(selectedEdges), [mesh, selectedEdges]);
  return (
    <section className="viewport">
      <div
        className={
          "stage " + (pick ? "picking" : pointedTitle ? "pointing" : "")
        }
        ref={host}
      >
        <svg className="dimensions" ref={overlay} />
      </div>
      {dims && !moving && !gpu && mesh && (dimensions.length > 0 || adjusting) && (
        <DimensionHandles
          ref={handleLayer}
          projection={() => engine.current?.projection()}
          dimensions={dimensions}
          onDimension={onDimension}
          cancelDimension={cancelDimension}
          validating={validating}
          liveInput={pick === "edge"}
        />
      )}
      {tools}
      {moving && <div className="layout-hint move-hint">
        <Move size={16} />
        <span role="status">{moveHint || "Drag the module to move it"}</span>
        <button onClick={finishMove}>Done</button>
      </div>}
      <div className="view-head" inert={adjusting}>
        <div className="view-meta">
          <span className="eyebrow">
            <i className={"light " + (busy ? "pending" : "")} />{" "}
            {busy ? "REBUILDING" : error ? "BUILD ERROR" : "LIVE VIEWPORT"}
          </span>
          <h2>{title}</h2>
          <p>{subtitle}</p>
          {detail && (
            <div className="view-detail">
              {detail.isolated ? <Scan size={15} /> : <Focus size={15} />}
              <span title={detailTitle}>
                {detail.isolated ? "Isolated" : "Focused"} · {detailTitle}
              </span>
              <button
                onClick={onShowAll}
                title="Return to the full model (Esc)"
              >
                Show all <X size={13} />
              </button>
            </div>
          )}
          {pointedTitle && !detail && (
            <div className="view-feature">
              <MousePointer2 size={13} />
              <span>{pointedTitle}</span>
            </div>
          )}
        </div>
        <label className="view-select">
          <Box size={15} />
          <select
            aria-label="Camera view"
            value={view}
            onChange={(e) => {
              setView(e.target.value);
              engine.current?.fit(e.target.value);
            }}
          >
            {["Isometric", "Top", "Front", "Right", "Bottom"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <ChevronDown size={13} />
        </label>
      </div>
      {(gpu || error) && (
        <div className="view-error" role="alert">
          {gpu || error}
        </div>
      )}
      {pick && !error && (
        <div className="pick-banner">
          <MousePointer2 size={15} />
          {measuring
            ? "Measure · Select " + (pick === "edge" ? "an edge" : "a face")
            : pick === "push"
              ? "Push/Pull · Select a planar face"
              : pick === "face"
                ? "Select a face to sketch on"
                : `Select edges · ${selectedEdges.length} selected`}
          <button aria-label="Cancel selection" onClick={cancel}>
            <X size={15} />
          </button>
        </div>
      )}
      <div className="axis">
        <svg ref={axis} viewBox="0 0 64 62" aria-label="View axes" />
      </div>
      <div className="view-tools" inert={adjusting}>
        <button
          className={!pan ? "active" : ""}
          title="Orbit"
          aria-label="Orbit"
          onClick={() => {
            setPan(false);
            engine.current?.pan(false);
          }}
        >
          <Rotate3D />
        </button>
        <button
          className={pan ? "active" : ""}
          title="Pan"
          aria-label="Pan"
          onClick={() => {
            setPan(true);
            engine.current?.pan(true);
          }}
        >
          <Hand />
        </button>
        <i />
        <button
          title="Zoom out"
          aria-label="Zoom out"
          onClick={() => engine.current?.zoom(0.8)}
        >
          <Minus />
        </button>
        <button
          title="Zoom in"
          aria-label="Zoom in"
          onClick={() => engine.current?.zoom(1.25)}
        >
          <Plus />
        </button>
        <button
          title={detail ? "Fit feature" : "Fit model"}
          aria-label={detail ? "Fit feature" : "Fit model"}
          onClick={() => engine.current?.fit(view, false, false)}
        >
          <Expand />
        </button>
        {layoutContext && !detail &&
          <button title="Fit layout" aria-label="Fit layout" onClick={() => engine.current?.fit(view, false, true)}>
            <Layers3 />
          </button>}
        <i />
        <button
          title="Toggle grid"
          aria-label="Toggle grid"
          aria-pressed={grid}
          onClick={() => {
            showGrid(!grid);
            engine.current?.grid(!grid);
          }}
        >
          <Grid2X2 />
        </button>
        <button
          disabled={moving}
          title="Toggle dimensions"
          aria-label="Toggle dimensions"
          aria-pressed={dims && !moving}
          onClick={() => showDims(!dims)}
        >
          <Ruler />
        </button>
      </div>
      <span className="unit-tag">
        <Maximize size={12} /> mm
      </span>
    </section>
  );
}
