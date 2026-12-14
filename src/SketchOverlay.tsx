import { useEffect, useState, type RefObject } from "react";
import {
  type Boundary,
  type CenterlineRef,
  type SketchTarget,
  type SymmetryAxis,
  relationRefs,
  isStandalone,
  rad,
  type DistanceMode,
  type Entity,
  type Pt,
  type Relation,
  round,
} from "./model";
import {
  sketchGeometry,
  length,
  minus,
  nearestOnBoundary,
  nearestOnSegment,
  plus,
  scale,
  type Curve,
  type MirrorOutline,
} from "./sketchGeometry";
import { dimensionEnds } from "./sketchConstraints";

import {
  constraintPaths,
  constraintKind,
  isCurvePointTool,
  relationNames,
  type RelationTool,
} from "./ConstraintIcon";

export type Target = SketchTarget;
export const pointLabel = (handle: string, kind: Entity["kind"]) =>
  handle === "center"
    ? kind === "circle"
      ? "Center"
      : "Anchor"
    : handle.replace(
        /(\D+)(\d+)/,
        (_, name, i) => name + " " + (Number(i) + 1),
      );
function path(c: Curve) {
  if (c.kind === "line") return "M" + c.a + " L" + c.b;
  if (c.kind === "arc")
    return `M${c.a} A${c.radius} ${c.radius} 0 ${Math.abs(c.sweep) > 180 ? 1 : 0} ${c.sweep > 0 ? 1 : 0} ${c.b}`;
  const [x, y] = c.center;
  return `M${x - c.rx} ${y} a${c.rx} ${c.ry} 0 1 0 ${c.rx * 2} 0 a${c.rx} ${c.ry} 0 1 0 ${-c.rx * 2} 0`;
}
function dimensionLine(
  a: Pt,
  b: Pt,
  mode: DistanceMode = "direct",
  gap: number,
) {
  let normal: Pt, p: Pt, q: Pt;
  if (mode === "horizontal") {
    const y = Math.max(a[1], b[1]) + gap;
    normal = [0, 1];
    p = [a[0], y];
    q = [b[0], y];
  } else if (mode === "vertical") {
    const x = Math.max(a[0], b[0]) + gap;
    normal = [1, 0];
    p = [x, a[1]];
    q = [x, b[1]];
  } else {
    const v = minus(b, a);
    normal = length(v) ? scale([-v[1], v[0]], 1 / length(v)) : [0, 1];
    p = plus(a, scale(normal, gap));
    q = plus(b, scale(normal, gap));
  }
  const tick = scale(normal, gap * 0.3);
  return {
    d: `M${a}L${plus(p, tick)} M${b}L${plus(q, tick)} M${p}L${q}`,
    mid: scale(plus(p, q), 0.5),
  };
}
// Each symbol uses a 16px, Y-down drawing area. Numeric dimensions already
// have editable labels, so only geometric relations need a separate marker.
type Geometric = Exclude<Relation, { value: number }>;
type OverlayGeometry = ReturnType<typeof sketchGeometry> & { e: Entity };
function markerAnchor(
  r: Geometric,
  g: OverlayGeometry,
  geoms: OverlayGeometry[],
  boundary: Boundary[],
): Pt | undefined {
  const ref = r.a;
  if ("handle" in ref) {
    const p = g.handles.find((h) => h.id === ref.handle)?.point;
    if (
      p &&
      (r.kind === "horizontal" || r.kind === "vertical") &&
      r.b.entity === ref.entity
    ) {
      const q = g.handles.find((h) => h.id === r.b.handle)?.point;
      if (q) return scale(plus(p, q), 0.5);
    }
    return p;
  }
  const c = g.curves["curve" in ref ? ref.curve : 0];
  if (!c) return g.handles[0]?.point;
  if (r.kind === "perpendicular" && c.kind === "arc")
    return r.endpoint === 1 ? c.b : c.a;
  if (r.kind === "tangent") {
    const b = r.b;
    if ("edge" in b) {
      const edge = boundary.find((e) => e.index === b.edge);
      if (edge && c.kind !== "line") return nearestOnBoundary(c.center, edge);
    } else {
      const other = geoms.find((item) => item.e.id === b.entity)?.curves[
        b.curve
      ];
      const [line, circle] = c.kind === "line" ? [c, other] : [other, c];
      if (
        line?.kind === "line" &&
        (circle?.kind === "arc" ||
          (circle?.kind === "ellipse" && circle.rx === circle.ry))
      )
        return nearestOnSegment(circle.center, line.a, line.b);
    }
  }
  if (c.kind === "line") return scale(plus(c.a, c.b), 0.5);
  if (c.kind === "arc") return c.mid;
  return plus(c.center, [-0.8 * c.rx, 0.6 * c.ry]);
}

function markerLayout(
  geoms: OverlayGeometry[],
  boundary: Boundary[],
  relations: Relation[],
  unit: number,
  dimensions: { mid: Pt; label: string; vertical: boolean }[],
) {
  const entities = geoms.map(g => g.e);
  const occupied = geoms.flatMap((g) => g.handles.map((h) => h.point));
  return relations.flatMap((r, i) => {
    if ("value" in r) return [];
    const g = geoms.find((g) => g.e.id === r.a.entity);
    const anchor = g && markerAnchor(r, g, geoms, boundary);
    if (!anchor) return [];
    // Search outwards in screen pixels so adjacent symbols and drag handles
    // stay distinct as the sketch or viewport changes size.
    let point = anchor;
    for (let n = 0; n < 64; n++) {
      const angle = ((3 + (n % 8) * 3) * Math.PI) / 4;
      point = plus(
        anchor,
        scale(
          [Math.cos(angle), Math.sin(angle)],
          unit * (25 + 24 * Math.floor(n / 8)),
        ),
      );
      if (
        occupied.some(
          (p) =>
            Math.abs(p[0] - point[0]) < 21 * unit &&
            Math.abs(p[1] - point[1]) < 21 * unit,
        )
      )
        continue;
      const overlapsLabel = dimensions.some(({ mid, label, vertical }) => {
        const halfWidth = label.length * 3.1;
        const x = mid[0] + (vertical ? halfWidth + 3 : 0) * unit;
        const y = mid[1] + (vertical ? 0 : 7) * unit;
        return (
          Math.abs(x - point[0]) < (halfWidth + 13) * unit &&
          Math.abs(y - point[1]) < 18 * unit
        );
      });
      if (!overlapsLabel) break;
    }
    occupied.push(point);
    const kind = constraintKind(r, entities);
    return [
      {
        r,
        kind,
        anchor,
        point,
        label:
          (r.kind === "fix"
            ? "shape" in r
              ? "Fixed shape"
              : "Fixed point"
            : relationNames[kind]) +
          " " +
          (i + 1),
      },
    ];
  });
}

type Props = {
  world: RefObject<SVGGElement | null>;
  mirrorAxis?: CenterlineRef["axis"];
  joined: Map<string, MirrorOutline>;
  centerlines: Record<CenterlineRef["axis"], string>;
  entities: Entity[];
  boundary: Boundary[];
  relations: Relation[];
  mode: "select" | "project" | RelationTool | null;
  selected: string;
  picked: Target | null;
  symmetryAxis: SymmetryAxis | null;
  activeId: string;
  handleId: string;
  onTarget: (t: Target, event?: React.PointerEvent) => void;
  onPointDrag: (ev: React.PointerEvent, entity: Entity, id?: string) => void;
  onRelation: (id: string) => void;
  smart: boolean;
  showIcons: boolean;
  conflicts: Set<string>;
  redundant: Set<string>;
  boxCenter: Pt;
};
export function SketchOverlay({
  world,
  mirrorAxis,
  joined,
  centerlines,
  entities,
  boundary,
  relations,
  mode,
  selected,
  picked,
  symmetryAxis,
  activeId,
  handleId,
  onTarget,
  onPointDrag,
  onRelation,
  smart,
  showIcons,
  conflicts,
  redundant,
  boxCenter,
}: Props) {
  const [unit, setUnit] = useState(0.22);
  // The world group belongs to the parent and its ref is attached after
  // child layout effects. Observe it once the full SVG has mounted.
  useEffect(() => {
    const g = world.current,
      svg = g?.ownerSVGElement;
    if (!svg || !g) return;
    const update = () => {
      const t = g.getScreenCTM();
      if (t) setUnit(1 / Math.hypot(t.a, t.b));
    };
    update();
    const obs = new ResizeObserver(update);
    obs.observe(svg);
    return () => obs.disconnect();
  }, [world, boundary]);
  const [hovered, setHovered] = useState("");
  const focusId =
    mode === "select" && showIcons && hovered ? hovered : activeId;
  const active = relations.find((r) => r.id === focusId);
  const involved = (ref: Target) =>
    [picked, symmetryAxis, ...(active ? relationRefs(active) : [])].some(
      (t) => t && JSON.stringify(t) === JSON.stringify(ref),
    );
  const geoms = entities.map((e) => ({ e, ...sketchGeometry(e) }));
  const dimensions = relations.flatMap((r, i) => {
    if (!("value" in r)) return [];
    const gap = unit * (10 + 5 * (i % 3));
    const vertical =
      r.kind === "yPosition" ||
      (r.kind === "distance" && r.mode === "vertical");
    let d: string, mid: Pt, label: string;
    if (r.kind === "xPosition" || r.kind === "yPosition") {
      // Only show coordinates for the current selection so a fully
      // dimensioned sketch doesn't have a line to the origin at every node.
      if (r.a.entity !== selected && r.id !== activeId && !conflicts.has(r.id))
        return [];
      const p = geoms
        .find((g) => g.e.id === r.a.entity)
        ?.handles.find((h) => h.id === r.a.handle)?.point;
      if (!p) return [];
      const origin: Pt = vertical ? [p[0], boxCenter[1]] : [boxCenter[0], p[1]];
      ({ d, mid } = dimensionLine(
        origin,
        p,
        vertical ? "vertical" : "horizontal",
        gap + 12 * unit,
      ));
      label = (vertical ? "Y " : "X ") + round(r.value) + " mm";
    } else if (
      r.kind === "distance" ||
      r.kind === "gap" ||
      r.kind === "circleGap"
    ) {
      const [a, b] = dimensionEnds(entities, r, boundary);
      ({ d, mid } = dimensionLine(
        a,
        b,
        r.kind === "distance" ? r.mode : "direct",
        gap,
      ));
      label = round(r.value) + " mm";
    } else {
      const ref = r.kind === "angle" ? r.b : r.a;
      const c = geoms.find((g) => g.e.id === ref.entity)?.curves[ref.curve];
      if (!c) return [];
      if (c.kind === "line") {
        const reverse = r.kind === "angle" && r.reverseB;
        const origin = reverse ? c.b : c.a;
        const v = minus(reverse ? c.a : c.b, origin);
        const end = Math.atan2(v[1], v[0]);
        const sweep = rad(r.value * (r.kind === "angle" ? r.side : 1));
        const radius = gap + 7 * unit;
        const at = (a: number, dist = radius) =>
          plus(origin, scale([Math.cos(a), Math.sin(a)], dist));
        const start = end - sweep;
        d = `M${origin} L${at(start)} A${radius} ${radius} 0 0 ${sweep > 0 ? 1 : 0} ${at(end)} L${origin}`;
        mid = at(start + sweep / 2, radius + 14 * unit);
        label = round(r.value) + "°";
      } else {
        const v =
          c.kind === "arc" ? minus(c.mid, c.center) : scale([0.8, 0.6], c.rx);
        const end = plus(c.center, v);
        mid = plus(end, scale(v, (gap + 18 * unit) / length(v)));
        d = `M${r.kind === "diameter" ? minus(c.center, v) : c.center} L${end} L${mid}`;
        label = (r.kind === "radius" ? "R" : "Ø") + round(r.value) + " mm";
      }
    }
    return [{ r, d, mid, vertical, label }];
  });
  const pickedShape =
    picked && "curve" in picked
      ? geoms.find((g) => g.e.id === picked.entity)
      : undefined;
  const pickedCurve =
    picked && "curve" in picked ? pickedShape?.curves[picked.curve] : undefined;
  const pickedRound =
    pickedShape?.e.kind === "circle" || pickedCurve?.kind === "arc";
  const pickedLine =
    picked &&
    ("edge" in picked ? picked.type === "LINE" : pickedCurve?.kind === "line");
  const align = mode === "horizontal" || mode === "vertical",
    chooseAxis = mode === "symmetric" && !symmetryAxis,
    pointAndEdge =
      mode === "pointOnLine" || mode === "midpoint" || isCurvePointTool(mode),
    points =
      mode === "centerline" ||
      mode === "xPosition" ||
      mode === "yPosition" ||
      mode === "fix" ||
      (mode === "symmetric" && !chooseAxis && !(picked && "curve" in picked)) ||
      (pointAndEdge && !(picked && "handle" in picked)) ||
      (mode === "distance" && !pickedRound) ||
      mode === "coincident" ||
      align;
  function canPickCurve(c: Curve, e: Entity) {
    const circular = e.kind === "circle" || c.kind === "arc";
    if (mode === "distance") {
      if (!smart || !picked) return smart;
      if (circular) return pickedLine || c === pickedCurve;
      return !("edge" in picked) && c.kind === "line";
    }
    if (
      mode === "circleGap" ||
      mode === "perpendicular" ||
      mode === "tangent"
    ) {
      if (picked && "edge" in picked) return circular;
      if (mode === "tangent") return true;
      if (pickedRound) return c.kind === "line";
      return (
        circular || (c.kind === "line" && (!picked || mode === "perpendicular"))
      );
    }
    if (pointAndEdge && picked && "curve" in picked) return false;
    if (mode === "symmetric") {
      if (chooseAxis) return c.kind === "line";
      if (picked && "handle" in picked) return false;
      if (e.kind === "ellipse" && symmetryAxis && "curve" in symmetryAxis)
        return false;
      return true;
    }
    if (mode === "radius" || mode === "diameter") return circular;
    if (mode === "pointOnArc") return c.kind === "arc";
    if (mode === "pointOnCircle") return e.kind === "circle";
    if (mode === "pointOnEllipse") return e.kind === "ellipse";
    if (mode === "concentric") return c.kind !== "line";
    if (mode === "midpoint") return c.kind !== "ellipse";
    if (mode === "equal" || mode === "fix") return true;
    return (
      c.kind === "line" &&
      (align ||
        mode === "parallel" ||
        mode === "collinear" ||
        mode === "gap" ||
        mode === "angle" ||
        mode === "lineAngle" ||
        mode === "pointOnLine")
    );
  }
  return (
    <>
      {(["horizontal", "vertical"] as const).map((axis) => {
        const target = { axis },
          lit = involved(target) || mirrorAxis === axis;
        return (
          <g key={axis} className={"box-centerline" + (lit ? " lit" : "")}>
            <path
              d={centerlines[axis]}
              className="center-guide"
              mask={
                axis === mirrorAxis && joined.size
                  ? "url(#mirror-guide-mask)"
                  : undefined
              }
              fill="none"
              pointerEvents="none"
              vectorEffect="non-scaling-stroke"
            />
            {(mode === "centerline" || chooseAxis) && (
              <path
                d={centerlines[axis]}
                aria-label={axis + " module centerline"}
                stroke="transparent"
                strokeWidth={12}
                fill="none"
                pointerEvents="stroke"
                vectorEffect="non-scaling-stroke"
                onPointerDown={(ev) => {
                  ev.stopPropagation();
                  onTarget(target, ev);
                }}
              />
            )}
          </g>
        );
      })}
      {dimensions.map(({ r, d, mid, vertical, label }) => {
        return (
          <g
            className={
              "sketch-dimension " +
              (activeId === r.id ? "active" : "") +
              (conflicts.has(r.id)
                ? " conflict"
                : redundant.has(r.id)
                  ? " redundant"
                  : "")
            }
            key={r.id}
            pointerEvents="none"
          >
            <path d={d} fill="none" vectorEffect="non-scaling-stroke" />
            <text
              transform={`translate(${mid}) scale(1 -1)`}
              textAnchor={vertical ? "start" : "middle"}
              x={vertical ? 3 * unit : 0}
              y={(vertical ? 3 : -3) * unit}
              fontSize={10 * unit}
              pointerEvents={mode === "select" ? "auto" : "none"}
              onPointerDown={(ev) => {
                ev.stopPropagation();
                onRelation(r.id);
              }}
            >
              {label}
            </text>
          </g>
        );
      })}
      {boundary.map((edge) => {
        const target = { edge: edge.index, type: edge.type },
          lit = involved(target);
        const pickable =
          mode === "project" ||
          (mode === "distance" && !pickedCurve) ||
          (edge.type === "LINE" &&
            (!picked || pickedRound) &&
            (smart ||
              mode === "circleGap" ||
              mode === "tangent" ||
              mode === "perpendicular"));
        if (!pickable && !lit) return null;
        return (
          <path
            key={edge.index}
            aria-label={"Surface edge " + (edge.index + 1)}
            d={"M" + edge.points.join(" L")}
            className={"reference-hit " + (lit ? "lit" : "")}
            strokeWidth={lit ? 2 : 11}
            vectorEffect="non-scaling-stroke"
            fill="none"
            pointerEvents={pickable ? "stroke" : "none"}
            onPointerDown={(ev) => {
              ev.stopPropagation();
              onTarget(target, ev);
            }}
          />
        );
      })}
      {geoms.flatMap(({ e, curves }) =>
        curves.map((c, i) => {
          if (joined.get(e.id)?.seamEdges.has(i)) return null;
          const target = { entity: e.id, curve: i },
            lit =
              involved(target) ||
              (active?.kind === "fix" &&
                "shape" in active &&
                active.a.entity === e.id);
          // A single stroke has no filled interior to grab.
          const draggable = mode === "select" && isStandalone(e);
          const selectable = draggable || canPickCurve(c, e);
          if (!selectable && !lit) return null;
          return (
            <path
              key={e.id + i}
              aria-label={isStandalone(e) ? c.kind : e.kind + " edge " + (i + 1)}
              d={path(c)}
              className={draggable && !lit ? "edge-hit" : "reference-hit " + (lit ? "lit" : "")}
              strokeWidth={lit ? 2 : 12}
              vectorEffect="non-scaling-stroke"
              pointerEvents={selectable ? "stroke" : "none"}
              fill="none"
              onPointerDown={(ev) => {
                ev.stopPropagation();
                if (draggable) onPointDrag(ev, e);
                else onTarget(target, ev);
              }}
            />
          );
        }),
      )}
      {geoms.flatMap(({ e, handles }) =>
        handles.map((h) => {
          const target = { entity: e.id, handle: h.id },
            lit = involved(target) || (e.id === selected && h.id === handleId);
          if (!points && !(mode === "select" && e.id === selected) && !lit)
            return null;
          // Let a first click on the rim or arc midpoint pick the curve.
          // After a curve is picked these handles are available as points.
          if (!picked && (
            (mode === "pointOnArc" && h.id.startsWith("mid")) ||
            (mode === "pointOnCircle" && e.kind === "circle" && h.id.startsWith("rim")) ||
            (mode === "pointOnEllipse" && e.kind === "ellipse" && h.id.startsWith("rim"))
          )) return null;
          // A line paired with an arc midpoint should select the curve for a gap.
          if (
            smart &&
            ((!picked && h.id.startsWith("rim")) ||
              ((!picked || pickedLine) && h.id.startsWith("mid")) ||
              (pickedLine && e.kind === "circle" && h.id.startsWith("rim")))
          )
            return null;
          const [x, y] = h.point;
          return (
            <g
              key={e.id + h.id}
              aria-label={e.kind + " " + pointLabel(h.id, e.kind)}
              className={"sketch-handle " + (lit ? "lit" : "")}
              pointerEvents={mode === "select" || points ? "all" : "none"}
              onPointerDown={(ev) => {
                ev.stopPropagation();
                if (mode === "select") onPointDrag(ev, e, h.id);
                else if (points) onTarget(target, ev);
              }}
            >
              <circle cx={x} cy={y} r={7 * unit} fill="transparent" />
              <circle
                cx={x}
                cy={y}
                r={(lit ? 4 : 3) * unit}
                className="handle-dot"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          );
        }),
      )}
      {showIcons &&
        (mode === "select" || conflicts.size > 0) &&
        markerLayout(geoms, boundary, relations, unit, dimensions).map(
          ({ r, kind, anchor, point, label }) => (
            <g
              key={r.id}
              className={
                "constraint-marker" +
                (focusId === r.id ? " active" : "") +
                (conflicts.has(r.id)
                  ? " conflict"
                  : redundant.has(r.id)
                    ? " redundant"
                    : "")
              }
            >
              <path
                d={`M${anchor}L${point}`}
                className="marker-leader"
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              />
              <g
                transform={`translate(${point}) scale(${unit} ${-unit})`}
                role="button"
                aria-label={"Select " + label}
                aria-pressed={activeId === r.id}
                tabIndex={0}
                onPointerEnter={() => setHovered(r.id)}
                onPointerLeave={() => setHovered("")}
                onPointerDown={(ev) => ev.stopPropagation()}
                onClick={() => onRelation(r.id)}
                onKeyDown={(ev) => {
                  if (ev.key === "Enter" || ev.key === " ") {
                    ev.preventDefault();
                    onRelation(r.id);
                  }
                }}
              >
                <title>{label} · Select relation</title>
                <rect x={-10} y={-10} width={20} height={20} rx={5} />
                <path
                  d={constraintPaths[kind]}
                  transform="translate(-8 -8)"
                  fill="none"
                  strokeWidth={1.6}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            </g>
          ),
        )}
    </>
  );
}
