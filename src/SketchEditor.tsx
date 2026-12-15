import { Field, type Topic } from "./help/Field";
import { createPortal } from "react-dom";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Circle,
  CircleDot,
  DraftingCompass,
  LockKeyhole,
  Link2,
  Unlink,
  Crosshair,
  Ellipsis,
  Hexagon,
  MousePointer2,
  ListChecks,
  ArrowRightToLine,
  Scissors,
  Slash,
  Spline,
  Square,
  Trash2,
  Type,
} from "lucide-react";
import {
  defaultFont,
  textAlignments,
  isProfile,
  isStandalone,
  canFormProfile,
  polygonPoints,
  round,
  segmentAt,
  uid,
  type Entity,
  type Mode,
  type Params,
  type PocketSettings,
  type SketchVariable,
  type SketchGenerator,
  type Boundary,
  type DistanceMode,
  type Relation,
  type Pt,
  type PointRef,
  type SymmetryAxis,
  relationRefs,
  type Segment,
  type Sketch,
} from "./model";

import {
  arcThrough,
  dragHandle,
  joinedMirrorOutline,
  type MirrorOutline,
  sketchGeometry,
  length,
  minus,
  plus,
} from "./sketchGeometry";
import { edgeLoops } from "./sketchProfiles";
import { edgePicker, applyEdgeEdit, type EdgePick } from "./sketchEdgeEdit";
import {
  attachment,
  inferPick,
  inferredEdge,
  inferenceLabel,
  type DrawingPick,
} from "./sketchInference";
import {
  conflictSet,
  withoutShapes,
  groupActions,
  groupLabels,
  groupRules,
  missingDimensions,
  type GroupAction,
} from "./sketchActions";
import { dimensionBounds, resolveParameters } from "./sketchParameters";
import {
  expandSketch,
  generatorNames,
  newGenerator,
  projectEdge,
} from "./sketchGenerators";
import { SketchGeneratorPanel } from "./SketchGeneratorPanel";
import {
  ImageCalibration,
  ImageMoveTarget,
  ImageUnderlay,
  SketchImageControls,
} from "./SketchImage";
import { SketchParametersDialog } from "./SketchParametersDialog";
import { circleLinePair, circularSize, smartDimension } from "./smartDimension";
import { HistoryControls } from "./HistoryControls";
import { numberField } from "./numberField";
import { PocketFields } from "./PocketFields";
import { FontField } from "./FontField";
import {
  startHistory,
  recordChanges,
  restoreRevision,
  historyShortcut,
  deleteShortcut,
  type Revision,
} from "./history";
import {
  ConstraintConflict,
  circleGap,
  dimensionEnds,
  dimensionSpan,
  solveSketch,
  analyzeSketch,
  measureAngle,
  angleDimension,
  perpendicularEndpoint,
  symmetryReversed,
  tangentSide,
} from "./sketchConstraints";
import {
  ConstraintIcon,
  constraintKind,
  isCurvePointTool,
  relationNames,
  type RelationTool,
} from "./ConstraintIcon";
import { ConstraintPanel } from "./ConstraintPanel";
import { SketchOverlay, pointLabel, type Target } from "./SketchOverlay";

type Tool =
  | "moveImage"
  | "project"
  | "smart"
  | RelationTool
  | "select"
  | "rect"
  | "circle"
  | "ellipse"
  | "polygon"
  | "trim"
  | "extend"
  | "polyline"
  | "polyarc"
  | "line"
  | "arc"
  | "text";
function PolylineIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M3 19 9 5l6 12 6-12" strokeLinejoin="round" />
      <circle cx="3" cy="19" r="2" />
      <circle cx="21" cy="5" r="2" />
    </svg>
  );
}
const tools = [
  ["select", "Select", MousePointer2],
  ["rect", "Rectangle", Square],
  ["circle", "Circle", Circle],
  ["ellipse", "Ellipse", Ellipsis],
  ["polygon", "Polygon", Hexagon],
  ["line", "Line", Slash],
  ["arc", "Arc", Spline],
  ["polyline", "Polyline", PolylineIcon],
  ["text", "Text", Type],
  ["trim", "Trim", Scissors],
  ["extend", "Extend", ArrowRightToLine],
] as const;
const names = {
  rect: "Rectangle",
  circle: "Circle",
  ellipse: "Ellipse",
  polygon: "Polygon",
  text: "Text",
  path: "Path",
};
function vectorName(e: Entity) {
  if (isStandalone(e))
    return e.segments[0].kind === "line" ? "Line" : "Arc";
  return names[e.kind];
}
const distanceModes = {
  direct: "Straight-line",
  horizontal: "Horizontal",
  vertical: "Vertical",
} satisfies Record<DistanceMode, string>;
const sameTarget = (a: object, b: object) =>
  JSON.stringify(a) === JSON.stringify(b);
const clone = <T,>(v: T): T => structuredClone(v);
function endOf(e: Extract<Entity, { kind: "path" }>) {
  return e.segments.reduce((p, s) => segmentAt(p, s).end, [e.x, e.y] as Pt);
}
function outlinePath(edges: MirrorOutline["edges"]) {
  let d = "M" + edges[0].a;
  for (const e of edges) {
    d +=
      e.kind === "line"
        ? " L" + e.b
        : ` A${e.radius} ${e.radius} 0 ${Math.abs(e.sweep) > 180 ? 1 : 0} ${e.sweep > 0 ? 1 : 0} ${e.b}`;
  }
  return d + " Z";
}
function glyph(e: Entity) {
  switch (e.kind) {
    case "rect":
      return (
        <rect
          x={e.x - e.width / 2}
          y={e.y - e.height / 2}
          width={e.width}
          height={e.height}
        />
      );
    case "ellipse":
      return <ellipse cx={e.x} cy={e.y} rx={e.width / 2} ry={e.height / 2} />;
    case "circle":
      return <circle cx={e.x} cy={e.y} r={e.radius} />;
    case "polygon":
      return (
        <polygon
          points={polygonPoints(e)
            .map((p) => p.join(","))
            .join(" ")}
        />
      );
    case "text": {
      const font = e.font ?? defaultFont;
      return (
        <text
          x={e.x}
          y={-e.y}
          transform="scale(1 -1)"
          stroke="none"
          fill="currentColor"
          fontFamily={font.replace(/ Bold$/, "")}
          fontWeight={font.endsWith(" Bold") ? 700 : 400}
          textAnchor={
            e.align === "right"
              ? "end"
              : e.align === "center"
                ? "middle"
                : "start"
          }
          style={{ whiteSpace: "pre" }}
          fontSize={e.size}
        >
          {e.text}
        </text>
      );
    }
    case "path": {
      let p: Pt = [e.x, e.y],
        d = "M" + p.join(" ");
      for (const s of e.segments) {
        p = segmentAt(p, s).end;
        d +=
          s.kind === "line"
            ? " L" + p.join(" ")
            : ` A${s.radius} ${s.radius} 0 ${Math.abs(s.sweep) > 180 ? 1 : 0} ${s.sweep > 0 ? 1 : 0} ${p.join(" ")}`;
      }
      const open = isStandalone(e) || e.projection ||
        (e.construction && e.segments.length === 1);
      return <path fill={open ? "none" : undefined} d={open ? d : d + " Z"} />;
    }
  }
}

type SketchDraft = Pick<Sketch, "entities" | "mirrorAxis" | "referenceImage"> & {
  relations: Relation[];
  variables: SketchVariable[];
  generators: SketchGenerator[];
  op: "cut" | "extrude" | "none";
  depth: number;
  pocket?: PocketSettings;
  snap: boolean;
};

export function SketchEditor({
  sketch,
  params,
  mode,
  boxCenter,
  onSave,
  onClose,
  optionsContainer,
  editing,
  requiresProfile,
}: {
  sketch: Sketch;
  params: Params;
  mode: Mode;
  boxCenter: Pt;
  onClose: () => void;
  optionsContainer: HTMLElement | null;
  onSave: (
    s: Sketch,
    op: "cut" | "extrude" | "none",
    depth: number,
    revisions: Revision<Sketch>[],
    pocket?: PocketSettings,
  ) => void;
  editing: boolean;
  requiresProfile: boolean;
}) {
  const [history, setHistory] = useState(() =>
    startHistory<SketchDraft>(editing ? "Saved sketch" : "New sketch", {
      entities: sketch.entities,
      referenceImage: sketch.referenceImage,
      mirrorAxis: sketch.mirrorAxis,
      relations: sketch.relations ?? [],
      variables: sketch.variables ?? [],
      generators: sketch.generators ?? [],
      op: editing ? "none" : "cut",
      depth: 3,
      snap: true,
    }),
  );
  const draft = history.entries[history.index].value;
  const [calibrating, setCalibrating] = useState(false);
  const [imageLoading, setImageLoading] = useState(false);
  const [imageOpacity, setImageOpacity] = useState<number>();
  const [imagePreview, setImagePreview] = useState<Sketch["referenceImage"]>();
  const [preview, setPreview] = useState<Entity[] | null>(null);
  const entities = preview ?? draft.entities;
  function relationLabel(r: Relation, index: number) {
    let name = relationNames[constraintKind(r, entities)];
    if (r.kind === "distance" && r.mode && r.mode !== "direct")
      name = distanceModes[r.mode] + " distance";
    if (r.kind === "fix") name = "shape" in r ? "Fixed shape" : "Fixed point";
    return name + " " + (index + 1);
  }
  const { relations, variables, generators, op, depth, snap, mirrorAxis } =
    draft;
  const { referenceImage } = draft;
  const displayedImage = imagePreview ?? referenceImage;
  const [editingGenerator, setEditingGenerator] =
    useState<SketchGenerator | null>(null);
  const proposed = useMemo(() => {
    if (!editingGenerator) return generators;
    if (generators.some((g) => g.id === editingGenerator.id))
      return generators.map((g) =>
        g.id === editingGenerator.id ? editingGenerator : g,
      );
    return [...generators, editingGenerator];
  }, [generators, editingGenerator]);
  const expanded = useMemo(() => {
    try {
      const values = proposed.length
        ? resolveParameters(variables, relations, params, mode).values
        : new Map<string, number>();
      return {
        ...expandSketch(entities, proposed, values, boxCenter),
        error: undefined,
      };
    } catch (error) {
      return {
        all: entities,
        originals: entities,
        groups: [],
        error: (error as Error).message,
      };
    }
  }, [entities, proposed, variables, relations, params, mode, boxCenter]);
  const copies = useMemo(
    () =>
      new Map(
        expanded.groups.flatMap(({ generator, copies }) =>
          copies.map((e) => [e.id, generator] as const),
        ),
      ),
    [expanded],
  );
  const [parameterTarget, setParameterTarget] = useState<string | null>(null);
  const joined = useMemo(() => {
    const outlines = new Map<string, MirrorOutline>();
    if (mirrorAxis)
      for (const e of expanded.all) {
        if (isStandalone(e)) continue;
        const outline = joinedMirrorOutline(e, mirrorAxis, boxCenter);
        if (outline) outlines.set(e.id, outline);
      }
    return outlines;
  }, [expanded, mirrorAxis, boxCenter]);
  const mirrorTransform =
    mirrorAxis === "vertical"
      ? `translate(${2 * boxCenter[0]} 0) scale(-1 1)`
      : `translate(0 ${2 * boxCenter[1]}) scale(1 -1)`;
  function change(label: string, delta: Partial<SketchDraft>) {
    setHistory((h) =>
      recordChanges(h, [
        { label, value: { ...h.entries[h.index].value, ...delta } },
      ]),
    );
  }
  const [tool, setTool] = useState<Tool>(editing ? "select" : "rect"),
    [selection, setSelection] = useState<string[]>(() =>
      sketch.entities.slice(0, 1).map((e) => e.id),
    );
  const [multi, setMulti] = useState(false);
  const selected = selection.length === 1 ? selection[0] : "";
  const group = selection.flatMap(
    (id) => entities.find((e) => e.id === id) ?? [],
  );
  function select(id: string) {
    setSelection(id ? [id] : []);
  }
  function toggleSelected(id: string) {
    setSelection((ids) =>
      ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id],
    );
  }
  const [clicks, setClicks] = useState<DrawingPick[]>([]),
    [pathId, setPath] = useState(""),
    [hoverPick, setHoverPick] = useState<DrawingPick | null>(null);
  const pickEdgeEdit = useMemo(
    () => tool === "trim" || tool === "extend"
      ? edgePicker(tool, entities, relations, generators)
      : null,
    [tool, entities, relations, generators],
  );
  const [edgeHover, setEdgeHover] = useState<EdgePick>(null);
  const [editNotice, setEditNotice] = useState("");
  const [construction, setConstruction] = useState(false);
  const [automatic, setAutomatic] = useState(true);
  const loops = useMemo(
    () => edgeLoops(expanded.all, mirrorAxis, boxCenter),
    [expanded, mirrorAxis, boxCenter],
  );
  const hasProfile = loops.length > 0 || expanded.all.some(isProfile);
  const polyline = tool === "polyline" || tool === "polyarc";
  const addingArc = tool === "polyarc" && !!pathId;
  const drawTool = polyline ? (addingArc ? "arc" : "line") : tool;
  const [showIcons, setShowIcons] = useState(true);
  const [issue, setIssue] = useState<{
    message: string;
    conflicts: Relation[];
  } | null>(null);
  const err = issue?.message;
  function setError(message: string, conflicts: Relation[] = []) {
    setIssue(message ? { message, conflicts } : null);
  }
  const conflicts = new Set(issue?.conflicts.map((r) => r.id));
  const affected = new Set(
    issue?.conflicts.flatMap((r) =>
      relationRefs(r).flatMap((ref) => ("entity" in ref ? [ref.entity] : [])),
    ),
  );
  const ref = useRef<SVGSVGElement>(null),
    world = useRef<SVGGElement>(null);
  const boundary = useMemo<Boundary[]>(
    () =>
      sketch.boundary ??
      sketch.outline.map(([x, y, u, v], index) => ({
        index,
        type: "LINE",
        points: [
          [x, y],
          [u, v],
        ],
      })),
    [sketch],
  );
  // Freedom only needs recomputing after a committed edit, not on cursor
  // motion or during an uncommitted drag preview.
  const freedom = useMemo(
    () => analyzeSketch(draft.entities, relations, boundary, boxCenter),
    [draft.entities, relations, boundary, boxCenter],
  );
  function status(id: string) {
    return affected.has(id)
      ? "conflict"
      : freedom.movable.has(id)
        ? "free"
        : "constrained";
  }
  const [symmetryAxis, setSymmetryAxis] = useState<SymmetryAxis | null>(null);
  const [picked, setPicked] = useState<Target | null>(null);
  const firstPerpendicularPick = useRef<Pt | undefined>(undefined);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [activeId, setActiveId] = useState(""),
    [handleId, setHandleId] = useState("");
  function activateRelation(id: string) {
    setActiveId(id);
    setDetailsOpen(true);
  }
  useEffect(() => {
    if (activeId && detailsOpen)
      ref.current
        ?.closest(".sketch-layout")
        ?.querySelector(".relation-card.active")
        ?.scrollIntoView({ block: "nearest" });
  }, [activeId, detailsOpen]);
  const relationTool =
    tool === "smart"
      ? "distance"
      : tool in relationNames
        ? (tool as RelationTool)
        : null;
  type Drag = {
    pointer: number;
    entity: Entity;
    handle?: string;
    start: Pt;
    screen: Pt;
    before: Entity[];
    preview?: Entity[];
  };
  const drag = useRef<Drag | null>(null);
  function releaseDrag() {
    const gesture = drag.current;
    const id = gesture?.pointer;
    if (gesture?.preview)
      change(
        gesture.handle
          ? "Move sketch point"
          : "Move " + vectorName(gesture.entity).toLowerCase(),
        { entities: gesture.preview },
      );
    setPreview(null);
    drag.current = null;
    if (id !== undefined && ref.current?.hasPointerCapture(id))
      ref.current.releasePointerCapture(id);
  }
  useEffect(() => {
    function escape(ev: KeyboardEvent) {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      if (calibrating) return;
      releaseDrag();
      setImagePreview(undefined);
      setEditingGenerator(null);
      setTool((t) =>
        t === "moveImage" || t === "trim" || t === "extend" || t === "project" || t === "smart" || t in relationNames
          ? "select"
          : t,
      );
      select("");
      setMulti(false);
      setHandleId("");
      setPicked(null);
      setSymmetryAxis(null);
      setActiveId("");
      setClicks([]);
      setHoverPick(null);
      setPath("");
      setError("");
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [calibrating]);
  function restore(index: number) {
    releaseDrag();
    setImagePreview(undefined);
    setImageOpacity(undefined);
    setHistory((h) => restoreRevision(h, index));
    setEditingGenerator(null);
    setPicked(null);
    setSymmetryAxis(null);
    setActiveId("");
    setHandleId("");
    setClicks([]);
    setHoverPick(null);
    setError("");
    const restored = restoreRevision(history, index);
    const target = restored.entries[restored.index].value;
    setSelection((ids) =>
      ids.filter((id) => target.entities.some((e) => e.id === id)),
    );
    if (!pathId || !target.entities.some((e) => e.id === pathId)) {
      setPath("");
      setTool("select");
    }
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (calibrating || editingGenerator || parameterTarget !== null) return;
      if (deleteShortcut(e) && selection.length && !drag.current && !activeId) {
        e.preventDefault();
        deleteShapes(selection);
        return;
      }
      if (
        !e.defaultPrevented &&
        !e.isComposing &&
        !e.altKey &&
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "a" &&
        !(
          e.target instanceof HTMLElement &&
          (e.target.matches("input,textarea") || e.target.isContentEditable)
        )
      ) {
        e.preventDefault();
        changeTool("select");
        setSelection(entities.map((e) => e.id));
        return;
      }
      const delta = historyShortcut(e);
      if (delta) {
        e.preventDefault();
        restore(history.index + delta);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function apply(
    next: Entity[],
    rules = relations,
    preferred?: string | string[],
    label = "Edit sketch vector",
    nextVariables = variables,
  ) {
    try {
      if (rules !== relations || nextVariables !== variables) {
        try {
          rules = resolveParameters(nextVariables, rules, params, mode).relations;
        } catch (error) {
          if (rules.length >= relations.length) throw error;
          setError(
            "Update linked formulas in Parameters before deleting. " +
              (error as Error).message,
          );
          return false;
        }
      }
      const solved = solveSketch(next, rules, boundary, preferred, boxCenter);
      if (generators.length)
        expandSketch(
          solved,
          generators,
          resolveParameters(nextVariables, rules, params, mode).values,
          boxCenter,
        );
      if (drag.current) {
        drag.current.preview = solved;
        setPreview(solved);
      } else
        change(label, {
          entities: solved,
          relations: rules,
          variables: nextVariables,
        });
      setError("");
      return true;
    } catch (error) {
      let message =
        error instanceof Error
          ? error.message
          : "Unable to apply this constraint.";
      const blocked =
        error instanceof ConstraintConflict &&
        !drag.current &&
        rules !== relations
          ? conflictSet(next, rules, relations, boundary, boxCenter, preferred)
          : [];
      if (blocked.length) {
        const labels = relations.flatMap((r, i) =>
          blocked.some((b) => b.id === r.id) ? [relationLabel(r, i)] : [],
        );
        if (labels.length)
          message =
            "Conflict with " +
            labels.join(", ") +
            ". Edit or remove a highlighted constraint.";
      }
      setError(message, blocked);
      return false;
    }
  }
  function deleteShapes(ids: string[]) {
    const next = withoutShapes(entities, relations, ids);
    const removed = entities.filter((e) => ids.includes(e.id));
    if (!removed.length) return;
    const label =
      removed.length === 1
        ? "Delete " + vectorName(removed[0]).toLowerCase()
        : "Delete " + removed.length + " shapes";
    // One solver pass and history entry, even for a multi-selection.
    if (!apply(next.entities, next.relations, undefined, label)) return;
    setSelection((previous) => previous.filter((id) => !ids.includes(id)));
    setClicks([]);
    setHoverPick(null);
    setPicked(null);
    setSymmetryAxis(null);
    setActiveId("");
    setHandleId("");
    if (ids.includes(pathId)) setPath("");
  }
  function applyRelation(r: Relation, replace = false) {
    if (!replace) {
      const refs = relationRefs(r);
      const duplicate = relations.find((other) => {
        const sameRadius =
          (r.kind === "radius" || r.kind === "diameter") &&
          (other.kind === "radius" || other.kind === "diameter");
        if (other.kind !== r.kind && !sameRadius) return false;
        if (
          r.kind === "distance" &&
          other.kind === "distance" &&
          (r.mode ?? "direct") !== (other.mode ?? "direct")
        )
          return false;
        const existing = relationRefs(other);
        return (
          sameTarget(refs, existing) ||
          (refs.length >= 2 &&
            sameTarget([refs[1], refs[0], ...refs.slice(2)], existing))
        );
      });
      if (duplicate) {
        if (
          (r.kind === "radius" || r.kind === "diameter") &&
          (duplicate.kind === "radius" || duplicate.kind === "diameter") &&
          duplicate.kind !== r.kind
        ) {
          applyRelation(
            {
              ...r,
              id: duplicate.id,
              value: duplicate.value * (r.kind === "radius" ? 0.5 : 2),
              name: duplicate.name,
              expression: duplicate.expression
                ? "(" +
                  duplicate.expression +
                  ")" +
                  (r.kind === "radius" ? " / 2" : " * 2")
                : undefined,
            },
            true,
          );
          return;
        }
        changeTool("select");
        select("");
        activateRelation(duplicate.id);
        setError(
          "Already constrained. Edit the existing relation in the sidebar.",
        );
        return;
      }
    }
    const rules = replace
      ? relations.map((x) => (x.id === r.id ? r : x))
      : [...relations, r];
    if (
      !apply(
        entities,
        rules,
        r.kind === "distance" && "curve" in r.b
          ? r.b.entity
          : (r.kind === "perpendicular" && r.endpoint !== undefined) ||
              r.kind === "circleGap" ||
              r.kind === "tangent" ||
              r.kind === "radius" ||
              r.kind === "diameter" ||
              r.kind === "pointOnLine" ||
              r.kind === "pointOnCurve" ||
              r.kind === "midpoint"
            ? fixedForEdit(r.a.entity, rules)
            : r.kind === "symmetric" && "entity" in r.axis
              ? [r.a.entity, r.axis.entity]
              : r.a.entity,
        (replace ? "Edit " : "Add ") + relationNames[constraintKind(r, entities)].toLowerCase(),
      )
    )
      return;
    setPicked(null);
    setSymmetryAxis(null);
    activateRelation(r.id);
    select("");
    setHandleId("");
    setTool("select");
  }
  const batchSize = tool === "select" ? group.length : 0;
  useEffect(() => {
    if (batchSize > 1) setDetailsOpen(false);
  }, [batchSize]);
  function clearGroup() {
    select("");
    setMulti(false);
    setError("");
  }
  function constrainGroup(kind: GroupAction) {
    const rules = groupRules(group, relations, kind);
    if (rules.length === relations.length) {
      setError("The selected shapes already have this constraint.");
      return;
    }
    const added = rules.at(-1);
    const prefer =
      added && "rest" in added && (kind === "spaceX" || kind === "spaceY")
        ? [added.a.entity, added.rest.at(-1)!.entity]
        : group[0].id;
    apply(entities, rules, prefer, groupLabels[kind]);
  }
  function fullyConstrain() {
    try {
      const extra = missingDimensions(entities, relations, boundary, boxCenter);
      if (
        apply(
          entities,
          [...relations, ...extra],
          undefined,
          "Fully constrain sketch",
        )
      ) {
        changeTool("select");
        select("");
      }
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to dimension this sketch.",
      );
    }
  }
  function inspectRelation(id: string) {
    changeTool("select");
    select("");
    activateRelation(id);
    if (issue?.conflicts.length) setIssue(issue);
  }
  function toggleConstruction(e: Entity) {
    const updated = { ...e, construction: !e.construction };
    change(
      updated.construction ? "Make construction geometry" : "Make profile",
      {
        entities: entities.map((item) => (item.id === e.id ? updated : item)),
        relations: relations.map((r) =>
          r.kind === "fix" && "shape" in r && r.a.entity === e.id
            ? { ...r, shape: updated }
            : r,
        ),
      },
    );
    changeTool("select");
    select(e.id);
  }
  function editGenerator(generator: SketchGenerator) {
    changeTool("select");
    setSelection(generator.sources);
    setEditingGenerator(generator);
  }
  function removeGenerator(g: SketchGenerator, detach: boolean) {
    const group = expanded.groups.find((item) => item.generator.id === g.id);
    const delta: Partial<SketchDraft> = {
      generators: generators.filter((item) => item.id !== g.id),
    };
    if (detach && group) {
      const ids = new Set(group.copies.map((e) => e.id));
      const replaced = new Set(
        g.sources.filter(
          (id, i) => g.kind === "offset" && !group.copies[i].construction,
        ),
      );
      const originals = entities.map((e) =>
        replaced.has(e.id) ? { ...e, construction: true } : e,
      );
      delta.entities = [...originals, ...group.copies];
      delta.relations = relations.map((r) =>
        r.kind === "fix" && "shape" in r && replaced.has(r.a.entity)
          ? { ...r, shape: { ...r.shape, construction: true } }
          : r,
      );
      setSelection([...ids]);
    }
    change(
      (detach ? "Detach " : "Remove ") + generatorNames[g.kind].toLowerCase(),
      delta,
    );
    changeTool("select");
  }
  function toggleFix(e: Entity, point?: PointRef) {
    if (e.projection) {
      setError(
        "Projected geometry is linked to its face. Unlink it in the sidebar to edit it.",
      );
      return;
    }
    const target = point ?? { entity: e.id };
    const existing = relations.find(
      (r) => r.kind === "fix" && sameTarget(r.a, target),
    );
    if (existing) {
      change("Unfix " + (point ? "point" : "shape"), {
        relations: relations.filter((r) => r.id !== existing.id),
      });
      changeTool("select");
      select(e.id);
    } else if (point) {
      const position = sketchGeometry(e).handles.find(
        (h) => h.id === point.handle,
      )!.point;
      applyRelation({ kind: "fix", id: uid(), a: point, position });
    } else applyRelation({ kind: "fix", id: uid(), a: target, shape: e });
  }
  function chooseTarget(t: Target, event?: React.PointerEvent) {
    if (tool === "project" && "edge" in t) {
      try {
        const existing = entities.find((e) => e.projection?.edge === t.edge);
        if (existing) {
          changeTool("select");
          select(existing.id);
          return;
        }
        const guide = projectEdge(
          boundary.find((edge) => edge.index === t.edge)!,
        );
        if (
          apply([...entities, guide], relations, undefined, "Project face edge")
        ) {
          changeTool("select");
          select(guide.id);
        }
      } catch (error) {
        setError((error as Error).message);
      }
      return;
    }
    if (!relationTool) return;
    try {
      setError("");
      if (relationTool === "fix" && "entity" in t) {
        toggleFix(
          entities.find((e) => e.id === t.entity)!,
          "handle" in t ? t : undefined,
        );
        return;
      }
      if (relationTool === "symmetric" && !symmetryAxis) {
        if ("axis" in t || "curve" in t) setSymmetryAxis(t);
        return;
      }
      if (
        (relationTool === "xPosition" || relationTool === "yPosition") &&
        "handle" in t
      ) {
        const axis = relationTool === "xPosition" ? 0 : 1;
        const handle = sketchGeometry(
          entities.find((e) => e.id === t.entity)!,
        ).handles.find((h) => h.id === t.handle)!;
        applyRelation({
          kind: relationTool,
          id: uid(),
          a: t,
          value: handle.point[axis] - boxCenter[axis],
        });
        return;
      }
      if (relationTool === "distance") {
        if (picked && sameTarget(picked, t) && !("curve" in t))
          throw Error("Choose another point or edge.");
        if (!picked && "curve" in t && circularSize(entities, t)) {
          setPicked(t);
          return;
        }
        const r = smartDimension(
          entities,
          boundary,
          picked ?? t,
          picked && !(roundSize && sameTarget(picked, t)) ? t : undefined,
          event ? point(event) : undefined,
        );
        if (r) applyRelation(r);
        else setPicked(t);
        return;
      }
      if (picked && sameTarget(picked, t))
        throw Error("Choose a different second point or edge.");
      if (relationTool === "symmetric" && symmetryAxis && "entity" in t) {
        if (sameTarget(symmetryAxis, t))
          throw Error("Choose geometry separate from the symmetry axis.");
        if (!picked || !("entity" in picked)) {
          setPicked(t);
          return;
        }
        const rule: Extract<Relation, { kind: "symmetric" }> = {
          id: uid(),
          kind: "symmetric",
          axis: symmetryAxis,
          a: picked,
          b: t,
        };
        rule.reverse = symmetryReversed(entities, rule, boxCenter);
        applyRelation(rule);
        return;
      }
      if (
        (relationTool === "radius" ||
          relationTool === "diameter" ||
          relationTool === "lineAngle") &&
        "curve" in t
      ) {
        const c = sketchGeometry(entities.find((e) => e.id === t.entity)!)
          .curves[t.curve];
        const value =
          c.kind === "line"
            ? measureAngle(entities, t)
            : (c.kind === "arc" ? c.radius : c.rx) *
              (relationTool === "diameter" ? 2 : 1);
        applyRelation({ kind: relationTool, id: uid(), a: t, value });
        return;
      }
      if (
        relationTool === "centerline" ||
        relationTool === "pointOnLine" ||
        relationTool === "midpoint" ||
        isCurvePointTool(relationTool)
      ) {
        const reference = "handle" in t ? picked : t;
        const point =
          "handle" in t ? t : picked && "handle" in picked ? picked : null;
        if (
          point &&
          reference &&
          "curve" in reference &&
          relationTool !== "centerline"
        )
          applyRelation({
            kind: isCurvePointTool(relationTool) ? "pointOnCurve" : relationTool,
            id: uid(),
            a: point,
            b: reference,
          });
        else if (
          point &&
          reference &&
          "axis" in reference &&
          relationTool === "centerline"
        )
          applyRelation({
            kind: "centerline",
            id: uid(),
            a: point,
            b: reference,
          });
        else setPicked(t);
        return;
      }
      if ("axis" in t || (picked && "axis" in picked)) return;
      if (
        relationTool === "circleGap" ||
        relationTool === "perpendicular" ||
        relationTool === "tangent"
      ) {
        if (!picked) {
          if (relationTool === "perpendicular")
            firstPerpendicularPick.current = event ? point(event) : undefined;
          setPicked(t);
          return;
        }
        const pair = circleLinePair(entities, picked, t);
        if (pair) {
          if (
            relationTool === "perpendicular" &&
            circularSize(entities, pair.a) === "radius"
          ) {
            const at =
              pair.a === picked
                ? firstPerpendicularPick.current
                : event && point(event);
            const endpoint = perpendicularEndpoint(
              entities,
              boundary,
              relations,
              pair.a,
              pair.b,
              at,
            );
            applyRelation({
              id: uid(),
              kind: "perpendicular",
              ...pair,
              endpoint,
            });
            return;
          }
          const gap = circleGap(entities, boundary, pair.a, pair.b);
          applyRelation(
            relationTool === "circleGap"
              ? { id: uid(), kind: "circleGap", ...gap }
              : { id: uid(), kind: "tangent", ...pair, side: gap.side },
          );
          return;
        }
        if (relationTool === "circleGap" || "edge" in t || "edge" in picked)
          throw Error("Choose a circle or arc and a straight edge.");
      }
      if (
        relationTool === "tangent" ||
        relationTool === "gap" ||
        relationTool === "parallel" ||
        relationTool === "perpendicular" ||
        relationTool === "collinear" ||
        relationTool === "equal" ||
        relationTool === "concentric" ||
        relationTool === "angle"
      ) {
        if (!("curve" in t)) return;
        if (!picked || !("curve" in picked)) {
          setPicked(t);
          return;
        }
        const refs = { id: uid(), a: picked, b: t };
        if (relationTool === "gap") {
          const gap = smartDimension(entities, boundary, picked, t);
          if (gap?.kind !== "gap")
            throw Error("Choose a straight edge parallel to the first.");
          applyRelation(gap);
        } else if (relationTool === "angle") {
          applyRelation({
            ...refs,
            kind: "angle",
            ...angleDimension(entities, picked, t),
          });
        } else if (relationTool === "tangent")
          applyRelation({
            ...refs,
            kind: "tangent",
            side: tangentSide(entities, picked, t),
          });
        else applyRelation({ ...refs, kind: relationTool });
        return;
      }
      if ("curve" in t) {
        if (relationTool !== "horizontal" && relationTool !== "vertical")
          return;
        const c = sketchGeometry(entities.find((e) => e.id === t.entity)!)
          .curves[t.curve];
        if (c.kind === "line")
          applyRelation({
            kind: relationTool,
            id: uid(),
            a: { entity: t.entity, handle: c.ends[0] },
            b: { entity: t.entity, handle: c.ends[1] },
          });
        return;
      }
      if (!picked) {
        setPicked(t);
        setError("");
        return;
      }
      if ("curve" in picked) return;

      if (
        (relationTool === "horizontal" ||
          relationTool === "vertical" ||
          relationTool === "coincident") &&
        "handle" in picked &&
        "handle" in t
      )
        applyRelation({ kind: relationTool, id: uid(), a: picked, b: t });
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Choose another reference.",
      );
    }
  }
  const sizePick =
    tool === "smart" && picked && "curve" in picked ? picked : null;
  const roundSize = sizePick && circularSize(entities, sizePick);
  useEffect(() => {
    if (calibrating || !sizePick) return;
    function enter(ev: KeyboardEvent) {
      if (
        ev.key !== "Enter" ||
        (ev.target instanceof HTMLElement &&
          ev.target.matches("input,select,button"))
      )
        return;
      ev.preventDefault();
      if (sizePick) chooseTarget(sizePick);
    }
    window.addEventListener("keydown", enter);
    return () => window.removeEventListener("keydown", enter);
  });
  function isFixed(id: string) {
    return relations.some(
      (r) => r.kind === "fix" && "shape" in r && r.a.entity === id,
    );
  }
  function startDrag(ev: React.PointerEvent, e: Entity, handle?: string) {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    ev.preventDefault();
    // Pointer capture prevents native focus transfer from a dimension field.
    ref.current?.focus({ preventScroll: true });
    if (multi || ev.shiftKey || ev.metaKey || ev.ctrlKey) {
      toggleSelected(e.id);
      setActiveId("");
      setHandleId("");
      setError("");
      return;
    }
    select(e.id);
    setHandleId(handle ?? "");
    setActiveId("");
    setPicked(null);
    setSymmetryAxis(null);
    setError("");
    if (e.projection) return;
    if (isFixed(e.id)) {
      setError(
        "This shape is fixed. Choose Unfix shape in the sidebar to edit it.",
      );
      return;
    }
    drag.current = {
      pointer: ev.pointerId,
      entity: e,
      handle,
      start: point(ev),
      screen: [ev.clientX, ev.clientY],
      before: entities,
    };
    ref.current?.setPointerCapture(ev.pointerId);
  }
  function fixedForEdit(entity: string, rules = relations) {
    const lines = rules.flatMap((r) => {
      if (r.kind === "tangent") {
        const pair = circleLinePair(entities, r.a, r.b);
        return pair?.a.entity === entity &&
          "curve" in pair.b &&
          pair.b.entity !== entity
          ? [pair.b.entity]
          : [];
      }
      return (((r.kind === "distance" ||
        r.kind === "circleGap" ||
        (r.kind === "perpendicular" && r.endpoint !== undefined)) &&
        "curve" in r.b) ||
        r.kind === "pointOnLine" ||
        r.kind === "pointOnCurve" ||
        r.kind === "midpoint") &&
        r.a.entity === entity &&
        "entity" in r.b &&
        r.b.entity !== entity
        ? [r.b.entity]
        : [];
    });
    const axes = rules.flatMap((r) =>
      r.kind === "symmetric" &&
      "entity" in r.axis &&
      (r.a.entity === entity || r.b.entity === entity) &&
      r.axis.entity !== entity
        ? [r.axis.entity]
        : [],
    );
    return [...(lines.length ? lines : [entity]), ...axes];
  }
  function edgeAt(ev: React.PointerEvent) {
    if (!pickEdgeEdit) return null;
    // Use the unrounded pointer so grid snapping cannot choose the wrong side.
    const matrix = world.current!.getScreenCTM()!;
    const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(matrix.inverse());
    return pickEdgeEdit([p.x, p.y], 7 / Math.hypot(matrix.a, matrix.b));
  }
  function canvasDown(ev: React.PointerEvent) {
    if (!pickEdgeEdit) return clicked(drawingPick(ev));
    if (ev.button !== 0) return;
    const pick = edgeAt(ev);
    if (!pick || "reason" in pick) {
      setEdgeHover(pick);
      return;
    }
    try {
      const next = applyEdgeEdit(entities, relations, pick, boundary, boxCenter);
      const action = tool === "extend" ? "Extend" : "Trim";
      if (apply(next.entities, next.relations, undefined, action + " " + pick.target.kind)) {
        setEdgeHover(null);
        setEditNotice(next.dropped
          ? "Removed " + next.dropped + (next.dropped === 1 ? " constraint" : " constraints") + " · Undo to restore"
          : "");
      }
    } catch (error) {
      setError((error as Error).message);
    }
  }
  function movePointer(ev: React.PointerEvent) {
    if (pickEdgeEdit) {
      setEdgeHover(edgeAt(ev));
      return;
    }
    if (tool === "moveImage") return;
    const gesture = drag.current;
    if (!gesture) {
      if (tool !== "select" && !relationTool) setHoverPick(drawingPick(ev));
      return;
    }
    const p = point(ev);
    if (
      gesture.pointer !== ev.pointerId ||
      length(minus([ev.clientX, ev.clientY], gesture.screen)) < 2
    )
      return;
    const { entity, handle, start, before } = gesture,
      delta = minus(p, start),
      center: Pt = [entity.x, entity.y];
    const original = handle
      ? sketchGeometry(entity).handles.find((h) => h.id === handle)!.point
      : center;
    const dest = plus(original, delta);
    const moved = handle
      ? dragHandle(entity, handle, dest)
      : { ...entity, x: dest[0], y: dest[1] };
    apply(
      before.map((e) => (e.id === entity.id ? moved : e)),
      relations,
      fixedForEdit(entity.id),
    );
  }
  const pts = sketch.outline.flatMap((l) => [
      [l[0], l[1]],
      [l[2], l[3]],
    ]),
    xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]);
  const left = Math.min(...xs),
    right = Math.max(...xs),
    bottom = Math.min(...ys),
    top = Math.max(...ys);
  const a = Math.min(-5, boxCenter[0], left),
    b = Math.max(5, boxCenter[0], right),
    c = Math.min(-5, boxCenter[1], bottom),
    d = Math.max(5, boxCenter[1], top),
    pad = Math.max(8, Math.max(b - a, d - c) * 0.12);
  const current = entities.find((e) => e.id === selected),
    path = entities.find((e) => e.id === pathId);
  function edit(key: string, value: string | number) {
    apply(
      entities.map((e) => (e.id === selected ? { ...e, [key]: value } : e)),
      relations,
      fixedForEdit(selected),
      key === "text"
        ? "Edit sketch text"
        : "Edit " +
            (current ? vectorName(current).toLowerCase() + " " : "") +
            key,
    );
  }
  function point(event: React.PointerEvent): Pt {
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(
      world.current!.getScreenCTM()!.inverse(),
    );
    const quantize = snap ? Math.round : round;
    const pt: Pt = [
      boxCenter[0] + quantize(p.x - boxCenter[0]),
      boxCenter[1] + quantize(p.y - boxCenter[1]),
    ];
    if (mirrorAxis && (drawTool === "line" || drawTool === "arc")) {
      const axis = mirrorAxis === "vertical" ? 0 : 1;
      const scale = world.current!.getScreenCTM()!;
      if (
        Math.abs(pt[axis] - boxCenter[axis]) * Math.hypot(scale.a, scale.b) <
        4
      )
        pt[axis] = boxCenter[axis];
    }
    return pt;
  }
  function changeTool(t: Tool) {
    setImagePreview(undefined);
    setTool(t);
    setMulti(false);
    if (t === "moveImage" || t === "trim" || t === "extend" || (t !== "select" && selection.length > 1)) select("");
    setEdgeHover(null);
    setEditNotice("");
    setPicked(null);
    setSymmetryAxis(null);
    setActiveId("");
    setHandleId("");
    setClicks([]);
    setHoverPick(null);
    setError("");
    if (t !== "polyline" && t !== "polyarc") setPath("");
  }
  function add(e: Entity, extra: Relation[] = []) {
    const vector = construction ? { ...e, construction: true } : e;
    if (
      !apply(
        [...entities, vector],
        [...relations, ...extra],
        entities.map((x) => x.id),
        "Add " + vectorName(e).toLowerCase(),
      )
    )
      return false;
    select(e.id);
    if (e.kind !== "path") setTool("select");
    setClicks([]);
    setHoverPick(null);
    return true;
  }
  function mirrorNode(entity: string, index: number, pt: Pt): Relation[] {
    if (!mirrorAxis) return [];
    const axis = mirrorAxis === "vertical" ? 0 : 1;
    if (Math.abs(pt[axis] - boxCenter[axis]) > 1e-7) return [];
    return [
      {
        id: uid(),
        kind: "centerline",
        a: { entity, handle: "node" + index },
        b: { axis: mirrorAxis },
      },
    ];
  }
  const activePath = path?.kind === "path" ? path : undefined;
  const activeStart = activePath ? endOf(activePath) : clicks[0]?.point;
  const through = clicks[activePath ? 0 : 1]?.point;
  function drawingPick(event: React.PointerEvent): DrawingPick {
    const p = point(event);
    if (
      !automatic ||
      event.altKey ||
      !world.current ||
      relationTool ||
      tool === "select"
    )
      return { point: p };
    const matrix = world.current.getScreenCTM()!;
    return inferPick({
      tool: drawTool,
      entities,
      point: p,
      tolerance: 7 / Math.hypot(matrix.a, matrix.b),
      start: activeStart,
      startAttach: clicks[0]?.attach,
      path: activePath,
      through,
    });
  }
  const cursor = hoverPick?.point;
  const suggestion = hoverPick && inferenceLabel(hoverPick);
  const previewArc =
    drawTool === "arc" && activeStart && through && cursor
      ? (hoverPick?.arc ?? arcThrough(activeStart, through, cursor))
      : null;
  function clicked(pick: DrawingPick) {
    if (sizePick) {
      chooseTarget(sizePick);
      return;
    }
    if (relationTool || tool === "project") return;
    if (tool === "select") {
      setError("");
      select("");
      setHandleId("");
      setActiveId("");
      return;
    }
    const p = pick.point;
    const id = activePath?.id ?? uid();
    const attach = (input: DrawingPick | undefined, handle: string) =>
      attachment(input, { entity: id, handle });
    if (tool === "text") {
      add(
        { id, kind: "text", x: p[0], y: p[1], size: 8, text: "Text" },
        attach(pick, "center"),
      );
      return;
    }
    const start = activeStart;
    if (!start) {
      setClicks([pick]);
      setHoverPick(null);
      return;
    }
    const dx = p[0] - start[0],
      dy = p[1] - start[1],
      r = Math.hypot(dx, dy),
      angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (r < 0.001) return;
    if (drawTool === "line" || drawTool === "arc") {
      if (drawTool === "arc" && !through) {
        setClicks([...clicks, pick]);
        setHoverPick(null);
        return;
      }
      const seg: Segment | null =
        drawTool === "line"
          ? { kind: "line", length: r, angle, constraint: "angle" }
          : (pick.arc ?? arcThrough(start, through!, p));
      if (!seg) {
        setError("Use three points that form a curve.");
        return;
      }
      const e: Entity = {
        ...activePath,
        ...(!polyline && { standalone: true }),
        id,
        kind: "path",
        x: activePath?.x ?? start[0],
        y: activePath?.y ?? start[1],
        segments: [...(activePath?.segments ?? []), seg],
      };
      const index = e.segments.length;
      const extra = [
        ...attach(pick, "node" + index),
        ...mirrorNode(id, index, p),
        ...inferredEdge(pick, e, entities),
      ];
      if (activePath) {
        if (
          !apply(
            entities.map((x) => (x.id === id ? e : x)),
            [...relations, ...extra],
            entities.filter((x) => x.id !== id).map((x) => x.id),
            "Add " + seg.kind + " segment",
          )
        )
          return;
        setClicks([]);
        setHoverPick(null);
        if (Math.hypot(p[0] - activePath.x, p[1] - activePath.y) < 0.01)
          setPath("");
      } else {
        const added = add(e, [
          ...attach(clicks[0], "node0"),
          ...mirrorNode(id, 0, start),
          ...extra,
        ]);
        if (added && polyline) {
          setTool("polyline");
          setPath(id);
        }
      }
      return;
    }
    if (tool === "rect" || tool === "ellipse") {
      if (Math.abs(dx) < 0.01 || Math.abs(dy) < 0.01) return;
      const corner = dx > 0 ? (dy > 0 ? 0 : 3) : dy > 0 ? 1 : 2;
      add(
        {
          id,
          kind: tool,
          x: (start[0] + p[0]) / 2,
          y: (start[1] + p[1]) / 2,
          width: Math.abs(dx),
          height: Math.abs(dy),
        },
        tool === "rect"
          ? [
              ...attach(clicks[0], "corner" + corner),
              ...attach(pick, "corner" + ((corner + 2) % 4)),
            ]
          : [],
      );
    } else if (tool === "circle") {
      const circle: Entity = {
        id,
        kind: "circle",
        x: start[0],
        y: start[1],
        radius: r,
      };
      add(circle, [
        ...attach(clicks[0], "center"),
        ...inferredEdge(pick, circle, entities),
      ]);
    } else if (tool === "polygon") {
      add(
        {
          id,
          kind: "polygon",
          x: start[0],
          y: start[1],
          radius: r,
          sides: 6,
          angle,
        },
        attach(clicks[0], "center"),
      );
    }
  }
  const fields = (e: Entity) => {
    function driver(curve: number) {
      const rule = relations.find(
        (r) =>
          (r.kind === "radius" ||
            r.kind === "diameter" ||
            r.kind === "lineAngle") &&
          r.a.entity === e.id &&
          r.a.curve === curve,
      );
      if (!rule || !("value" in rule)) return null;
      return (
        <button
          className="dimension-link"
          onClick={() => {
            changeTool("select");
            select("");
            activateRelation(rule.id);
          }}
        >
          <ConstraintIcon kind={rule.kind} size={14} />{" "}
          {relationNames[rule.kind]} {relations.indexOf(rule) + 1} ·{" "}
          {round(rule.value)}
          {rule.kind === "lineAngle" ? "°" : " mm"}
        </button>
      );
    }
    const value = (key: string, topic: Topic, label: string, min?: number, max?: number) =>
      numberField(
        topic,
        label,
        Number(e[key as keyof Entity]),
        (n) => edit(key, key === "sides" ? Math.round(n) : n),
        min,
        max,
      );
    return (
      <>
        {numberField("xPosition", "Anchor X", e.x - boxCenter[0], (n) =>
          edit("x", n + boxCenter[0]),
        )}
        {numberField("yPosition", "Anchor Y", e.y - boxCenter[1], (n) =>
          edit("y", n + boxCenter[1]),
        )}
        {"width" in e && (
          <>
            {value("width", "width", "Width", 0.05)}
            {value("height", "shapeHeight", "Height", 0.05)}
          </>
        )}
        {"radius" in e && (driver(0) ?? value("radius", "shapeRadius", "Radius", 0.05))}
        {e.kind === "polygon" && (
          <>
            {value("sides", "polygon", "Sides", 3, 64)}
            {value("angle", "rotation", "Rotation °")}
          </>
        )}
        {e.kind === "text" && (
          <>
            <Field topic="text" label="Text">
              <input
                value={e.text}
                maxLength={60}
                onChange={(ev) => edit("text", ev.target.value)}
              />
            </Field>
            <FontField
              label="Text font"
              value={e.font}
              onChange={(font) => edit("font", font)}
            />
            {value("size", "fontSize", "Font size", 0.5)}
            <Field topic="align" label="Alignment">
              <select
                aria-label="Text alignment"
                value={e.align ?? "left"}
                onChange={(ev) => edit("align", ev.target.value)}
              >
                {textAlignments.map((align) => (
                  <option key={align} value={align}>
                    {align[0].toUpperCase() + align.slice(1)}
                  </option>
                ))}
              </select>
            </Field>
          </>
        )}
        {e.kind === "path" &&
          e.segments.map((seg, i) => {
            const set = (key: string, val: number | string) => {
              const copy = clone(e);
              Object.assign(copy.segments[i], { [key]: val });
              apply(
                entities.map((x) => (x.id === e.id ? copy : x)),
                relations,
                e.id,
                "Edit " + seg.kind + " " + key,
              );
            };
            return (
              <div className="segment" key={i}>
                {!isStandalone(e) && (
                  <b>{seg.kind === "line" ? "Line" : "Arc"} {i + 1}</b>
                )}
                {seg.kind === "line" ? (
                  <>
                    {numberField(
                      "lineLength",
                      "Length",
                      seg.length,
                      (n) => set("length", n),
                      0.01,
                    )}
                    <Field topic="direction" label="Direction">
                      <select
                        value={seg.constraint}
                        onChange={(ev) => set("constraint", ev.target.value)}
                      >
                        <option value="angle">By angle</option>
                        <option value="horizontal">Horizontal</option>
                        <option value="vertical">Vertical</option>
                      </select>
                    </Field>
                  </>
                ) : (
                  <>
                    {driver(i) ??
                      numberField(
                        "shapeRadius",
                        "Arc radius",
                        seg.radius,
                        (n) => set("radius", n),
                        0.01,
                      )}
                    {numberField(
                      "arcSweep",
                      "Sweep °",
                      seg.sweep,
                      (n) => {
                        if (Math.abs(n) > 0.01) set("sweep", n);
                      },
                      -359.9,
                      359.9,
                    )}
                  </>
                )}
                {(seg.kind === "arc" || seg.constraint === "angle") &&
                  ((seg.kind === "line" ? driver(i) : null) ??
                    numberField(
                      seg.kind === "arc" ? "startAngle" : "lineAngle",
                      seg.kind === "arc" ? "Start angle °" : "Angle °",
                      seg.angle,
                      (n) => set("angle", n),
                    ))}
              </div>
            );
          })}
      </>
    );
  };
  function curvePointHint(target: string) {
    if (!picked) return "Choose a sketch point and " + target + " in either order.";
    return "handle" in picked
      ? "Click " + target + " to place the point."
      : "Choose the sketch point to constrain.";
  }
  const editHint = edgeHover && "reason" in edgeHover ? edgeHover.reason : editNotice;
  const hints: Record<Tool, string> = {
    moveImage: "Drag the image to position it. Choose Done to resume sketching.",
    trim: editHint || "Click the red section to trim. Esc to finish.",
    extend: editHint || "Click near a line or arc end to extend it. Esc to finish.",
    project:
      "Click a straight or circular face edge to create a linked construction guide.",
    select: multi
      ? "Click shapes to add or remove them from the selection."
      : "Drag a shape or handle to edit. Shift-click to select several shapes.",
    xPosition: "Choose a point to dimension from the vertical module centerline.",
    yPosition:
      "Choose a point to dimension from the horizontal module centerline.",
    gap: picked
      ? "Choose an edge parallel to the first."
      : "Choose two parallel edges.",
    circleGap:
      "Choose a circle or arc and a straight sketch or face edge in either order.",
    distance: picked
      ? "Choose another point or face boundary."
      : "Choose two points, or a point and a face boundary.",
    smart: roundSize
      ? `Choose a straight edge for the gap, or click the canvas for ${roundSize}.`
      : sizePick
        ? "Click the canvas for length, or choose a line, circle, arc or point."
        : picked && "edge" in picked && picked.type === "LINE"
          ? "Choose a circle, arc or point."
          : picked
            ? "Choose another point or a straight edge."
            : "Choose a circle, arc, ellipse, straight edge, point or face boundary.",
    fix: "Click a handle to pin it or a shape to lock it. Click again with Fix to release.",
    equal: picked
      ? "Choose another edge of the same type."
      : "Choose two lines, circles or arcs, or two ellipses.",
    midpoint: picked
      ? "handle" in picked
        ? "Choose a line or arc."
        : "Choose the point to center."
      : "Choose a point and a line or arc.",
    pointOnArc: curvePointHint("an arc"),
    pointOnCircle: curvePointHint("a circle’s rim"),
    pointOnEllipse: curvePointHint("an ellipse’s rim"),
    concentric: picked
      ? "Choose the curve to center on the first."
      : "Choose two circles, arcs or ellipses.",
    collinear: picked
      ? "Choose another edge to lie on the same line."
      : "Choose two straight edges.",
    symmetric: !symmetryAxis
      ? "Choose a module centerline or a straight edge as the symmetry axis."
      : !picked
        ? "Choose the first of two points or edges."
        : "Choose its symmetric partner.",
    radius: "Choose a circle or arc. Edit the radius in the sidebar.",
    diameter: "Choose a circle or arc. Edit the diameter in the sidebar.",
    lineAngle:
      "Choose a straight edge to set its angle from the positive X axis.",
    angle: picked
      ? "Choose the second straight edge."
      : "Choose two straight edges to set the angle between them.",
    pointOnLine: picked
      ? "handle" in picked
        ? "Choose the straight edge for this point."
        : "Choose a sketch point or circle center to place on the line."
      : "Choose a sketch point or circle center and a straight edge.",
    centerline: picked
      ? "axis" in picked
        ? "Choose a point to place on this centerline."
        : "Choose the horizontal or vertical module centerline."
      : "Choose a sketch point and a module centerline.",
    horizontal: picked
      ? "Choose the point to align horizontally."
      : "Choose a straight edge or two points at the same height.",
    vertical: picked
      ? "Choose the point to align vertically."
      : "Choose a straight edge or two points on a vertical line.",
    parallel: picked
      ? "Choose the edge to make parallel to the first."
      : "Choose the first of two straight edges.",
    perpendicular:
      "Choose two lines, or click an arc near its endpoint and a line for a 90° join.",
    coincident: picked
      ? "Choose the point to join."
      : "Choose two points to join.",
    tangent:
      "Choose two edges for tangency. Circles and arcs can also touch a straight face edge.",
    rect: "Click two opposite corners.",
    ellipse: "Click the corners of the ellipse bounds.",
    circle: "Click the center, then a point on the circle.",
    polygon: "Click the center, then a vertex.",
    line: activeStart ? "Click the endpoint of the line." : "Click the start and end of one line.",
    polyline: mirrorAxis
      ? "Start and end on the mirror centerline to draw a half-outline."
      : "Click points to draw connected lines.",
    polyarc: addingArc
      ? "Click a point on the curve, then the end."
      : "Click points to draw connected lines.",
    arc: through ? "Click the endpoint of the arc." : activeStart
      ? "Click a point on the curve."
      : "Click the start, a point on the arc, and the end.",
    text: "Click to place the text baseline.",
  };
  const drawing = (
    <>
      <div className="constraint-strip">
        <output
          aria-label="Sketch degrees of freedom"
          title="Independent movements remaining in the last valid sketch"
        >
          {!entities.length
            ? "Empty sketch"
            : conflicts.size
              ? "Conflict · " + freedom.dof + " DOF"
              : freedom.dof === 0
                ? "Fully constrained · 0 DOF"
                : freedom.dof +
                  (freedom.dof === 1
                    ? " degree of freedom"
                    : " degrees of freedom")}
        </output>
        {!editingGenerator && freedom.redundant.size > 0 && (
          <button
            className="redundancy-link"
            title="Review constraints that remove no additional freedom at this position"
            onClick={() => {
              const ids = [...freedom.redundant];
              inspectRelation(ids[(ids.indexOf(activeId) + 1) % ids.length]);
            }}
          >
            {freedom.redundant.size} possibly redundant
          </button>
        )}
        <div className="constraint-key">
          <span className="free">Free</span>
          <span className="constrained">Fully constrained</span>
          <span className="conflict">Conflict</span>
        </div>
        {!editingGenerator && (
          <div
            className="panel-switch"
            role="group"
            aria-label="Sketch side panel"
          >
            <button
              aria-pressed={!detailsOpen}
              onClick={() => setDetailsOpen(false)}
            >
              Constraints
            </button>
            <button
              aria-pressed={detailsOpen}
              onClick={() => setDetailsOpen(true)}
            >
              Details
            </button>
          </div>
        )}
        <HistoryControls history={history} onRestore={restore} />
      </div>
      <div
        className={
          "sketch-layout" +
          (editingGenerator
            ? " generator-layout"
            : detailsOpen
              ? " show-details"
              : " show-constraints")
        }
      >
        {!editingGenerator && (
          <ConstraintPanel
            active={tool === "smart" ? "smart" : relationTool}
            hints={hints}
            choose={changeTool}
            canComplete={freedom.dof > 0}
            complete={fullyConstrain}
            selectionSize={batchSize}
            actions={batchSize > 1 ? groupActions(group, relations) : []}
            constrain={constrainGroup}
            clear={clearGroup}
          />
        )}
        <div className="sketch-main">
          {!editingGenerator && tool !== "project" && (
            <div className="draw-tools">
              {tools.map(([key, label, Icon]) => (
                <button
                  key={key}
                  className={tool === key || (key === "polyline" && polyline) ? "chosen" : ""}
                  title={label}
                  aria-label={label}
                  onClick={() => changeTool(key)}
                >
                  <Icon size={17} />
                </button>
              ))}
              <button
                aria-label="Multi-select"
                title="Multi-select · Shift-click or select all with Ctrl / ⌘ A"
                aria-pressed={multi}
                className={multi ? "chosen" : ""}
                onClick={() => {
                  changeTool("select");
                  setMulti(!multi);
                }}
              >
                <ListChecks size={17} />
              </button>
              <i className="tool-divider" />
              <button
                aria-label="Draw construction geometry"
                aria-pressed={construction}
                className={construction ? "chosen" : ""}
                title="Draw construction geometry"
                onClick={() => {
                  setConstruction(!construction);
                  setClicks([]);
                  setPath("");
                  setHoverPick(null);
                }}
              >
                <DraftingCompass size={17} />
              </button>
              <button
                className="parameters-button"
                title="Named variables and dimension formulas"
                onClick={() => setParameterTarget("")}
              >
                <span aria-hidden="true">ƒx</span> Parameters
              </button>
              <select
                aria-label="Create linked geometry"
                value=""
                onChange={(ev) => {
                  const kind = ev.target.value as
                    | SketchGenerator["kind"]
                    | "project";
                  if (kind === "project") changeTool("project");
                  else if (!group.length) {
                    changeTool("select");
                    setError("Select one or more sketch vectors first.");
                  } else editGenerator(newGenerator(kind, group));
                }}
              >
                <option value="" disabled>
                  Create…
                </option>
                <option value="offset">Offset</option>
                <option value="linear">Linear pattern</option>
                <option value="circular">Circular pattern</option>
                <option value="project">Project edge</option>
              </select>
            </div>
          )}
          <svg
            onPointerDownCapture={
              editingGenerator ? (ev) => ev.stopPropagation() : undefined
            }
            ref={ref}
            className="drawing"
            tabIndex={-1}
            viewBox={`${a - pad} ${-d - pad} ${b - a + pad * 2} ${d - c + pad * 2}`}
            onPointerMove={movePointer}
            onPointerUp={releaseDrag}
            onPointerCancel={releaseDrag}
            onLostPointerCapture={releaseDrag}
            onPointerDown={tool === "moveImage" ? undefined : canvasDown}
            onPointerLeave={() => {
              setHoverPick(null);
              setEdgeHover(null);
            }}
          >
            <defs>
              {joined.size > 0 && (
                <mask
                  id="mirror-guide-mask"
                  maskUnits="userSpaceOnUse"
                  x={a - pad}
                  y={c - pad}
                  width={b - a + 2 * pad}
                  height={d - c + 2 * pad}
                >
                  <rect
                    x={a - pad}
                    y={c - pad}
                    width={b - a + 2 * pad}
                    height={d - c + 2 * pad}
                    fill="white"
                  />
                  {Array.from(joined.keys(), (id) => (
                    <use key={id} href={"#outline-" + id} fill="black" />
                  ))}
                </mask>
              )}
              <pattern
                id="dots"
                x={boxCenter[0]}
                y={-boxCenter[1]}
                width="5"
                height="5"
                patternUnits="userSpaceOnUse"
              >
                <circle cx="0" cy="0" r=".22" fill="#aaa99a" />
              </pattern>
            </defs>
            {displayedImage && (
              <ImageUnderlay image={displayedImage} opacity={imageOpacity} />
            )}
            <rect
              x="-10000"
              y="-10000"
              width="20000"
              height="20000"
              fill="url(#dots)"
            />
            <g ref={world} transform="scale(1 -1)">
              <path
                d={sketch.outline
                  .map((l) => `M${l[0]} ${l[1]}L${l[2]} ${l[3]}`)
                  .join("")}
                stroke="#616c5c"
                strokeWidth=".5"
                fill="none"
              />
              {mirrorAxis && (
                <g transform={mirrorTransform} className="mirror-copy">
                  {expanded.all
                    .filter((e) => !joined.has(e.id))
                    .map((e) => (
                      <use key={e.id} href={"#vector-" + e.id} />
                    ))}
                </g>
              )}
              <g fill="var(--free)" fillOpacity={0.12} pointerEvents="none">
                {loops.map((edges, i) => <path key={i} d={outlinePath(edges)} />)}
              </g>
              <g id="sketch-vectors">
                {expanded.all.map((e) => {
                  const generator = copies.get(e.id);
                  return (
                    <g
                      key={e.id}
                      id={"vector-" + e.id}
                      className={
                        "vector " +
                        (e.projection
                          ? "projected"
                          : generator
                            ? "generated"
                            : status(e.id)) +
                        (selection.includes(e.id) ? " selected" : "") +
                        (e.construction || !canFormProfile(e) ? " construction" : "")
                      }
                      onPointerDown={(ev) => {
                        if (generator) {
                          if (tool === "select") {
                            ev.stopPropagation();
                            editGenerator(generator);
                          }
                          return;
                        }
                        if (tool === "fix") {
                          ev.stopPropagation();
                          toggleFix(e);
                        } else if (tool === "select") {
                          startDrag(ev, e);
                        }
                      }}
                    >
                      {joined.has(e.id) ? (
                        <path
                          id={"outline-" + e.id}
                          d={outlinePath(joined.get(e.id)!.edges)}
                        />
                      ) : (
                        glyph(e)
                      )}
                    </g>
                  );
                })}
              </g>
              <SketchOverlay
                world={world}
                boxCenter={boxCenter}
                mirrorAxis={mirrorAxis}
                joined={joined}
                centerlines={{
                  horizontal: `M${a - pad} ${boxCenter[1]}H${b + pad}`,
                  vertical: `M${boxCenter[0]} ${c - pad}V${d + pad}`,
                }}
                entities={entities}
                boundary={boundary}
                relations={relations}
                mode={
                  editingGenerator
                    ? null
                    : (relationTool ??
                      (tool === "select" || tool === "project" ? tool : null))
                }
                selected={selected}
                picked={picked}
                symmetryAxis={symmetryAxis}
                activeId={activeId}
                handleId={handleId}
                smart={tool === "smart"}
                showIcons={showIcons}
                conflicts={conflicts}
                redundant={freedom.redundant}
                onTarget={chooseTarget}
                onPointDrag={startDrag}
                onRelation={inspectRelation}
              />
              {pickEdgeEdit && edgeHover && "preview" in edgeHover && (
                <g id={tool + "-preview"} pointerEvents="none">
                  {glyph(edgeHover.preview)}
                  {mirrorAxis && <g transform={mirrorTransform}>{glyph(edgeHover.preview)}</g>}
                </g>
              )}
              {suggestion && cursor && (
                <circle
                  cx={cursor[0]}
                  cy={cursor[1]}
                  r={1.3}
                  stroke="#b04613"
                  fill="#ffdb9d"
                  pointerEvents="none"
                  strokeWidth="2"
                  vectorEffect="non-scaling-stroke"
                />
              )}
              {activeStart && cursor && (
                <g
                  id="sketch-preview"
                  pointerEvents="none"
                  stroke="#d56d36"
                  fill="none"
                  strokeWidth=".4"
                  strokeDasharray="1 1"
                >
                  {tool === "rect" ? (
                    <rect
                      x={Math.min(cursor[0], activeStart[0])}
                      y={Math.min(cursor[1], activeStart[1])}
                      width={Math.abs(cursor[0] - activeStart[0])}
                      height={Math.abs(cursor[1] - activeStart[1])}
                    />
                  ) : tool === "ellipse" ? (
                    <ellipse
                      cx={(activeStart[0] + cursor[0]) / 2}
                      cy={(activeStart[1] + cursor[1]) / 2}
                      rx={Math.abs(cursor[0] - activeStart[0]) / 2}
                      ry={Math.abs(cursor[1] - activeStart[1]) / 2}
                    />
                  ) : previewArc?.kind === "arc" ? (
                    <path
                      d={`M${activeStart} A${previewArc.radius} ${previewArc.radius} 0 ${Math.abs(previewArc.sweep) > 180 ? 1 : 0} ${previewArc.sweep > 0 ? 1 : 0} ${cursor}`}
                    />
                  ) : tool === "circle" ? (
                    <circle
                      cx={activeStart[0]}
                      cy={activeStart[1]}
                      r={Math.hypot(
                        cursor[0] - activeStart[0],
                        cursor[1] - activeStart[1],
                      )}
                    />
                  ) : (
                    <path d={`M${activeStart} L${cursor}`} />
                  )}
                </g>
              )}
              {mirrorAxis && activeStart && cursor && (
                <use
                  href="#sketch-preview"
                  transform={mirrorTransform}
                  pointerEvents="none"
                />
              )}
              {tool === "moveImage" && displayedImage && (
                <ImageMoveTarget
                  image={displayedImage}
                  preview={setImagePreview}
                  commit={(next) => change("Move image", { referenceImage: next })}
                />
              )}
            </g>
          </svg>
          <div className="sketch-hint">
            <Crosshair size={14} />
            {editingGenerator ? (
              <span>
                {expanded.error
                  ? "Adjust the settings to preview the geometry."
                  : "Preview · Added vectors " +
                    (expanded.groups.find(
                      (item) => item.generator.id === editingGenerator.id,
                    )?.copies.length ?? 0)}
              </span>
            ) : err || expanded.error ? (
              <>
                <span role="alert">{err || expanded.error}</span>
                {err && <button onClick={() => setError("")}>Dismiss</button>}
              </>
            ) : tool === "select" && group.length > 1 ? (
              <>
                <strong>{group.length} selected</strong>
                <span>Choose a constraint in the side panel.</span>
                <button onClick={clearGroup}>Clear</button>
              </>
            ) : suggestion ? (
              <strong>{suggestion} · Alt to skip</strong>
            ) : (
              <>
                {construction &&
                  !relationTool &&
                  tool !== "moveImage" &&
                  tool !== "select" &&
                  !pickEdgeEdit &&
                  tool !== "project" && <strong>Construction</strong>}
                {tool === "smart" && !picked && (
                  <strong>Smart dimension</strong>
                )}
                {hints[tool]}
              </>
            )}
            {(tool === "moveImage" || pickEdgeEdit) && (
              <button onClick={() => changeTool("select")}>Done</button>
            )}
            {tool === "project" && (
              <button onClick={() => changeTool("select")}>Cancel</button>
            )}
            {sizePick && (
              <button onClick={() => chooseTarget(sizePick)}>
                Set {roundSize ?? "length"}
              </button>
            )}
            {polyline && pathId && (
              <button onClick={() => changeTool(tool === "polyline" ? "polyarc" : "polyline")}>
                {tool === "polyline" ? "Add arc" : "Add line"}
              </button>
            )}
            {pathId && (
              <button
                onClick={() => {
                  setPath("");
                  setClicks([]);
                  setHoverPick(null);
                  setTool("select");
                }}
              >
                Close path
              </button>
            )}
          </div>
        </div>
        <aside
          aria-label="Sketch details"
          className="vectors"
          key={editingGenerator?.id ?? "vectors"}
        >
          {editingGenerator ? (
            <SketchGeneratorPanel
              draft={editingGenerator}
              sources={entities.filter((e) =>
                editingGenerator.sources.includes(e.id),
              )}
              error={expanded.error}
              update={setEditingGenerator}
              cancel={() => setEditingGenerator(null)}
              submit={() => {
                change(
                  (generators.some((g) => g.id === editingGenerator.id)
                    ? "Edit "
                    : "Add ") +
                    generatorNames[editingGenerator.kind].toLowerCase(),
                  { generators: proposed },
                );
                setEditingGenerator(null);
              }}
            />
          ) : (
            <>
              <Field topic="mirror" label="Mirror sketch" className="number-field mirror-field">
                <select
                  value={mirrorAxis ?? ""}
                  onChange={(ev) => {
                    const axis = ev.target.value as Sketch["mirrorAxis"] | "";
                    change(
                      axis
                        ? "Mirror across " + axis + " centerline"
                        : "Disable sketch mirror",
                      {
                        mirrorAxis: axis || undefined,
                      },
                    );
                  }}
                >
                  <option value="">Off</option>
                  <option value="vertical">Vertical centerline</option>
                  <option value="horizontal">Horizontal centerline</option>
                </select>
              </Field>
              {generators.length > 0 && (
                <div className="generator-list">
                  <div className="eyebrow">LINKED GEOMETRY</div>
                  {generators.map((g, i) => (
                    <div key={g.id}>
                      <button onClick={() => editGenerator(g)}>
                        {generatorNames[g.kind]} {i + 1}
                      </button>
                      <button
                        title="Convert copies to independent vectors"
                        aria-label={
                          "Detach " + generatorNames[g.kind] + " " + (i + 1)
                        }
                        disabled={!!expanded.error}
                        onClick={() => removeGenerator(g, true)}
                      >
                        <Unlink size={13} />
                      </button>
                      <button
                        aria-label={
                          "Remove " + generatorNames[g.kind] + " " + (i + 1)
                        }
                        onClick={() => removeGenerator(g, false)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div className="eyebrow">SKETCH VECTORS</div>
              {!entities.length && <p>Draw your first profile on the face.</p>}
              {entities.length > 0 &&
                !hasProfile &&
                (requiresProfile || op !== "none") && (
                  <p>
                    {requiresProfile
                      ? "This feature needs at least one closed profile."
                      : "Join endpoints to close a profile, or choose Sketch only."}
                  </p>
                )}
              {entities.map((e, i) => (
                <div
                  className={
                    "vector-row " +
                    status(e.id) +
                    (selection.includes(e.id) ? " selected" : "")
                  }
                  key={e.id}
                >
                  <button
                    title={
                      {
                        free: "Under-constrained",
                        constrained: "Fully constrained",
                        conflict: "Conflict",
                      }[status(e.id)]
                    }
                    onClick={(ev) => {
                      changeTool("select");
                      if (multi || ev.shiftKey || ev.metaKey || ev.ctrlKey) {
                        toggleSelected(e.id);
                        setMulti(multi);
                      } else select(e.id);
                    }}
                  >
                    {e.projection ? (
                      <Link2 size={13} />
                    ) : isFixed(e.id) ? (
                      <LockKeyhole size={13} aria-label="Fixed" />
                    ) : (
                      <CircleDot size={13} />
                    )}
                    {e.projection ? "Projection" : vectorName(e)} {i + 1}
                  </button>
                  <button
                    aria-label={"Construction geometry " + (i + 1)}
                    aria-pressed={!!expanded.originals[i].construction || !canFormProfile(e)}
                    disabled={
                      !!e.projection ||
                      !canFormProfile(e) ||
                      expanded.originals[i] !== e
                    }
                    title={
                      e.projection
                        ? "Linked construction guide"
                        : expanded.originals[i] !== e
                          ? "The offset provides the active profile"
                          : !canFormProfile(e)
                            ? "A polyline needs another segment to form a profile"
                            : e.construction
                              ? "Use as profile"
                              : "Make construction geometry"
                    }
                    onClick={() => toggleConstruction(e)}
                  >
                    <DraftingCompass size={14} />
                  </button>
                  <button
                    aria-label={"Delete vector " + (i + 1)}
                    title="Delete shape (Delete or Backspace)"
                    onClick={() => deleteShapes([e.id])}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
              {relations.length > 0 && (
                <div className="sketch-relations">
                  <div className="eyebrow">DIMENSIONS & RELATIONS</div>
                  {relations.map((r, i) => {
                    const label = relationLabel(r, i);
                    const kind = constraintKind(r, entities);
                    const refLabel = (t: Target | { entity: string }) => {
                      if ("axis" in t)
                        return (
                          (t.axis === "horizontal"
                            ? "Horizontal"
                            : "Vertical") + " module centerline"
                        );
                      if ("edge" in t) return "Surface edge " + (t.edge + 1);
                      const index = entities.findIndex(
                        (e) => e.id === t.entity,
                      );
                      const kind = entities[index].kind;
                      if (!("curve" in t || "handle" in t))
                        return vectorName(entities[index]) + " " + (index + 1);
                      const part =
                        "handle" in t
                          ? pointLabel(t.handle, kind)
                          : "edge " + (t.curve + 1);
                      return vectorName(entities[index]) + " " + (index + 1) + " · " + part;
                    };
                    return (
                      <div
                        key={r.id}
                        className={
                          "relation-card " +
                          (activeId === r.id ? "active" : "") +
                          (conflicts.has(r.id)
                            ? " conflict"
                            : freedom.redundant.has(r.id)
                              ? " redundant"
                              : "")
                        }
                      >
                        <div className="relation-title">
                          <button onClick={() => inspectRelation(r.id)}>
                            <ConstraintIcon kind={kind} size={15} />
                            <span>{label}</span>
                          </button>
                          {"value" in r && (
                            <button
                              className="formula-button"
                              aria-label={"Formula for " + label}
                              title="Name or link this dimension"
                              onClick={() => setParameterTarget(r.id)}
                            >
                              ƒx
                            </button>
                          )}
                          <button
                            aria-label={"Remove " + label}
                            onClick={() => {
                              if (
                                !apply(
                                  entities,
                                  relations.filter((x) => x.id !== r.id),
                                  undefined,
                                  "Remove " +
                                    relationNames[kind].toLowerCase(),
                                )
                              )
                                return;
                              setActiveId("");
                              setError("");
                            }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                        {freedom.redundant.has(r.id) &&
                          !conflicts.has(r.id) && (
                            <small
                              className="redundancy-note"
                              title="This constraint removes no additional freedom at the current position."
                            >
                              Possibly redundant
                            </small>
                          )}
                        {activeId === r.id && (
                          <small>
                            {relationRefs(r).map(refLabel).join(" ↔ ")}
                          </small>
                        )}
                        {activeId === r.id &&
                          r.kind === "distance" &&
                          "handle" in r.b && (
                            <Field topic="measure" label="Measure">
                              <select
                                value={r.mode ?? "direct"}
                                onChange={(ev) => {
                                  const mode = ev.target.value as DistanceMode;
                                  const [a, b] = dimensionEnds(
                                    entities,
                                    r,
                                    boundary,
                                  );
                                  applyRelation(
                                    {
                                      ...r,
                                      mode,
                                      value: r.expression
                                        ? r.value
                                        : Math.abs(dimensionSpan(a, b, mode)),
                                    },
                                    true,
                                  );
                                }}
                              >
                                {Object.entries(distanceModes).map(
                                  ([mode, label]) => (
                                    <option key={mode} value={mode}>
                                      {label}
                                    </option>
                                  ),
                                )}
                              </select>
                            </Field>
                          )}
                        {"value" in r && r.expression && (
                          <button
                            className="formula-link"
                            title={r.expression}
                            onClick={() => setParameterTarget(r.id)}
                          >
                            <code>{r.expression}</code>
                            <b>
                              {round(r.value)}
                              {r.kind === "angle" || r.kind === "lineAngle"
                                ? "°"
                                : " mm"}
                            </b>
                          </button>
                        )}
                        {"value" in r && r.name && (
                          <small className="dimension-name">{r.name}</small>
                        )}
                        {"value" in r &&
                          !r.expression &&
                          numberField(
                            r.kind === "distance" ? "measure" : r.kind === "radius" ? "shapeRadius" : r.kind,
                            relationNames[r.kind] +
                              " " +
                              (i + 1) +
                              (r.kind === "angle" || r.kind === "lineAngle"
                                ? " (°)"
                                : " (mm)"),
                            r.value,
                            (n) => applyRelation({ ...r, value: n }, true),
                            dimensionBounds(r).min,
                            dimensionBounds(r).max,
                          )}
                      </div>
                    );
                  })}
                </div>
              )}
              {current && (
                <div className="vector-fields">
                  <div className="eyebrow">DIMENSIONS & CONSTRAINTS</div>
                  {current.projection ? (
                    <button
                      className="unfix"
                      onClick={() => {
                        change("Unlink projected edge", {
                          entities: entities.map((e) =>
                            e === current ? { ...e, projection: undefined } : e,
                          ),
                        });
                        setError("");
                      }}
                    >
                      Unlink projected edge
                    </button>
                  ) : isFixed(current.id) ? (
                    <button
                      className="unfix"
                      onClick={() => toggleFix(current)}
                    >
                      Unfix shape
                    </button>
                  ) : (
                    fields(current)
                  )}
                </div>
              )}
            </>
          )}
        </aside>
      </div>
    </>
  );
  return (
    <section className="sketch-editor" aria-label="Sketch editor">
      {calibrating && referenceImage ? (
        <ImageCalibration
          image={referenceImage}
          apply={(scaled) => {
            change("Calibrate reference image", { referenceImage: scaled });
            setCalibrating(false);
          }}
          cancel={() => setCalibrating(false)}
        />
      ) : drawing}
      {optionsContainer &&
        createPortal(
          <fieldset disabled={calibrating}>
            <Field topic="icons" label="Constraint icons" className="sketch-check">
              <input
                type="checkbox"
                checked={showIcons}
                onChange={(ev) => setShowIcons(ev.target.checked)}
              />
            </Field>
            <Field topic="auto" label="Auto constraints" className="sketch-check">
              <input
                type="checkbox"
                checked={automatic}
                onChange={(ev) => {
                  setAutomatic(ev.target.checked);
                  setHoverPick(null);
                }}
              />
            </Field>
            <Field topic="snap" label="Snap 1 mm" className="sketch-check">
              <input
                type="checkbox"
                checked={snap}
                onChange={(e) =>
                  change(
                    e.target.checked ? "Enable snapping" : "Disable snapping",
                    { snap: e.target.checked },
                  )
                }
              />
            </Field>
            <SketchImageControls
              image={displayedImage}
              face={
                right > left && top > bottom
                  ? { left, right, bottom, top }
                  : { left: a, right: b, bottom: c, top: d }
              }
              loading={imageLoading}
              setLoading={setImageLoading}
              preview={imageOpacity}
              setPreview={setImageOpacity}
              moving={tool === "moveImage"}
              toggleMove={editingGenerator ? undefined : () =>
                changeTool(tool === "moveImage" ? "select" : "moveImage")
              }
              calibrate={() => {
                if (tool === "moveImage") changeTool("select");
                setCalibrating(true);
              }}
              change={(label, next) => {
                if (tool === "moveImage" && next?.source !== referenceImage?.source)
                  changeTool("select");
                change(label, { referenceImage: next });
              }}
            />
            {!editing && (
              <>
                <Field topic="operation" label="Operation">
                  <select
                    aria-label="Sketch feature"
                    value={op}
                    onChange={(e) =>
                      change("Change sketch feature", {
                        op: e.target.value as typeof op,
                      })
                    }
                  >
                    <option value="cut">Pocket cut</option>
                    <option value="extrude">Extrude</option>
                    <option value="none">Sketch only</option>
                  </select>
                </Field>
                {op !== "none" && <PocketFields operation={op} value={draft.pocket}
                  onChange={(pocket, label) => change(label, { pocket })}
                  depth={depth} maxDepth={500}
                  onDepth={n => change("Depth · " + n + " mm", { depth: n })} />}
              </>
            )}
            <div className="sketch-actions">
              <button
                className="secondary"
                title="Close without saving changes"
                onClick={onClose}
              >
                Close sketch
              </button>
              <button
                className="action"
                disabled={
                  !!editingGenerator ||
                  !!expanded.error ||
                  imageLoading ||
                  (!entities.length && !referenceImage) ||
                  ((op !== "none" || requiresProfile) && !hasProfile) ||
                  entities.some((e) => e.kind === "text" && !e.text.trim())
                }
                onClick={() => {
                  const revisions = history.entries
                    .slice(1, history.index + 1)
                    .flatMap(({ label, value }, i) => {
                      const previous = history.entries[i].value;
                      if (
                        previous.entities === value.entities &&
                        previous.referenceImage === value.referenceImage &&
                        previous.relations === value.relations &&
                        previous.variables === value.variables &&
                        previous.generators === value.generators &&
                        previous.mirrorAxis === value.mirrorAxis
                      )
                        return [];
                      return [
                        {
                          label,
                          value: {
                            ...sketch,
                            boundary,
                            entities: value.entities,
                            referenceImage: value.referenceImage,
                            mirrorAxis: value.mirrorAxis,
                            relations: value.relations,
                            variables: value.variables,
                            generators: value.generators,
                          },
                        },
                      ];
                    });
                  onSave(
                    {
                      ...sketch,
                      entities,
                      referenceImage,
                      relations,
                      variables,
                      generators,
                      boundary,
                      mirrorAxis,
                    },
                    op,
                    depth,
                    revisions,
                    op === "cut" ? draft.pocket : undefined,
                  );
                }}
              >
                <Check size={16} />
                {editing || op === "none" ? "Save sketch" : "Apply feature"}
              </button>
            </div>
          </fieldset>,
          optionsContainer,
        )}
      {parameterTarget !== null && (
        <SketchParametersDialog
          params={params}
          mode={mode}
          variables={variables}
          relations={relations}
          label={relationLabel}
          target={parameterTarget}
          error={err}
          onClose={() => {
            setParameterTarget(null);
            setError("");
          }}
          onApply={(vars, rules) => {
            if (
              apply(entities, rules, undefined, "Edit sketch parameters", vars)
            )
              setParameterTarget(null);
          }}
        />
      )}
    </section>
  );
}
