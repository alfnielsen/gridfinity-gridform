import * as T from "three";
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { gridPitch, type Pt } from "./model";
import { dragPlacement, envelope, layoutCells, moveBlocker, rotateXY, supportIds, type Instance, type Surface } from "./layoutPlacement";

type DragState = {
  items: Instance[];
  surface: Surface;
  select?: (id?: string) => void;
  move: (items: Instance[]) => void;
};

// The Layout view uses world coordinates. In the editor only the active
// solid can be picked, and its local origin is the placement's world center.
export function layoutDrag(
  canvas: HTMLCanvasElement, camera: T.OrthographicCamera, controls: OrbitControls,
  initial: DragState, target: (item: Instance) => T.Group | undefined,
  display: (items: Instance[], invalid?: boolean) => void, hint: (message: string) => void,
  active?: Instance,
) {
  let props = initial;
  const origin = active ? new T.Vector3(active.x, active.y, active.z) : new T.Vector3();
  function world(point: T.Vector3) {
    if (!active) return point;
    const [x, y] = rotateXY(point.x, point.y, active.rotation);
    return point.set(x, y, point.z).add(origin);
  }
  const ray = new T.Raycaster();
  function point(event: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2(
      2 * (event.clientX - rect.left) / rect.width - 1,
      1 - 2 * (event.clientY - rect.top) / rect.height,
    ), camera);
  }
  function hit() {
    const targets: T.Mesh[] = [];
    for (const item of props.items) {
      if (!item.visible && item !== active) continue;
      target(item)?.traverse(o => { if (o instanceof T.Mesh && o.visible) targets.push(o); });
    }
    const picked = ray.intersectObjects(targets, false)[0];
    if (picked) return { id: active?.id ?? picked.object.userData.id as string, point: world(picked.point) };

    // An open grid's rails can be only a few pixels wide. Its empty cells
    // are also grab targets, but a visible solid always takes precedence.
    let cell: { id: string; point: T.Vector3 } | undefined;
    for (const m of props.items) {
      if ((!m.visible && m !== active) || m.project.mode !== "grid" || m.project.stock || !target(m)) continue;
      const { cols, rows } = layoutCells(m);
      const point = at(m.z);
      if (Math.abs(point.x - m.x) <= cols * gridPitch / 2 && Math.abs(point.y - m.y) <= rows * gridPitch / 2 &&
          (!cell || point.z > cell.point.z)) cell = { id: m.id, point };
    }
    return cell;
  }
  function at(z: number) {
    return world(ray.ray.at((z - origin.z - ray.ray.origin.z) / ray.ray.direction.z, new T.Vector3()));
  }
  type Drag = { id: number; root: Instance; start: Pt; grab: T.Vector3; result?: ReturnType<typeof dragPlacement> };
  let drag: Drag | undefined;
  function down(e: PointerEvent) {
    if (drag || e.button !== 0 || !e.isPrimary || e.shiftKey || e.ctrlKey || e.metaKey) return;
    point(e);
    if (Math.abs(ray.ray.direction.z) < 0.05) {
      hint("Orbit above the module or use Top view to move");
      return;
    }
    const pick = hit();
    const root = props.items.find(m => m.id === pick?.id);
    props.select?.(root?.id);
    if (!root || !pick) return;
    e.stopImmediatePropagation();
    canvas.setPointerCapture(e.pointerId);
    const reason = moveBlocker(props.items, root);
    if (reason) {
      hint(reason);
      return;
    }
    controls.enabled = false;
    canvas.style.cursor = "grabbing";
    drag = { id: e.pointerId, root, start: [e.clientX, e.clientY],
      grab: pick.point.clone().sub(new T.Vector3(root.x, root.y, root.z)) };
  }
  function move(e: PointerEvent) {
    point(e);
    if (!drag) {
      if (!e.buttons) {
        const picked = hit()?.id;
        canvas.style.cursor = picked ? props.items.find(m => m.id === picked)?.locked ? "not-allowed" : "grab" : "";
      }
      return;
    }
    if (drag.id !== e.pointerId || Math.hypot(e.clientX - drag.start[0], e.clientY - drag.start[1]) < 2 && !drag.result) return;
    const { root, grab } = drag;
    const positions = new Map<number, Pt>();
    drag.result = dragPlacement(props.items, root, props.surface, z => {
      if (!positions.has(z)) {
        const pos = at(z + grab.z).sub(grab);
        positions.set(z, [pos.x, pos.y]);
      }
      return positions.get(z)!;
    });
    if (!drag.result) return;
    const { valid, items } = drag.result;
    const m = items.find(m => m.id === root.id)!;
    const support = supportIds(m);
    const first = items.find(s => s.id === support[0]);
    let message = support.length > 1 ? "On " + support.length + (first?.project.mode === "grid" ? " base grids" : " boxes") :
      first ? "On " + first.name : "On surface";
    if (!support.length && props.surface.kind === "drawer" && m.project.mode === "grid") {
      const b = envelope(m);
      const { width, depth } = props.surface;
      const x = Math.min(Math.abs(b.left + width/2), Math.abs(b.right - width/2)) < 0.01;
      const y = Math.min(Math.abs(b.front + depth/2), Math.abs(b.back - depth/2)) < 0.01;
      if (x || y) message = x && y ? "Drawer corner" : "Drawer edge";
    }
    hint(valid ? message : "Occupied · release to cancel");
    display(items, !valid);
  }
  function end(e?: PointerEvent) {
    hint("");
    if (!drag || (e && drag.id !== e.pointerId)) return;
    const { result, id } = drag;
    drag = undefined;
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    canvas.style.cursor = "";
    controls.enabled = true;
    if (active || !result?.valid || e?.type !== "pointerup") display(props.items);
    if (e?.type === "pointerup" && result?.valid) props.move(result.items);
  }
  function escape(e: KeyboardEvent) {
    if (e.key !== "Escape" || !drag) return;
    e.stopImmediatePropagation();
    end();
  }
  canvas.addEventListener("pointerdown", down, true);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  canvas.addEventListener("lostpointercapture", end);
  window.addEventListener("keydown", escape, true);
  return {
    sync(next: DragState) {
      if (drag && props.items !== next.items) end();
      props = next;
      return !!drag?.result;
    },
    dispose() {
      if (drag) end();
      canvas.style.cursor = "";
      canvas.removeEventListener("pointerdown", down, true);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", end);
      canvas.removeEventListener("pointercancel", end);
      canvas.removeEventListener("lostpointercapture", end);
      window.removeEventListener("keydown", escape, true);
    },
  };
}
