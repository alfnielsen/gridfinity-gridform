import { useLayoutEffect, useRef, useState } from "react";
import { Box, Focus, Grid2X2, Minus, Plus, RotateCw } from "lucide-react";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { ModelMesh, Project } from "./model";
import { layoutBounds, moveBlocker, type Instance, type Surface } from "./layoutPlacement";
import { layoutDrag } from "./layoutDrag";
import { background, dispose, moduleObject } from "./layoutObjects";

type Props = {
  items: Instance[];
  meshes: Map<Project, ModelMesh>;
  surface: Surface;
  selected?: string;
  select: (id?: string) => void;
  move: (items: Instance[]) => void;
  rotate: (item: Instance) => void;
};

function createScene(host: HTMLDivElement, initial: Props, hint: (message: string) => void) {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  const canvas = renderer.domElement;
  host.append(canvas);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene();
  const light = new T.DirectionalLight(0xfff6eb, 2.25);
  light.position.set(-260, -360, 720);
  light.castShadow = true;
  Object.assign(light.shadow.camera, { left: -480, right: 480, bottom: -480, top: 480, far: 1800 });
  light.shadow.mapSize.set(2048, 2048);
  light.shadow.normalBias = 0.2;
  const fill = new T.DirectionalLight(0xffede6, 1);
  fill.position.set(130, 100, 120);
  scene.add(light, fill, new T.HemisphereLight(0xfffaf3, 0x89765a, 1.65));
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 30000);
  camera.up.set(0, 0, 1);
  const iso = new T.Vector3(0.65, -1.35, 1.5);
  camera.position.copy(iso).normalize().multiplyScalar(10000);
  const controls = new OrbitControls(camera, canvas);
  controls.maxPolarAngle = Math.PI * 0.48;
  controls.minZoom = 0.08;
  controls.maxZoom = 40;
  controls.update();
  const render = () => renderer.render(scene, camera);
  controls.addEventListener("change", render);
  let props = initial;
  let backdrop = background(props.surface);
  scene.add(backdrop);
  const objects = new Map<string, ReturnType<typeof moduleObject>>();

  function fit(direction = camera.position.clone().sub(controls.target)) {
    const { surface, items } = props;
    const box = new T.Box3();
    if (surface.kind === "drawer") {
      box.set(new T.Vector3(-surface.width/2, -surface.depth/2, 0),
        new T.Vector3(surface.width/2, surface.depth/2, surface.height));
    }
    for (const m of items) {
      if (!m.visible) continue;
      for (const point of layoutBounds(m)) box.expandByPoint(new T.Vector3(...point).add(new T.Vector3(m.x, m.y, m.z)));
    }
    if (box.isEmpty()) box.set(new T.Vector3(-126, -84, 0), new T.Vector3(126, 84, 0));
    box.getCenter(controls.target);
    camera.position.copy(controls.target).addScaledVector(direction.clone().normalize(), 10000);
    controls.update();
    camera.updateMatrixWorld();
    const span = box.applyMatrix4(camera.matrixWorldInverse).getSize(new T.Vector3());
    camera.zoom = Math.min(controls.maxZoom, host.clientWidth * 0.8 / Math.max(130, span.x),
      host.clientHeight * 0.7 / Math.max(100, span.y));
    camera.updateProjectionMatrix();
    render();
  }
  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    Object.assign(camera, { left: -w/2, right: w/2, top: h/2, bottom: -h/2 });
    fit();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();

  function display(items: Instance[], invalid = false) {
    for (const m of items) objects.get(m.id)?.update(m, m.id === props.selected, invalid && m.id === props.selected);
    render();
  }
  const drag = layoutDrag(canvas, camera, controls, props, m => objects.get(m.id)?.group, display, hint);
  return {
    fit: () => fit(),
    iso: () => fit(iso),
    top: () => fit(new T.Vector3(0, -0.00001, 1)),
    zoom(factor: number) {
      camera.zoom = T.MathUtils.clamp(camera.zoom * factor, controls.minZoom, controls.maxZoom);
      camera.updateProjectionMatrix();
      render();
    },
    sync(next: Props) {
      const resize = next.surface !== props.surface || next.items.length !== props.items.length;
      const dragging = drag.sync(next);
      if (next.surface !== props.surface) {
        dispose(backdrop);
        backdrop = background(next.surface);
        scene.add(backdrop);
      }
      props = next;
      for (const [id, object] of objects) {
        if (props.items.some(m => m.id === id && props.meshes.get(m.project) === object.mesh)) continue;
        dispose(object.group);
        objects.delete(id);
      }
      for (const item of props.items) {
        const mesh = props.meshes.get(item.project);
        if (!mesh || objects.has(item.id)) continue;
        const object = moduleObject(mesh, item);
        objects.set(item.id, object);
        scene.add(object.group);
      }
      if (!dragging) display(props.items);
      if (resize) fit();
    },
    dispose() {
      observer.disconnect();
      drag.dispose();
      controls.dispose();
      dispose(backdrop);
      objects.forEach(o => dispose(o.group));
      light.shadow.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}

export function LayoutViewport(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<ReturnType<typeof createScene> | null>(null);
  const [hint, setHint] = useState("");
  const selected = props.items.find(m => m.id === props.selected);
  const reason = selected ? moveBlocker(props.items, selected) : "Select a module to rotate";
  useLayoutEffect(() => {
    view.current = createScene(host.current!, props, setHint);
    return () => view.current?.dispose();
  }, []);
  useLayoutEffect(() => view.current?.sync(props));
  return (
    <section className="viewport layout-view" aria-label="3D layout">
      <div className="stage" ref={host} />
      <div className="layout-hint" role="status">{hint || (props.items.length
        ? "Drag a module to move · Drag empty space to orbit" : "Add a module to start your layout")}</div>
      <div className="view-tools">
        <button className="layout-rotate" disabled={!!reason} title={reason ?? "Rotate " + selected?.name + " 90° clockwise"}
          aria-label="Rotate selected module 90° clockwise" onClick={() => selected && props.rotate(selected)}>
          <RotateCw />90°
        </button>
        <i />
        <button title="Isometric view" aria-label="Isometric view" onClick={() => view.current?.iso()}><Box /></button>
        <button title="Top view" aria-label="Top view" onClick={() => view.current?.top()}><Grid2X2 /></button>
        <i />
        <button title="Zoom out" aria-label="Zoom out" onClick={() => view.current?.zoom(0.8)}><Minus /></button>
        <button title="Fit layout" aria-label="Fit layout" onClick={() => view.current?.fit()}><Focus /></button>
        <button title="Zoom in" aria-label="Zoom in" onClick={() => view.current?.zoom(1.25)}><Plus /></button>
      </div>
    </section>
  );
}
