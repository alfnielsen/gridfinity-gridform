import * as T from "three";
import { bodyColor, gridPitch, paneColor, transparentColor, type ModelMesh, type Project, type SurfaceMesh } from "./model";
import { layoutBounds, type Instance, type Layout, type Surface } from "./layoutPlacement";
import { surfaceGeometry } from "./surfaceGeometry";

export function dispose(group: T.Group) {
  group.traverse(object => {
    if (object instanceof T.Mesh || object instanceof T.Line) {
      object.geometry.dispose();
      object.material.dispose();
    }
  });
  group.removeFromParent();
}

export function background(surface: Surface) {
  const group = new T.Group();
  if (surface.kind === "none") return group;
  const drawer = surface.kind === "drawer";
  const { width, depth, height } = surface;
  function panel(w: number, d: number, h: number, x: number, y: number, z: number, glass = false) {
    const geometry = new T.BoxGeometry(w, d, h);
    const board = new T.Mesh(geometry, new T.MeshStandardMaterial({
      color: glass ? "#83a79f" : "#ded3bb", roughness: 0.9,
      transparent: glass, opacity: glass ? 0.23 : 1, depthWrite: !glass,
    }));
    board.position.set(x, y, z);
    board.receiveShadow = !glass;
    const edges = new T.LineSegments(new T.EdgesGeometry(geometry),
      new T.LineBasicMaterial({ color: glass ? "#487069" : "#87765c", transparent: true, opacity: 0.5 }));
    edges.position.copy(board.position);
    group.add(board, edges);
  }
  if (drawer) {
    panel(width + 10, depth + 10, 5, 0, 0, -2.55);
    for (const sign of [-1, 1]) {
      panel(width + 10, 5, height, 0, sign * (depth + 5) / 2, height / 2, true);
      panel(5, depth, height, sign * (width + 5) / 2, 0, height / 2, true);
    }
  } else panel(6000, 6000, 12, 0, 0, -6.05);
  const w = drawer ? width : 100 * gridPitch, d = drawer ? depth : 100 * gridPitch;
  const lines: number[] = [];
  for (let x = -w / 2; x <= w / 2; x += gridPitch) lines.push(x, -d / 2, -0.02, x, d / 2, -0.02);
  for (let y = -d / 2; y <= d / 2; y += gridPitch) lines.push(-w / 2, y, -0.02, w / 2, y, -0.02);
  const geometry = new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(lines, 3));
  group.add(new T.LineSegments(geometry, new T.LineBasicMaterial({ color: "#756954", transparent: true, opacity: 0.23 })));
  return group;
}

export function moduleObject(mesh: ModelMesh, item: Instance) {
  const group = new T.Group();
  const grid = item.project.mode === "grid";
  function solid(data: SurfaceMesh, color: string) {
    const pane = color === transparentColor;
    const material = new T.MeshStandardMaterial({
      color: pane ? paneColor : color, roughness: 0.72,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    });
    const object = new T.Mesh(surfaceGeometry(data), material);
    object.userData.id = item.id;
    object.userData.pane = pane;
    object.receiveShadow = true;
    group.add(object);
  }
  solid(mesh.frame ?? mesh, mesh.color ?? (grid ? "#617d79" : bodyColor));
  mesh.panes?.forEach(part => solid(part, transparentColor));
  mesh.coloredParts?.forEach(part => solid(part, part.color));
  const edges = new T.LineSegments(
    new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(mesh.lines, 3)),
    new T.LineBasicMaterial({ transparent: true }),
  );
  group.add(edges);
  function update(m: Instance, selected: boolean, invalid: boolean) {
    group.visible = m.visible;
    group.position.set(m.x, m.y, m.z);
    group.rotation.z = -T.MathUtils.degToRad(m.rotation ?? 0);
    edges.material.color.set(invalid ? "#cc2119" : selected ? "#103f49" : grid ? "#223e3a" : "#903814");
    edges.material.opacity = (m.wireframe || selected ? 0.96 : 0.5) * (m.transparent ? 0.58 : 1);
    for (const child of group.children) {
      if (!(child instanceof T.Mesh)) continue;
      const material: T.MeshStandardMaterial = child.material;
      const translucent = m.transparent || child.userData.pane;
      material.opacity = translucent ? 0.32 : 1;
      if (material.transparent !== !!translucent) {
        material.transparent = !!translucent;
        material.needsUpdate = true;
      }
      material.depthWrite = !translucent;
      // Retain solid ray targets while displaying only CAD edges.
      material.visible = !m.wireframe;
      material.emissive.set(invalid ? "#8f1009" : selected ? "#26180c" : "#000000");
      child.castShadow = !translucent && !m.wireframe;
    }
  }
  return { group, update, mesh };
}

export type LayoutContext = {
  layout: Layout;
  item: Instance;
  meshes: Map<Project, ModelMesh>;
};

// The editor's coordinates, picking, dimensions and exports stay local to
// the solid. Only the reference layer moves into that coordinate system.
export function referenceLayer(context: LayoutContext) {
  const { layout, item, meshes } = context;
  const group = new T.Group();
  const surface = background(layout.surface);
  group.add(surface);
  const others = new Map<string, T.Group>();
  for (const m of layout.items) {
    const mesh = meshes.get(m.project);
    if (!m.visible || m.id === item.id || !mesh) continue;
    const object = moduleObject(mesh, m);
    object.update({ ...m, transparent: true }, false, false);
    object.group.traverse(child => {
      if (child instanceof T.Mesh) child.material.opacity = 0.2;
      if (child instanceof T.Line) child.material.opacity = m.wireframe ? 0.42 : 0.24;
    });
    group.add(object.group);
    others.set(m.id, object.group);
  }
  const bounds = new T.Box3();
  function update(items: Instance[], origin = items.find(m => m.id === item.id)!) {
    group.rotation.z = T.MathUtils.degToRad(origin.rotation ?? 0);
    group.position.set(-origin.x, -origin.y, -origin.z).applyQuaternion(group.quaternion);
    group.updateMatrix();
    bounds.makeEmpty();
    if (layout.surface.kind === "drawer") {
      const { width, depth, height } = layout.surface;
      bounds.set(new T.Vector3(-width/2, -depth/2, 0), new T.Vector3(width/2, depth/2, height));
    }
    for (const m of items) {
      if (m.id !== item.id && !m.visible) continue;
      const origin = new T.Vector3(m.x, m.y, m.z);
      others.get(m.id)?.position.copy(origin);
      for (const point of layoutBounds(m)) bounds.expandByPoint(new T.Vector3(...point).add(origin));
    }
    bounds.applyMatrix4(group.matrix);
  }
  return { group, bounds, update };
}
