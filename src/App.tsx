import { Field, Help, HelpProvider } from "./help/Field";
import { useFinishPreview } from "./useFinishPreview";
import { findFinishEdge, finishEdges, toggleEdges, type Chain } from "./finishEdges";
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Check,
  CircleHelp,
  CornerDownRight,
  DraftingCompass,
  Layers3,
  Minus,
  Move,
  Plus,
  Ruler,
  Square,
  X,
} from "lucide-react";
import type { LayoutContext } from "./layoutObjects";
import { outside, moveBlocker, type Instance } from "./layoutPlacement";
import { previewPlacement, recordMove } from "./layoutEditHistory";
import { Viewport, type Pick, type Selection } from "./Viewport";
import { PartControls, PartsOverview, StockFields } from "./PartControls";
import { ImportedFields, useReference } from "./ImportedFields";
import { processParts } from "./importParts";
import { mainBody, recordBodyChanges } from "./modelParts";
import { stockNames } from "./partStock";
import { directDimensions, type DirectDimension, type EditableStep } from "./directDimensions";
import { EdgePanel, FinishSizeField, ModelTools, tools, patternSources, newPattern, SolidFields, SectionPanel, MeasurePanel, ParameterPanel, type Panel, type Tool } from "./ModelTools";
import { evaluateTable } from "./modelParameters";
import type { Probe, Section } from "./modelInspection";
import { usesSketch } from "./featureActions";
import { HistoryControls } from "./HistoryControls";
import {
  type ChangeHistory,
  type Revision,
  startHistory,
  recordChanges,
  restoreRevision,
  historyShortcut,
  deleteShortcut,
} from "./history";
import { newModel, type Model } from "./projectStorage";
import { MainNavigation, type StartView } from "./Brand";
import { ModuleButtons } from "./ModuleButtons";
import { ExportMenu, formatName, type ExportFormat } from "./ExportMenu";
import { downloadModel } from "./modelFile";
import { ModelControls, useModelMetadata } from "./ModelControls";
import { numberField } from "./numberField";
import { PocketFields } from "./PocketFields";
import { WallEditor } from "./WallEditor";
import { SideFields } from "./SideFields";
import { noOffset } from "./gridFeatures";
import { activeFloor } from "./gridHardware";
import { BoxFeatureEditor, FootHoleFields } from "./BoxFeatureEditor";
import { boxFeatureList, boxEditorParams, boxId, editPartition, isWallSide, boxSettingsSnapshot, shareWallThickness } from "./boxFeatures";
import { featureChange, type FeatureAction } from "./featureActions";
import { GridFeatureEditor, MinimalFilamentToggle } from "./GridFeatureEditor";
import { FeatureMenu, type MenuAnchor } from "./FeatureMenu";
import { featureRegion, sketchPreviewLines } from "./featureView";
import { FeatureDetails } from "./FeatureDetails";
import { inspectFeatures, previewThrough } from "./featureInspection";
import { FeatureTimeline, timelineItems, type TimelineItem } from "./FeatureTimeline";
import { boxInterior, minWallThickness, seatInset, wallWidth, nextPartitionPosition, partitionOverlap } from "./wallFeatures";
import {
  clearanceRange, defaultInsertAngle, defaultInsertColor, defaultInsertHeight,
  insertAngleRange, insertClearance, insertHeightRange,
} from "./removableLabel";
import { LabelSlots } from "./LabelSlots";
import { FontField } from "./FontField";
import { moduleCenterInSketch } from "./sketchParameters";
import {
  initialProject,
  hasSketchProfile,
  defaultBottomRecess,
  defaultLettering,
  defaultInlayColor,
  defaultTabColor,
  defaultTopEdgeColor,
  defaultPartition,
  textAlignments,
  textMaterial,
  maxSurfaceOffset,
  modelSize,
  footprintLabel,
  round,
  stepsFor, withSteps, dot, stepName,
  titles,
  uid,
  type DisplayMesh,
  type EdgeRef,
  type Finish,
  type BottomRecess,
  type LabelLettering,
  type Mode,
  type ModelMesh,
  type Operation,
  type PocketSettings,
  type Params,
  type Project,
  type Sketch,
  type Step,
} from "./model";

const SketchEditor = lazy(async () => ({
  default: (await import("./SketchEditor")).SketchEditor,
}));

const repository = "alfnielsen/gridfinity-gridform";

function RepoBadge() {
  const [stars, setStars] = useState<number | "private">();

  useEffect(() => {
    const controller = new AbortController();
    fetch(`https://api.github.com/repos/${repository}`, {
      signal: controller.signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
    })
      .then(async response => {
        if (response.status === 404) return setStars("private");
        if (!response.ok) return;
        const { stargazers_count: count } = await response.json();
        if (Number.isSafeInteger(count) && count >= 0) setStars(count);
      })
      .catch(() => { /* Leave the count unavailable when offline. */ });
    return () => controller.abort();
  }, []);

  return (
    <a
      href={`https://github.com/${repository}`}
      target="_blank"
      rel="noopener noreferrer"
      title="View Gridform on GitHub (opens in a new tab)"
    >
      {stars === "private" ? (
        <img src="./github-repo.svg" alt="GitHub Repo" width="85" height="20" />
      ) : (
        <>
          <img className="repo-label" src="./github-repo.svg" alt="GitHub Repo" width="54" height="20" />
          <span className="repo-stars">★ {stars?.toLocaleString() ?? "–"}</span>
        </>
      )}
    </a>
  );
}

function Counter({
  label,
  value,
  mm,
  min = 1,
  max = 12,
  onChange,
}: {
  label: string;
  value: number;
  mm?: number;
  min?: number;
  max?: number;
  onChange: (v: number) => void;
}) {
  const update = (v: number) =>
    onChange(Math.max(min, Math.min(max, Math.round(v))));
  return (
    <div className="counter">
      <span>
        <span>{label} <Help topic={label === "Columns" ? "columns" : label === "Rows" ? "rows" : "units"} /></span>
        {mm !== undefined && <small>{mm} mm</small>}
      </span>
      <div>
        <button
          aria-label={"Decrease " + label}
          disabled={value <= min}
          onClick={() => update(value - 1)}
        >
          <Minus size={13} />
        </button>
        <input
          aria-label={label}
          type="number"
          key={value}
          min={min}
          max={max}
          defaultValue={value}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          onBlur={(e) => {
            if (Number.isFinite(e.target.valueAsNumber))
              update(e.target.valueAsNumber);
            e.target.value = String(
              Math.max(
                min,
                Math.min(max, Math.round(e.target.valueAsNumber || value)),
              ),
            );
          }}
        />
        <button
          disabled={value >= max}
          aria-label={"Increase " + label}
          onClick={() => update(value + 1)}
        >
          <Plus size={13} />
        </button>
      </div>
    </div>
  );
}
const settingNames: Record<keyof Params, string> = {
  gridFeatures: "Grid features",
  boxFeatures: "Box features",
  baseName: "Base name",
  cols: "Columns",
  rows: "Rows",
  units: "Height units",
  wallThickness: "Standard wall thickness",
  offsets: "Outer offset",
  linkedOffsets: "Link offsets",
  fill: "Offset fill",
  magnets: "Magnet pockets",
  magnetCount: "Magnet pockets per foot",
  magnetPitch: "Magnet pocket pitch",
  magnetDiameter: "Magnet pocket diameter",
  magnetDepth: "Magnet pocket depth",
  screws: "Screw holes",
  screwCount: "Screw holes per foot",
  screwDiameter: "Screw hole diameter",
  screwDepth: "Screw hole depth",
  screwPitch: "Screw hole pitch",
  label: "Label tab",
  labelStyle: "Label style",
  labelSlotWidth: "Slot width",
  additionalLabels: "Additional labels",
  labelAngle: "Face angle",
  labelHeight: "Face height",
  labelClearance: "Slot clearance",
  hideLabelInsert: "Insert visibility",
  tabWidth: "Tab width",
  centerRib: "Center rib",
  sideRibs: "Side wall ribs",
  supportColor: "Support color",
  lettering: "Label lettering",
  colorTab: "Label tab color",
  transparentTab: "Transparent label tab",
  colorTopEdge: "Top edge color",
  tabColor: "Tab color",
  topEdgeColor: "Top edge color",
  scoop: "Finger scoop",
  partition: "Partition",
  bottomRecess: "Bottom recess",
  walls: "Box walls",
  topEdge: "Top edge",
  surfaceOffset: "Surface offset",
};
type AppProps = {
  layoutEdit?: {
    context: LayoutContext;
    inPlace: boolean;
    toggle: () => void;
    cancel: () => void;
    apply: (items: Instance[], mesh: ModelMesh) => void;
  };
  onLayout: (current: Model) => void;
  model: Model;
  onNavigate: (view: StartView) => void;
  onOpen: (model: Model) => void;
};

export function App(props: AppProps) {
  const [history, setHistory] = useState(props.model.history);
  const project = history.entries[history.index].value;
  const metadata = useModelMetadata(props.model, project);
  // null shows the layout, the empty ID selects the original main body.
  const [selection, select] = useState<string | null>(project.parts?.length ? null : "");
  const selected = project.parts?.length && (selection === null || project.parts.some(p => p.id === selection))
    ? selection : "";
  // Reset the camera, CAD worker and feature drafts when moving between solids.
  return <BodyEditor key={JSON.stringify(selected)} {...props} history={history} setHistory={setHistory}
    metadata={metadata} selectedPart={selected} selectPart={select} />;
}

function BodyEditor({ model, onOpen, onNavigate, onLayout, layoutEdit, history, setHistory, metadata, selectedPart, selectPart }: AppProps & {
  history: Model["history"];
  setHistory: React.Dispatch<React.SetStateAction<Model["history"]>>;
  metadata: ReturnType<typeof useModelMetadata>;
  selectedPart: string | null;
  selectPart: (id: string | null) => void;
}) {
  const project = history.entries[history.index].value;
  const part = project.parts?.find(p => p.id === selectedPart);
  const overview = selectedPart === null;
  const revision: Project = part?.body ?? project;
  function commit(changes: Revision<Project>[]) {
    setHistory(h => recordBodyChanges(h, selectedPart ?? "", changes));
  }
  const [moving, setMoving] = useState(false);
  const [through, setThrough] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuAnchor | null>(null);
  const [view, setView] = useState<{ id: string; isolated: boolean } | null>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  const [selection, setSelection] = useState("base");
  const [collapsed, setCollapsed] = useState(false);
  const [sketchOptions, setSketchOptions] = useState<HTMLDivElement | null>(null);
  // Only validated releases enter history and local storage.
  const [direct, setDirect] = useState<(Revision<Project> & {
    step?: EditableStep; n: number; commit: boolean;
  }) | null>(null);
  const [tableError,setTableError]=useState("");
  const [panel,setPanel]=useState<Panel|null>(null);
  const [probes,setProbes]=useState<Probe[]>([]);
  const [section,setSection]=useState<Section|null>(null);
  const raw=direct?.value ?? revision;
  const linked=useMemo(()=>{
    const rows=raw.parameters?.[raw.mode];
    if(!rows?.length)return {doc:raw,error:""};
    try{return {doc:evaluateTable(raw,rows).doc,error:""}}
    catch(e){return {doc:raw,error:(e as Error).message}}
  },[raw]);
  const doc=linked.doc,
    mode = doc.mode,
    preset = doc.presets[mode];
  const operations=stepsFor(doc);
  const rolled = useMemo(() => previewThrough(doc, through), [doc, through]);
  const rolling = rolled !== doc;
  const boxFeature = mode === "grid"
    ? undefined
    : boxFeatureList(preset, mode).find((f) => boxId(f) === selection);
  const p = mode === "grid" ? preset : boxEditorParams(preset, mode, boxFeature);
  const [mesh, setMesh] = useState<ModelMesh | null>(null),
    [built, setBuilt] = useState<Project | null>(null),
    [error, setError] = useState(""),
    [help, setHelp] = useState(false);
  const [pick, setPick] = useState<Pick>(null),
    [chain, setChain] = useState<Chain>("off"),
    [appliedPreview, setAppliedPreview] = useState<DisplayMesh>(),
    [finishWorker, setFinishWorker] = useState<Worker | null>(null),
    [finishInput, setFinishInput] = useState<string | null>(null),
    [dragSize, setDragSize] = useState<number | null>(null),
    [edgeDraft, setEdgeDraft] = useState<EdgeRef[] | null>(null),
    [sketch, setSketch] = useState<Sketch | null>(null),
    [featureHistory, setFeatureHistory] = useState<ChangeHistory<
      EditableStep
    > | null>(null);
  const feature = direct?.step ?? featureHistory?.entries[featureHistory.index].value;
  const pickingFinish = panel === "fillet" || panel === "chamfer";
  const finish = feature && "edge" in feature ? feature : undefined;
  const finishLabel = (pickingFinish ? panel : finish?.kind) === "fillet" ? "Radius" : "Distance";
  const sizeLocked = !!finish && !!doc.parameters?.[mode]?.some(
    row => row.target?.id === finish.id && row.target.label === finishLabel,
  );
  const input = finishInput ?? String(finish?.size ?? 0.25);
  const finishSize = dragSize ?? Number(input);
  const validSize = Number.isFinite(finishSize) && finishSize >= 0.05;
  // A typed timeline edit previews on input but enters history once on blur.
  const typedFinish = useMemo(() =>
    !pickingFinish && finish && validSize && finishSize !== finish.size && !sizeLocked
      ? { ...finish, size: finishSize } : undefined,
    [pickingFinish, finish, validSize, finishSize, sizeLocked]);
  const draft = typedFinish ?? (feature && !rolling && (direct?.step || featureHistory?.index ||
    !operations.some(s => s.id === feature.id)) ? feature : undefined);
  const displayed = useMemo(() => {
    if (pickingFinish) {
      // Keep picked topology stable, including while editing an earlier step.
      const current = stepsFor(rolled);
      const index = current.findIndex(s => s.id === finish?.id);
      return index < 0 ? rolled : withSteps(rolled, current.slice(0, index));
    }
    if (!draft) return rolled;
    const current=stepsFor(rolled);
    const steps=current.some(s=>s.id===draft.id)?current.map(s=>s.id===draft.id?draft:s):[...current,draft];
    return withSteps(rolled,steps);
  }, [rolled, draft, pickingFinish, finish?.id]);
  function setFeature(value: EditableStep | null) {
    setFinishInput(null);
    setFeatureHistory(value ? startHistory(stepName(value.kind), value) : null);
  }
  function editFeature(value: EditableStep, label: string) {
    // A linked field always keeps its evaluated value, including in draft previews.
    const bound=doc.parameters?.[mode]?.filter(v=>v.target?.id===value.id);
    for(const row of bound??[]){
      const previous=operations.find(s=>s.id===value.id);
      if(!previous||previous.kind==="sketch")continue;
      const old=directDimensions(doc,value.id,null,previous).find(d=>d.label===row.target?.label);
      const next=directDimensions(doc,value.id,null,value).find(d=>d.label===row.target?.label);
      if(old&&next&&old.value!==next.value){
        setNote("Edit "+row.name+" in Parameters");
        return;
      }
    }
    setFeatureHistory((h) => h && recordChanges(h, [{ label, value }]));
  }
  const [note, setNote] = useState(""),
    [saveStatus, setSaveStatus] = useState("");
  const imported = doc.stock?.kind === "imported" ? doc.stock : undefined;
  const meshOnly = !!imported && imported.format !== "step";
  const [showMain, setShowMain] = useState(false);
  const reference = useReference(project, showMain && !!imported && !overview, mesh);
  const [switching, setSwitching] = useState(false);
  const [partStatus, setPartStatus] = useState("");
  const [partError, setPartError] = useState("");
  async function addParts(input: File | "subtract" | "join") {
    setSwitching(true);
    setPartError("");
    setPartStatus(typeof input === "string" ? "Combining parts…" : "Importing " + input.name + "…");
    try {
      const additions = await processParts(typeof input === "string"
        ? { action: input, main: mainBody(project), project: doc }
        : { action: "import", file: input }, project.parts);
      const label = typeof input === "string" ? additions[0].name : "Import " + input.name;
      const parts = [...project.parts ?? [], ...additions];
      setHistory(h => recordChanges(h, [{ label, value: { ...project, parts } }]));
      selectPart(additions.length > 1 ? null : additions[0].id);
    } catch (e) {
      setPartError(e instanceof Error ? e.message : "Could not create parts.");
    } finally {
      setPartStatus("");
      setSwitching(false);
    }
  }
  const previewWorker = useRef<Worker | null>(null);
  const exportWorker = useRef<Worker | null>(null);
  const generation = useRef(0);
  const [exporting, setExporting] = useState<ExportFormat | null>(null);
  const [exportNotes, setExportNotes] = useState<string[]>([]);
  const [inspectDoc, setInspectDoc] = useState<Project | null>(null);
  const [builtExact, setBuiltExact] = useState(false);
  const exact = overview || !!displayed.stock || stepsFor(displayed).length > 0 || inspectDoc === displayed || !!pick;
  const busy = built !== displayed || builtExact !== exact,
    ready = !busy && !error && !!mesh;
  const originalEdges = useMemo(() => {
    if (!pickingFinish || !ready || !mesh || !finish) return [];
    const edges = Object.values(mesh.edges).sort((a, b) => a.index - b.index);
    const surfaceZ = edges[0]?.surfaceZ ?? 0;
    const matches = finishEdges(finish).map(ref => findFinishEdge(ref, surfaceZ, edges, e => e));
    return [...new Set(matches.filter(e => e !== undefined))];
  }, [pickingFinish, ready, mesh, finish]);
  const selectedEdges = edgeDraft ?? originalEdges;
  const missingEdges = pickingFinish && ready && finish && originalEdges.length < finishEdges(finish).length;
  const liveEdges = useMemo(() => {
    const [edge, ...rest] = selectedEdges;
    return edge && { edge, additionalEdges: rest.length ? rest : undefined };
  }, [selectedEdges]);
  const liveFinish = useMemo<Finish | null>(() => {
    if (!pickingFinish || !liveEdges || !validSize) return null;
    return { id: "draft", ...finish, kind: panel, ...liveEdges, size: finishSize };
  }, [pickingFinish, panel, finish, liveEdges, finishSize, validSize]);
  const live = useFinishPreview(pickingFinish ? finishWorker : null, liveFinish);
  const workbench = useRef<HTMLElement>(null);
  const inspector = useRef<HTMLElement>(null);
  const update = (value: Project, label: string) => {
    const rows=value.parameters?.[value.mode];
    if(rows?.length){
      try{ value=evaluateTable(value,rows).doc; }
      catch(e){setNote((e as Error).message);return}
    }
    commit([{ label, value }]);
    setNote("");
  };
  const boxTop = mode === "grid" ? null : boxInterior(p, mode);
  const lettering = p.lettering ?? defaultLettering;
  const removable = p.labelStyle === "removable";
  const colorTab = p.colorTab ?? removable;
  const partition = p.partition ?? defaultPartition;
  const overlap = boxFeature?.partition && partitionOverlap(preset, partition);
  const freePosition = overlap ? nextPartitionPosition(preset, partition.direction, partition) : undefined;
  const recess = p.bottomRecess ?? defaultBottomRecess;
  function editRecess(delta: Partial<BottomRecess>, description: string) {
    patch({ bottomRecess: { ...recess, ...delta } }, description);
  }
  function editLettering(delta: Partial<LabelLettering>, description: string) {
    patch({ lettering: { ...lettering, ...delta } }, description);
  }
  function preparePatch(delta: Partial<Params>, label?: string, management = false): Revision<Project> {
    const key = Object.keys(delta)[0] as keyof Params;
    // Editing an alternate changes only its own snapshot. The active preset
    // remains the single source of geometry for both preview and export.
    if (!management && mode !== "grid" && boxFeature?.partition && delta.partition) {
      delta = editPartition(preset, mode, boxId(boxFeature), delta.partition);
    } else if (!management && mode !== "grid" && boxFeature?.saved) {
      const saved = boxSettingsSnapshot({ ...p, ...delta }, mode, boxFeature.kind);
      delta = {
        boxFeatures: boxFeatureList(preset, mode).map((f) =>
          boxId(f) === boxId(boxFeature) ? { ...f, saved } : f,
        ),
      };
      label ??= "Edit " + settingNames[key].toLowerCase();
    } else if (mode !== "grid" && !management && delta.walls) {
      // Keep a migrated side on the timeline even when changed back to Plain.
      delta = { ...delta, boxFeatures: boxFeatureList(preset, mode) };
    }
    const params = { ...preset, ...delta };
    if (params.surfaceOffset !== undefined)
      params.surfaceOffset = Math.min(
        params.surfaceOffset,
        maxSurfaceOffset(params.units),
      );
    // Capture the original work plane of sketches from older saved projects
    // before changing the rim or moving the floor underneath their features.
    const originalZ = mode === "custom" ? boxInterior(preset, mode).surfaceZ : 0;
    const steps =
      mode === "custom"
        ? doc.steps.map((s) => {
            if (s.kind === "sketch" && s.face.surfaceZ === undefined) {
              const face = ready
                ? mesh?.resolvedSketches?.[s.id]?.face
                : undefined;
              return {
                ...s,
                face: {
                  ...s.face,
                  surfaceZ: originalZ,
                  boxSurface:
                    face?.boxSurface ??
                    (s.face.normal[2] > 0.99999 &&
                      Math.abs(s.face.origin[2] - originalZ) < 0.001),
                },
              };
            }
            if ("edge" in s && finishEdges(s).some(e => e.surfaceZ === undefined)) {
              const capture = (e: EdgeRef) => e.surfaceZ === undefined ? { ...e, surfaceZ: originalZ } : e;
              return { ...s, edge: capture(s.edge), additionalEdges: s.additionalEdges?.map(capture) };
            }
            return s;
          })
        : doc.steps;
    const presets = { ...doc.presets, [mode]: params };
    const switchedWalls = delta.boxFeatures?.some((f) => f.kind === "walls" && !f.saved)
      && wallWidth(preset) !== wallWidth(params);
    if (switchedWalls || (delta.wallThickness !== undefined && !delta.boxFeatures)) {
      // Update both presets in one history entry so undo restores the shared value.
      const other = mode === "box" ? "custom" : "box";
      presets[other] = shareWallThickness(presets[other], other, wallWidth(params));
    }
    return {
      value: { ...doc, presets, steps },
      label: label ??
        (typeof delta[key] === "boolean"
          ? (delta[key] ? "Enable " : "Disable ") +
            settingNames[key].toLowerCase()
          : settingNames[key] + " · " + delta[key]),
    };
  }
  function patch(delta: Partial<Params>, label?: string, management = false) {
    const next = preparePatch(delta, label, management);
    update(next.value, next.label);
  }
  function editDimension(d: DirectDimension, n: number, commit: boolean) {
    const label = d.label + " · " + n + " " + d.unit;
    if (n === d.value) {
      setDirect(commit ? null : { value: doc, n, label, commit });
      return;
    }
    const delta = d.change(n);
    const next = "kind" in delta ? { value: doc, step: delta, label } : preparePatch(delta, label);
    setDirect(prev => prev && prev.n === n ? { ...prev, commit } : { ...next, n, commit });
  }
  useEffect(() => {
    if (!direct?.commit || busy) return;
    if (error || linked.error) {
      setNote("Edit canceled · " + (linked.error || error));
      if(panel==="variables")setTableError(linked.error || error);
    }
    else if (direct.step) editFeature(direct.step, direct.label);
    else {
      update(direct.value, direct.label);
      if(panel==="variables") closePanel();
    }
    setDirect(null);
  }, [direct, busy, error, linked.error]);
  function closePanel(){
    setEdgeDraft(null);
    setFinishInput(null);
    setDragSize(null);
    setFinishWorker(null);
    setTableError("");
    setPanel(null);
    setProbes([]);
    setSection(null);
    setPick(null);
  }
  const stop = () => {
    closePanel();
    setDirect(null);
    setMenu(null);
    setView(null);
    setThrough(null);
    setHovered(null);
    if (selection === "add" && !feature && !pick) setSelection("base");
    setPick(null);
    setSketch(null);
    setFeature(null);
    setHelp(false);
  };
  function restore(index: number) {
    stop();
    setNote("");
    const target = history.entries[index]?.value;
    if (target && !overview) {
      // Follow edits across bodies so undo always reveals the affected solid.
      const changed = target.parts?.find(p => {
        const old = project.parts?.find(old => old.id === p.id);
        return p !== old && JSON.stringify(p) !== JSON.stringify(old);
      });
      if (changed) selectPart(changed.id);
      else if (target.parts?.length !== project.parts?.length || target.mode !== project.mode ||
          target.presets !== project.presets || target.steps !== project.steps) selectPart("");
      if ((changed?.body.mode ?? target.mode) !== mode) setSelection("base");
    }
    setHistory((h) => restoreRevision(h, index));
  }
  useLayoutEffect(() => {
    // On narrow screens the modeling controls sit below the drawing.
    if ((pick || sketch) && workbench.current) workbench.current.scrollTop = 0;
  }, [pick, sketch]);
  useEffect(() => () => {
    previewWorker.current?.terminate();
    previewWorker.current = null;
    exportWorker.current?.terminate();
    exportWorker.current = null;
  }, []);
  // Wait for a pause in the gesture before starting a new CAD kernel.
  useEffect(() => {
    setError("");
    const id = ++generation.current;
    function build() {
      const worker = exact
        ? new Worker(new URL("./kernel.worker.ts", import.meta.url), { type: "module" })
        : (previewWorker.current ??= new Worker(new URL("./preview.worker.ts", import.meta.url), { type: "module" }));
      function finish(message: string) {
        setAppliedPreview(undefined);
        setError(message);
        setBuilt(displayed);
        setBuiltExact(exact);
      }
      worker.onmessage = ({ data }) => {
        if (!exact && data.id !== id) return;
        if (data.mesh) setMesh(data.mesh);
        finish(data.error || "");
        if (pickingFinish && data.mesh) setFinishWorker(worker);
        else if (exact) worker.terminate();
      };
      worker.onerror = e => {
        finish(e.message || "Unable to load the modeling engine.");
        worker.terminate();
        if (previewWorker.current === worker) previewWorker.current = null;
      };
      const afterFinish = pickingFinish ? operations.slice(stepsFor(displayed).length + 1) : undefined;
      const input = overview ? displayed : mainBody(displayed);
      worker.postMessage(exact ? { project: input, action: overview ? "overview" : "inspect", afterFinish } : { project: input, id });
      return () => {
        worker.onmessage = worker.onerror = null;
        if (exact) worker.terminate();
      };
    }
    // Releasing at the last preview value reuses its pending or completed build.
    if (!exact || (!typedFinish && (!direct || direct.commit))) return build();
    let dispose: (() => void) | undefined;
    const timer = window.setTimeout(() => { dispose = build(); }, 180);
    return () => { clearTimeout(timer); dispose?.(); };
  }, [displayed, exact, pickingFinish]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (switching) return;
      if (direct) {
        if (e.key === "Escape") setDirect(null);
        return;
      }
      if (e.key === "Escape") {
        if (moving) return setMoving(false);
        if (sketch) return;
        if (help) return setHelp(false);
        if (menu) return setMenu(null);
        if (panel || pick) return closePanel();
        if (view) return setView(null);
        if (rolling) return rollTo(items.length - 1);
        stop();
        return;
      }
      if(panel)return;
      if (deleteShortcut(e) && !menu && !sketch && !help && !pick && !rolling && !pending &&
          selectedItem && selectedItem.id !== "base") {
        // Tabbing to another timeline button only previews it.
        const entry = e.target instanceof Element && e.target.closest(".timeline-entry");
        if (entry && !entry.querySelector('[aria-current="step"]')) return;
        e.preventDefault();
        manageItem(selectedItem, { type: "delete" });
        return;
      }
      const delta = historyShortcut(e);
      if (!delta || sketch || help || rolling) return;
      e.preventDefault();
      if (featureHistory && (!editing || featureHistory.entries.length > 1))
        setFeatureHistory((h) => h && restoreRevision(h, h.index + delta));
      else restore(history.index + delta);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const switchMode = (m: Mode) => {
    stop();
    setSelection("base");
    update({ ...doc, mode: m }, "Switch to " + titles[m]);
  };
  function download(buffer: ArrayBuffer, format: ExportFormat, insertOnly: boolean) {
    const url = URL.createObjectURL(
      new Blob([buffer], { type: format === "zip" ? "application/zip" : format === "sc" ? "application/octet-stream" : "model/" + format }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `gridfinity-${mode}-${p.cols}x${p.rows}${mode === "grid" ? "" : "x" + p.units + "u"}.${format}`;
    if (format === "zip" || part || project.parts?.length) {
      const suffix = format === "zip" ? "parts" : part?.name ?? "Main body";
      a.download = (metadata.name + " - " + suffix).replace(/[\\/:*?"<>|]/g, "_") + "." + format;
    }
    if (insertOnly) a.download = a.download.slice(0, -format.length - 1) + "-label." + format;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    setNote(formatName(format) + " exported");
  }
  function exportFile(format: ExportFormat, insertOnly = false) {
    if (exportWorker.current || rolling || direct || linked.error) return;
    const worker = new Worker(new URL("./kernel.worker.ts", import.meta.url), { type: "module" });
    exportWorker.current = worker;
    setExporting(format);
    setExportNotes([]);
    setNote("");
    function finish() {
      worker.terminate();
      exportWorker.current = null;
      setExporting(null);
    }
    worker.onmessage = ({ data }) => {
      finish();
      if (data.file) {
        download(data.file, format, insertOnly);
        setExportNotes(data.warnings ?? []);
      } else {
        setNote(formatName(format) + " export failed · " + data.error);
        if (format === "sc") setExportNotes([data.error]);
      }
    };
    worker.onerror = e => {
      finish();
      setNote(formatName(format) + " export failed · " + (e.message || "Unable to load the modeling kernel."));
    };
    worker.postMessage({ project: format === "zip" ? project : mainBody(doc), action: format, insertOnly });
  }
  function applyFinish() {
    if (!liveFinish || live.busy || live.error || !ready) return;
    const value = finish ? liveFinish : { ...liveFinish, id: uid() };
    const steps = editing ? operations.map(s => s.id === value.id ? value : s) : [...operations, value];
    update(withSteps(doc, steps), (editing ? "Edit " : "Add ") + value.kind);
    // Keep the accepted geometry visible until the full model is indexed.
    if (!value.suppressed) setAppliedPreview(live.mesh);
    setFeature(value);
    closePanel();
  }
  function selected(s: Selection) {
    if(panel==="measure"){
      const probe:Probe="face" in s
        ?{kind:"face",point:s.point,index:s.face.index,type:s.face.surface??"PLANE",direction:s.face.surface==="PLANE"?s.face.normal:undefined}
        :{kind:"edge",point:s.point,index:s.edge.index,type:s.edge.type,length:s.edge.length,direction:s.edge.direction,radius:s.edge.radius};
      setProbes(old=>old.length>=2?[probe]:[...old,probe]);
      return;
    }
    if ("edge" in s) {
      if (pickingFinish) setEdgeDraft(toggleEdges(selectedEdges, s.group));
      return;
    }
    setPick(null);
    if(pick==="push"){
      const owner=items.find(i=>i.id===s.owner);
      const step=owner?.step;
      // Reuse a driving dimension only for its end face, never a side wall.
      if(owner && step && ("depth" in step || step.kind==="push")){
        const d=directDimensions(doc,owner.id,mesh,step)[0];
        if(d && Math.abs(dot(d.axis,s.face.normal))>.99999){
          selectItem(owner);
          setNote("Editing "+owner.title+" · "+d.label);
          return;
        }
      }
      if(owner && owner.id!=="base" && !step && s.face.normal[2]>.9999){
        const d=directDimensions(doc,owner.id,mesh).find(d=>d.label==="Height" && Math.abs(d.anchor[2]-s.face.origin[2])<.01);
        if(d){selectItem(owner);setNote("Editing "+owner.title+" · Height");return}
      }
      setFeature({kind:"push",id:uid(),face:s.face,distance:1,snapFaces:true});
      return;
    }
    setSketch({
      kind: "sketch",
      id: uid(),
      face: s.face,
      outline: s.outline,
      boundary: s.boundary,
      entities: [],
    });
  }
  function saveSketch(
    s: Sketch,
    op: "cut" | "extrude" | "none",
    depth: number,
    revisions: Revision<Sketch>[],
    pocket?: PocketSettings,
  ) {
    const replaceSketch = (value: Sketch) =>
      operations.some((e) => e.id === value.id)
        ? operations.map((e) => (e.id === value.id ? value : e))
        : [...operations, value];
    const changes: Revision<Project>[] = revisions.map((r) => ({
      label: r.label,
      value: withSteps(doc, replaceSketch(r.value)),
    }));
    const steps = replaceSketch(s);
    if (!changes.length && !editing)
      changes.push({ label: "Add sketch", value: withSteps(doc, steps) });
    if (op !== "none") {
      const operation = { id: uid(), kind: op, sketch: s.id, depth, pocket };
      changes.push({
        label: "Add " + stepName(op).toLowerCase(),
        value: withSteps(doc, [...steps, operation]),
      });
      setFeature(operation);
    }
    commit(changes);
    setSelection(s.id);
    setNote("");
    setSketch(null);
  }
  const editing = operations.some((s) => s.id === (sketch?.id || feature?.id));
  const size = ready && mesh ? modelSize(mesh.bounds) : null;
  const footprint = size && !overview && !doc.stock ? footprintLabel(size) : undefined;
  function usableProfile(s: Sketch) {
    if (ready && mesh?.features?.profiles[s.id]?.length) return true;
    const source = (ready && mesh?.resolvedSketches?.[s.id]) || s;
    return hasSketchProfile(source, moduleCenterInSketch(source.face, preset, mode));
  }
  const lastSketch = operations
    .filter((s) => s.kind === "sketch")
    .filter((s) => !s.suppressed && usableProfile(s))
    .at(-1);
  const items = useMemo(() => timelineItems(doc, sketch ?? typedFinish ?? feature), [doc, sketch, typedFinish, feature]);
  const cursor = rolling ? items.findIndex(item => item.id === through) : items.length-1;
  const inspection = useMemo(() => inspectFeatures(displayed,items.slice(0,cursor+1),busy ? "" : error,ready ? mesh?.features?.supports : undefined),
    [displayed,items,cursor,busy,error,ready,mesh]);
  const selectedItem = items.find(item => item.id === (through ?? sketch?.id ?? feature?.id ?? selection));
  const selectedSketch = selectedItem?.step?.kind === "sketch" ? selectedItem.step : null;
  const adding = !selectedItem && selection === "add";
  const active = selectedItem?.id ?? (adding ? "add" : "base");
  const panelKind = active === selection && boxFeature ? boxFeature.kind : active;
  const ActiveIcon = panel ? tools[panel][1] : null;
  const panelTitle = panel ? tools[panel][0] : adding ? "Add feature" : (selectedItem ?? items[0]).title;
  const pending = !!typedFinish || (!!feature && (!editing || !!featureHistory?.index)) ||
    (pickingFinish && (edgeDraft !== null || finishInput !== null || (!!finish && panel !== finish.kind)));
  useLayoutEffect(() => {
    setCollapsed(false);
  }, [active, mode, pending, rolling, sketch]);
  const modalOpen = !!help || switching;
  const bindings=doc.parameters?.[mode]?.filter(v=>v.target?.id===active);
  const dimensions = useMemo(() =>
    liveFinish && !sizeLocked && !modalOpen ? directDimensions(doc, liveFinish.id, mesh, liveFinish) :
    overview || panel || sketch || pick || rolling || adding || modalOpen || (!ready && !direct && !error) ? [] :
      directDimensions(doc, active, mesh, typedFinish ?? feature).filter(d=>!bindings?.some(v=>v.target?.label===d.label)),
    [doc, active, mesh, feature, sketch, pick, rolling, adding, modalOpen, ready, direct, error,panel,liveFinish,sizeLocked,typedFinish]);
  const canInspect = !overview && !meshOnly && ready && !panel && !direct && !pick && !sketch && !pending && !rolling && !modalOpen;
  // Camera changes and isolation are local view state, outside project history.
  const viewId = view?.id === active && !sketch && !pick && !rolling ? view.id : undefined;
  const region = useMemo(() => viewId && mesh && built ? featureRegion(built, mesh, viewId) : null,
    [viewId, mesh, built]);
  const detail = useMemo(() => view && region ? { ...view, region } : null, [view, region]);
  const sketchPreview = useMemo(() =>
    selectedSketch && !collapsed && !sketch && !pick && !panel && !rolling && ready && mesh && !detail?.isolated
      ? sketchPreviewLines(mesh, selectedSketch)
      : null,
    [selectedSketch, collapsed, sketch, pick, panel, rolling, ready, mesh, detail],
  );
  const menuId = menu?.id;
  const canFrame = useMemo(() => !!(canInspect && menuId && mesh &&
    (menuId === viewId ? region : featureRegion(doc, mesh, menuId))),
    [canInspect, menuId, viewId, region, doc, mesh]);
  useLayoutEffect(() => {
    if (!direct && view && (!viewId || (!busy && (!region || error)))) setView(null);
  }, [view, viewId, busy, region, error, direct]);
  useLayoutEffect(() => { setMenu(null); }, [doc, modalOpen, pending, sketch, rolling]);
  const pointerId = menu?.point ? menu.id : pointed;
  const pointedItem = canInspect && pointerId ? items.find(item => item.id === pointerId) : undefined;
  const highlightId = pointedItem ? (pointedItem.id === "base" ? null : pointedItem.id) : hovered;
  function showFeature(item: TimelineItem, isolated: boolean | null) {
    closePanel();
    if (isolated === null) {
      setView(null);
      return;
    }
    if (!canInspect) return;
    setCollapsed(false);
    activateItem(item);
    setPointed(null);
    setHovered(null);
    setView({ id: item.id, isolated });
    if (workbench.current) workbench.current.scrollTop = 0;
  }
  function selectGeometry(id: string | null) {
    if (overview) {
      const hit = id !== null && mesh?.layout?.[Number(id)];
      if (hit && ready && !exporting) selectPart(hit.id);
      return;
    }
    if (!canInspect) return;
    if (!id) {
      setSelection("base");
      setFeature(null);
      return;
    }
    const item = items.find(item => item.id === id);
    if (item) selectItem(item);
  }
  const showSettings = () => {
    const panel = inspector.current;
    const container = workbench.current;
    if (!panel || !container) return;
    if (panel.offsetWidth === container.clientWidth) {
      // The inspector follows the viewport on phones.
      container.scrollTop += panel.getBoundingClientRect().top - container.getBoundingClientRect().top;
    }
  };
  useLayoutEffect(() => {
    if (workbench.current) workbench.current.scrollTop = 0;
  }, [mode]);
  useLayoutEffect(() => {
    if (!sketch && !selectedSketch && !pick && !rolling && !viewId && active !== "base") showSettings();
  }, [active]);
  function rollTo(index:number) {
    closePanel();
    if (pending || sketch || !items[index]) return;
    setPick(null);
    setHovered(null);
    setThrough(index === items.length-1 ? null : items[index].id);
    if (workbench.current) workbench.current.scrollTop = 0;
  }
  function toggleItem(item: TimelineItem) {
    if (item.id === active && !rolling && !collapsed) setCollapsed(true);
    else selectItem(item);
  }
  function activateItem(item: TimelineItem) {
    const step = item.step;
    setFeature(step && step.kind !== "sketch" ? step : null);
    if (!step || step.kind === "sketch") setSelection(item.id);
  }
  function selectItem(item: TimelineItem) {
    setCollapsed(false);
    closePanel();
    if (rolling) return rollTo(items.indexOf(item));
    activateItem(item);
    if (item.step?.kind !== "sketch" && (active === item.id || item.id === "base"))
      showSettings();
  }
  function editItem(item: TimelineItem) {
    selectItem(item);
    const step = item.step;
    if (step?.kind === "sketch")
      setSketch((ready && mesh?.resolvedSketches?.[step.id]) || step);
  }
  function manageItem(item: TimelineItem, action: FeatureAction) {
    if (sketch || pending || rolling) return;
    const change = featureChange(doc, item.id, item.title, action);
    if (!change) return;
    const verb =
      action.type === "toggle"
        ? item.suppressed
          ? "Enable"
          : "Suppress"
        : action.type[0].toUpperCase() + action.type.slice(1);
    const label = verb + " " + item.title;
    setPick(null);
    if (change.delta) patch(change.delta, label, true);
    if (change.steps) update(withSteps(doc,change.steps), label);
    if (change.copyId) {
      const copy = change.steps?.find((s) => s.id === change.copyId);
      setFeature(copy && copy.kind !== "sketch" ? copy : null);
      if (!copy || copy.kind === "sketch") setSelection(change.copyId);
    } else if (action.type === "delete" && active === item.id) {
      setSelection("base");
      setFeature(null);
    } else if (feature && change.steps) {
      const next = change.steps.find((s) => s.id === feature.id);
      if (next && next.kind !== "sketch") setFeature(next);
    }
  }
  function manageSelected(type: "toggle" | "delete" | "duplicate") {
    if (selectedItem) manageItem(selectedItem, { type });
  }
  function toggleLibrary() {
    closePanel();
    setPick(null);
    setFeature(null);
    setSelection(adding ? "base" : "add");
  }
  const canPattern=patternSources(doc).length>0;
  function chooseTool(tool:Tool){
    if (pickingFinish && (tool === "fillet" || tool === "chamfer") && tool !== panel) {
      setPanel(tool);
      if (finish && doc.parameters?.[mode]?.some(row => row.target?.id === finish.id))
        setFinishInput(null);
      return;
    }
    closePanel();
    setView(null); setMenu(null); setNote(""); setFeature(null);
    if(panel===tool || (tool==="push"&&pick==="push"))return;
    if(tool==="variables" || tool==="section" || tool==="measure"){
      setPanel(tool);
      if(tool==="section" && mesh)setSection({axis:2,position:round((mesh.bounds[0][2]+mesh.bounds[1][2])/2),reverse:false});
      if(tool==="measure"){setInspectDoc(doc);setPick("face")}
    }else if(tool==="pattern"){
      const pattern=newPattern(doc,active);
      if(pattern)setFeature(pattern);
    }else{
      setInspectDoc(doc);
      if(tool==="push")setPick("push");
      else { setPick("edge"); setPanel(tool); setChain("off"); }
    }
    if(workbench.current)workbench.current.scrollTop=0;
  }
  function canLeaveEditor() {
    if (saveStatus === "Session only" && !confirm("This model could not be saved. Discard unsaved changes?")) return false;
    if ((sketch || pending) && !confirm("Discard the current draft and leave this model?")) return false;
    if (exporting && !confirm("Cancel the export and leave this model?")) return false;
    return true;
  }
  function leaveEditor(destination: StartView | "new") {
    if (!canLeaveEditor()) return;
    if (destination === "new") onOpen(newModel(undefined, { ...initialProject(), mode }));
    else onNavigate(destination);
  }
  function openLayout() {
    if (!canLeaveEditor()) return;
    onLayout({ ...model, history, name: metadata.name, tags: metadata.tags,
      autoName: metadata.customName === null, blank: saveStatus === "New model" });
  }
  const modelDisabled = pending || !!pick || !!exporting || rolling || !!direct;
  const context = layoutEdit?.context;
  const placement = useMemo(() => {
    if (!context || !mesh) return;
    return previewPlacement(history, context.layout, context.item, doc, mesh.bounds);
  }, [context, doc, mesh, history]);
  const editingItem = placement?.items.find(m => m.id === context?.item.id);
  const moveLock = useMemo(() => {
    if (!placement || !editingItem) return;
    return moveBlocker(placement.items, editingItem);
  }, [placement, editingItem]);
  const canMove = !!layoutEdit?.inPlace && ready && !modelDisabled && !panel && !sketch && !moveLock;
  const moveActive = moving && canMove;
  function moveModule(items: Instance[]) {
    const next = items.find(m => m.id === editingItem?.id);
    if (!next || !editingItem || (next.x === editingItem.x && next.y === editingItem.y &&
        next.z === editingItem.z && JSON.stringify(next.support) === JSON.stringify(editingItem.support))) return;
    setHistory(h => recordMove(h, items));
  }
  const toolProps:React.ComponentProps<typeof ModelTools>={choose:chooseTool,canPattern,disabled:!!direct || !!sketch || pending || rolling || busy,
    active:panel??(pick==="push"?"push":undefined)};
  return (
    <HelpProvider>
    <div className={sketch ? "app-shell sketching" : "app-shell"}>
      <header className={layoutEdit ? "app-header module-edit-header" : "app-header"} inert={modalOpen || !!direct}>
        {layoutEdit ? <>
          <div className="module-edit-title">
            <Layers3 size={20} />
            <span>{layoutEdit.context.layout.name}</span>
            <strong>{model.name}</strong>
          </div>
          <div className="module-edit-actions" inert={!!sketch}>
            <button aria-pressed={layoutEdit.inPlace} onClick={() => { setMoving(false); layoutEdit.toggle(); }}>
              <Layers3 size={16} />Edit in place
            </button>
            {layoutEdit.inPlace && <button aria-pressed={moveActive} disabled={!canMove}
              title={moveLock ?? "Move module in layout"}
              onClick={() => {
                if (!moving) {
                  setView(null);
                  setPointed(null);
                  setHovered(null);
                  if (workbench.current) workbench.current.scrollTop = 0;
                }
                setMoving(!moving);
              }}>
              <Move size={16} />Move
            </button>}
            <button onClick={() => { if (canLeaveEditor()) layoutEdit.cancel(); }}>Cancel</button>
            <button className="action" disabled={modelDisabled || !ready || !placement || pickingFinish}
              onClick={() => { if (placement && mesh) layoutEdit.apply(placement.items, mesh); }}>
              <Check size={16} />Apply to layout
            </button>
          </div>
        </> : <>
          <MainNavigation onNavigate={leaveEditor} onNew={() => leaveEditor("new")} />
          {!overview && !doc.stock &&
            <ModuleButtons mode={mode} onSelect={switchMode} onLayout={openLayout} disabled={pending} inert={!!sketch} />}
        </>}
        <div className="header-actions">
          <div className="editor-controls" inert={!!sketch}>
            {featureHistory && (!editing || featureHistory.entries.length > 1) ? (
              <HistoryControls history={featureHistory} disabled={pickingFinish} onRestore={(i) =>
                setFeatureHistory((h) => h && restoreRevision(h, i))
              } />
            ) : <HistoryControls history={history} onRestore={restore} disabled={rolling || pickingFinish} />}
            <button
              className="help"
              aria-label="Help"
              title="Gridform help"
              onClick={() => setHelp(true)}
            >
              <CircleHelp size={18} />
            </button>
            <ExportMenu
              exporting={exporting}
              multipart={!!project.parts?.length}
              labelCount={!overview && !doc.stock && mode !== "grid" ? boxInterior(preset, mode).insert?.slots.length : undefined}
              overview={overview}
              stock={!!doc.stock}
              meshOnly={meshOnly}
              geometryDisabled={!ready || pickingFinish || !!exporting || pending || rolling || !!linked.error}
              jsonDisabled={modelDisabled}
              onExport={exportFile}
              onExportJson={() => downloadModel(metadata.name, project, model.timestamp, metadata.tags)}
            />
          </div>
        </div>
      </header>
      {context && ready && placement && !!placement.moved.length &&
        <div className="export-notes" role="status">
          {placement.moved.join(", ")} will move to the surface because the original placement no longer fits.
        </div>}
      {context && ready && editingItem && outside(editingItem, context.layout.surface) &&
        <div className="export-notes" role="status">This module extends beyond the drawer.</div>}
      {partStatus && <div className="export-notes" role="status">{partStatus}</div>}
      {partError && <div className="export-notes" role="alert">
        <div>{partError}</div>
        <button aria-label="Dismiss import error" onClick={() => setPartError("")}><X size={16} /></button>
      </div>}
      {exportNotes.length > 0 && (
        <div className="export-notes" role="status">
          <div><strong>SolidCraft export</strong> {exportNotes.join(" ")}</div>
          <button aria-label="Dismiss export details" onClick={() => setExportNotes([])}><X size={16} /></button>
        </div>
      )}
      <main ref={workbench} className="workbench" inert={modalOpen}>
        <aside inert={!!direct} className="inspector" ref={inspector} aria-label="Feature settings"
          onPointerDownCapture={moving ? () => setMoving(false) : undefined}>
          {!layoutEdit && <ModelControls
            metadata={metadata}
            model={model}
            history={history}
            onOpen={onOpen}
            onImportPart={addParts}
            onStatus={setSaveStatus}
            onSwitching={setSwitching}
            hidden={!!panel || !!sketch}
            disabled={modelDisabled}
          />}
          {!layoutEdit && !panel && !sketch && <PartControls onImportPart={addParts} project={project} selected={selectedPart}
            select={selectPart} disabled={modelDisabled}
            change={(parts, label) => setHistory(h => recordChanges(h, [{ label, value: { ...project, parts } }]))} />}
          {overview ? <PartsOverview project={project} select={selectPart} disabled={modelDisabled} layout={ready ? mesh?.layout : undefined} /> : panel && ActiveIcon ? (
            <>
              <div className="inspector-head">
                <span className="config-icon"><ActiveIcon size={17} /></span>
                <h1>{panelTitle}</h1>
                <button className="push" aria-label="Close tool" onClick={closePanel}><X size={17}/></button>
              </div>
              <div className="inspector-scroll" key={panel}>
                <div className="panel-section model-panel">
                  {missingEdges && <p className="field-note grid-warning" role="alert">
                    Some saved edges are no longer available. Review the selection before previewing.
                  </p>}
                  {pickingFinish && finish?.suppressed && <p className="field-note">
                    Previewing a suppressed finish. It will stay suppressed after applying.
                  </p>}
                  {pickingFinish && <EdgePanel chain={chain} setChain={setChain} selected={selectedEdges}
                    label={finishLabel} input={dragSize === null ? input : String(dragSize)}
                    setInput={setFinishInput} locked={sizeLocked}
                    disabled={!ready || !liveFinish || live.busy || !!live.error || dragSize !== null}
                    change={setEdgeDraft} apply={applyFinish} cancel={closePanel} />}
                  {panel==="variables"&&tableError&&<p className="field-note grid-warning" role="alert">{tableError}</p>}
                  {panel==="variables"&&<ParameterPanel doc={doc} items={items} apply={value=>setDirect({value,label:"Edit model parameters",n:0,commit:true})}/>}
                  {panel==="section"&&section&&mesh&&<SectionPanel mesh={mesh} value={section} change={setSection}/>}
                  {panel==="measure"&&<MeasurePanel doc={doc} probes={probes} edge={pick==="edge"} select={edge=>setPick(edge?"edge":"face")} clear={()=>setProbes([])}/>}
                </div>
              </div>
            </>
          ) : (
            <FeatureTimeline
              key={mode}
              items={items}
              footprint={footprint}
              active={active}
              collapsed={collapsed}
              onSelect={toggleItem}
              menu={menu}
              onMenu={setMenu}
              isolated={detail?.isolated ? detail.id : undefined}
              inspection={inspection}
              onHover={setHovered}
              pointed={pointedItem?.id}
              cursor={cursor}
              onRoll={rollTo}
              onAction={manageItem}
              onAdd={!rolling && !meshOnly ? toggleLibrary : undefined}
              locked={!!sketch || pending}
              inert={modalOpen || !!direct}
            >
              {sketch ? (
                <div ref={setSketchOptions} className="panel-section sketch-options" />
              ) : (<>
                {(linked.error || !!bindings?.length)&&<div className="panel-section linked-dimensions">
                  {linked.error||bindings?.map(v=><p key={v.name}>{v.target?.label} = {v.name}</p>)}
                  <button className="secondary" disabled={pending} onClick={()=>chooseTool("variables")}>Edit parameters</button>
                </div>}
                {!pending && <FeatureDetails
                  items={items} active={active} info={inspection.get(active)}
                  onJump={selectItem} rollback={rolling} />}
                {!rolling && <>
                {selectedSketch && selectedItem && (
                  <div className="panel-section">
                    <button className="sketch-button" onClick={() => editItem(selectedItem)}>
                      <DraftingCompass size={16}/> Edit sketch
                    </button>
                  </div>
                )}
                {active === "base" && imported && (
                  <ImportedFields stock={imported} bounds={ready ? mesh?.bounds : undefined}
                    change={(stock, label) => update({ ...doc, stock }, label)}
                    reference={showMain} toggle={setShowMain} error={reference.error} combine={addParts} />
                )}
                {active === "base" && doc.stock && !imported && (
                  <StockFields stock={doc.stock} change={(stock, label) => update({ ...doc, stock }, label)} />
                )}
                {active === "base" && !doc.stock && (
                  <div className="panel-section">
                    <div className="section-title">
                      <h3>Grid dimensions</h3>
                      <span className="unit-chip">42 mm pitch</span>
                    </div>
                    <div className="counter-grid">
                      <Counter
                        label="Columns"
                        value={p.cols}
                        mm={size?.[0]}
                        onChange={(cols) => patch({ cols })}
                      />
                      <Counter
                        label="Rows"
                        value={p.rows}
                        mm={size?.[1]}
                        onChange={(rows) => patch({ rows })}
                      />
                    </div>
                    {mode === "grid" ? (
                      <MinimalFilamentToggle
                        params={p}
                        change={(gridFeatures, label) => patch({ ...noOffset, gridFeatures }, label)}
                      />
                    ) : (
                      <div className="height-row">
                        <Counter
                          label="Height units"
                          value={p.units}
                          max={24}
                          onChange={(units) => patch({ units })}
                        />
                        <span>{size && <strong>{size[2]} mm high</strong>}1 unit = 7 mm</span>
                      </div>
                    )}
                  </div>
                )}
                {adding&&<div className="panel-section"><h3>Solid operations</h3><ModelTools {...toolProps} library/>
                  {!canPattern&&<p className="field-note">Add a cut, extrusion, face edit or edge finish to create a pattern.</p>}</div>}
                {adding && (
                  <div className="panel-section">
                    <button
                      className={"sketch-button " + (pick === "face" ? "on" : "")}
                      disabled={!ready}
                      onClick={() => {
                        setInspectDoc(doc);
                        setPick(pick === "face" ? null : "face");
                      }}
                    >
                      <DraftingCompass size={17} /> New sketch
                      <Plus size={15} className="push" />
                    </button>
                    <p className="field-note">
                      Select a face to draw a cut or extrusion.
                      {!doc.stock && mode === "grid" && !activeFloor(preset) &&
                        " Add a Floor to sketch on the bottom of a socket."}
                    </p>
                    {lastSketch && (
                      <button
                        className="reuse"
                        disabled={!ready}
                        onClick={() => {
                          setPick(null);
                          setFeature({
                            id: uid(),
                            kind: "extrude",
                            sketch: lastSketch.id,
                            depth: 2,
                          });
                        }}
                      >
                        <Plus size={13} /> Feature from sketch
                      </button>
                    )}
                  </div>
                )}
                {!doc.stock && mode === "grid" && active !== "base" && (
                  <GridFeatureEditor
                    params={p}
                    active={active}
                    manage={manageSelected}
                    select={(id) => { setPick(null); setSelection(id); }}
                    change={(gridFeatures, label) => patch({ ...noOffset, gridFeatures }, label)}
                  />
                )}
                {mode !== "grid" && (
                  <BoxFeatureEditor
                    params={preset}
                    mode={mode}
                    active={active}
                    manage={manageSelected}
                    select={(id) => { setPick(null); setSelection(id); }}
                    change={(delta,label) => patch(delta,label,true)}
                  >
                    {panelKind === "edge" && boxTop && (
                      <>
                        <h4>Top edge <Help topic="topEdge" /></h4>
                        <div className="segmented" role="group" aria-label="Top edge">
                          {(["flat", "stackable"] as const).map((edge) => (
                            <button
                              key={edge}
                              aria-pressed={boxTop.topEdge === edge}
                              className={boxTop.topEdge === edge ? "selected" : ""}
                              onClick={() => patch({ topEdge: edge })}
                            >
                              {edge === "flat" ? (
                                <Square size={14} />
                              ) : (
                                <Layers3 size={15} />
                              )}{" "}
                              {edge === "flat" ? "Flat" : "Stackable"}
                            </button>
                          ))}
                        </div>
                        <Field topic="rimColor" label="Color top edge" className="toggle-row">
                          <input type="checkbox" checked={!!p.colorTopEdge}
                            onChange={(e) => patch({ colorTopEdge: e.target.checked })} />
                        </Field>
                        {p.colorTopEdge && (
                          <Field topic="rimColor" label="Top edge color">
                            <input type="color" value={p.topEdgeColor ?? defaultTopEdgeColor}
                              onChange={(e) => patch({ topEdgeColor: e.target.value }, "Change top edge color")} />
                          </Field>
                        )}
                        <Field topic="surface" label="Surface offset (mm)">
                          <input
                            aria-label="Surface offset (mm)"
                            type="number"
                            step=".1"
                            min={0}
                            max={maxSurfaceOffset(p.units)}
                            key={mode + "-" + boxTop.surfaceOffset}
                            defaultValue={boxTop.surfaceOffset}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") e.currentTarget.blur();
                            }}
                            onBlur={(e) => {
                              const n = e.currentTarget.valueAsNumber;
                              if (Number.isFinite(n)) {
                                const value = Math.min(
                                  maxSurfaceOffset(p.units),
                                  Math.max(0, n),
                                );
                                e.currentTarget.value = String(value);
                                if (value !== boxTop.surfaceOffset)
                                  patch({ surfaceOffset: value });
                              } else
                                e.currentTarget.value = String(boxTop.surfaceOffset);
                            }}
                          />
                        </Field>
                        <p className="field-note">
                          Depth below the {7 * p.units} mm nominal top. Surface at{" "}
                          {round(boxTop.surfaceZ)} mm above the bed.
                        </p>
                      </>
                    )}
                    {panelKind === "label" && boxTop && (
                      <>
                        <div className="label-lettering">
                          <h4>Label style <Help topic="labelStyle" /></h4>
                          <div className="segmented" role="group" aria-label="Label style">
                            {(["fixed", "removable"] as const).map(style => (
                              <button key={style} aria-pressed={(p.labelStyle ?? "fixed") === style}
                                className={(p.labelStyle ?? "fixed") === style ? "selected" : ""}
                                onClick={() => patch({ labelStyle: style }, "Label style · " + style)}>
                                {style === "fixed" ? "Fixed shelf" : "Removable"}
                              </button>
                            ))}
                          </div>
                          <Field topic="tabWidth" label={removable ? "Holder width" : "Tab width"}>
                            <select value={p.tabWidth ?? "full"}
                              onChange={(e) => patch({ tabWidth: e.target.value as Params["tabWidth"] },
                                "Tab width · " + e.target.selectedOptions[0].text)}>
                              <option value="full">Full width</option>
                              <option value="left">Left half</option>
                              <option value="right">Right half</option>
                            </select>
                          </Field>
                          {removable ? (
                            <>
                              <LabelSlots params={p} change={patch} />
                              <Field topic="labelStyle" label={p.additionalLabels?.length ? "Show inserts" : "Show insert"} className="toggle-row">
                                <input type="checkbox" checked={!p.hideLabelInsert}
                                  onChange={e => patch({ hideLabelInsert: !e.target.checked })} />
                              </Field>
                              {numberField("labelAngle", "Face angle (°)", p.labelAngle ?? defaultInsertAngle,
                                n => patch({ labelAngle: round(n) }, "Face angle · " + round(n) + "°"), ...insertAngleRange)}
                              {numberField("labelHeight", "Face height (mm)", p.labelHeight ?? defaultInsertHeight,
                                n => patch({ labelHeight: round(n) }, "Face height · " + round(n) + " mm"), ...insertHeightRange)}
                              {numberField("labelClearance", "Clearance per side (mm)", p.labelClearance ?? insertClearance,
                                n => patch({ labelClearance: round(n) }), ...clearanceRange)}
                              <p className="field-note">
                                {boxTop.insert
                                  ? <>
                                      {boxTop.insert.slots.length > 1
                                        ? <>{boxTop.insert.slots.length} inserts · {round(boxTop.insert.height)} mm tall</>
                                        : <>Insert · {round(boxTop.insert.width)} × {round(boxTop.insert.height)} mm</>} at {boxTop.insert.angle}°.{" "}
                                      {boxTop.insert.height < (p.labelHeight ?? defaultInsertHeight)
                                        ? "Height limited to clear the floor. Reduce the angle or increase the box height."
                                        : boxTop.insert.slots.length > 1
                                          ? "Export ZIP for individual STLs or 3MF for all inserts together."
                                          : "Export the box and label separately, then slide the insert down into the slot."}
                                    </>
                                  : boxTop.labelIssue}
                              </p>
                            </>
                          ) : (
                            <>
                              <h4>Tab support <Help topic="tabSupport" /></h4>
                              <div className="segmented" role="group" aria-label="Tab support">
                                <button
                                  aria-pressed={!p.centerRib}
                                  className={!p.centerRib ? "selected" : ""}
                                  onClick={() => patch({ centerRib: false })}
                                >
                                  Full width
                                </button>
                                <button
                                  aria-pressed={!!p.centerRib}
                                  className={p.centerRib ? "selected" : ""}
                                  onClick={() => patch({ centerRib: true })}
                                >
                                  Center rib
                                </button>
                              </div>
                              {p.centerRib && (
                                <>
                                  <Field topic="sideRibs" label="Side wall ribs" className="toggle-row">
                                    <input
                                      type="checkbox"
                                      checked={!!p.sideRibs}
                                      onChange={(e) => patch({ sideRibs: e.target.checked })}
                                    />
                                  </Field>
                                  <p className="field-note">
                                    Check that the first tab layer bridges across the center rib in your slicer.
                                  </p>
                                </>
                              )}
                            </>
                          )}
                          <Field topic="tabColor" label={removable ? "Color insert" : "Color tab top surface"} className="toggle-row">
                            <input type="checkbox" checked={colorTab}
                              onChange={(e) => patch({ colorTab: e.target.checked })} />
                          </Field>
                          {colorTab && (
                            <>
                              <h4>Tab material <Help topic="tabMaterial" /></h4>
                              <div className="segmented" role="group" aria-label="Tab material">
                                <button
                                  aria-pressed={!p.transparentTab}
                                  className={!p.transparentTab ? "selected" : ""}
                                  onClick={() => patch({ transparentTab: false })}
                                >
                                  Solid
                                </button>
                                <button
                                  aria-pressed={!!p.transparentTab}
                                  className={p.transparentTab ? "selected" : ""}
                                  onClick={() => patch({ transparentTab: true })}
                                >
                                  Transparent
                                </button>
                              </div>
                              {!p.transparentTab && (
                                <Field topic="tabColor" label="Tab color">
                                  <input type="color" value={p.tabColor ?? (removable ? defaultInsertColor : defaultTabColor)}
                                    onChange={(e) => patch({ tabColor: e.target.value }, "Change tab color")} />
                                </Field>
                              )}
                            </>
                          )}
                          {!removable && (
                            <>
                              <Field topic="supportColor" label="Support color">
                                <select
                                  value={p.supportColor ?? "box"}
                                  onChange={(e) => patch(
                                    { supportColor: e.target.value as Params["supportColor"] },
                                    "Support color · " + e.target.selectedOptions[0].text,
                                  )}
                                >
                                  <option value="box">Box</option>
                                  <option value="tab">Tab top</option>
                                  <option value="edge">Top edge</option>
                                </select>
                              </Field>
                              {p.supportColor === "tab" && !p.colorTab && (
                                <p className="field-note">Enable Color tab top surface to choose a shared color.</p>
                              )}
                              {p.supportColor === "edge" && !p.colorTopEdge && (
                                <p className="field-note">Enable Color top edge to choose a shared color.</p>
                              )}
                            </>
                          )}
                          {!removable && (
                            <Field topic="labelText" label="Label text (optional)" className="number-field label-copy">
                              <input
                                type="text"
                                key={mode + ":" + lettering.text}
                                defaultValue={lettering.text}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") e.currentTarget.blur();
                                }}
                                onBlur={(e) => {
                                  const text = e.currentTarget.value;
                                  if (text !== lettering.text)
                                    editLettering(
                                      { text },
                                      text ? "Edit label text" : "Clear label text",
                                    );
                                }}
                              />
                            </Field>
                          )}
                          <FontField
                            label="Label font"
                            value={lettering.font}
                            onChange={(font) =>
                              editLettering({ font }, "Label font · " + font)
                            }
                          />
                          {numberField(
                            "fontSize",
                            "Font size (mm)",
                            lettering.fontSize,
                            (n) =>
                              editLettering(
                                { fontSize: n },
                                "Label font size · " + n + " mm",
                              ),
                            0.1,
                          )}
                          {numberField(
                            lettering.style === "colored" ? "inlay" : "textHeight",
                            lettering.style === "colored" ? "Inlay depth (mm)" : removable ? "Text height (mm)" : "Text height (Z, mm)",
                            lettering.height,
                            (n) =>
                              editLettering(
                                { height: n },
                                "Label text height · " + n + " mm",
                              ),
                            0.05,
                          )}
                          <Field topic="lettering" label="Lettering">
                            <select
                              value={lettering.style}
                              onChange={(e) =>
                                editLettering(
                                  {
                                    style: e.target.value as LabelLettering["style"],
                                  },
                                  "Label lettering · " + e.target.value,
                                )
                              }
                            >
                              <option value="engraved">Engraved</option>
                              <option value="raised">Raised</option>
                              <option value="colored">Colored</option>
                            </select>
                          </Field>
                          {lettering.style !== "engraved" && (
                            <>
                              <Field topic="textColor" label="Text color">
                                <select value={textMaterial(lettering)}
                                  onChange={(e) => editLettering({ material: e.target.value as LabelLettering["material"] },
                                    "Text color · " + e.target.selectedOptions[0].text)}>
                                  <option value="box">Box color</option>
                                  <option value="transparent">Transparent</option>
                                  <option value="color">Custom color</option>
                                </select>
                              </Field>
                              {textMaterial(lettering) === "color" && (
                                <Field topic="textColor" label={lettering.style === "colored" ? "Inlay color" : "Raised text color"}>
                                  <input type="color" value={lettering.color ?? defaultInlayColor}
                                    onChange={(e) => editLettering({ color: e.target.value }, "Change text color")} />
                                </Field>
                              )}
                            </>
                          )}
                          <h4>Text alignment <Help topic="align" /></h4>
                          <div
                            className="segmented"
                            role="group"
                            aria-label="Text alignment"
                          >
                            {textAlignments.map((align) => (
                              <button
                                key={align}
                                aria-pressed={lettering.align === align}
                                className={
                                  lettering.align === align ? "selected" : ""
                                }
                                onClick={() =>
                                  editLettering({ align }, "Align label · " + align)
                                }
                              >
                                {align[0].toUpperCase() + align.slice(1)}
                              </button>
                            ))}
                          </div>
                          <h4>Text padding <Help topic="padding" /></h4>
                          <SideFields
                            label="padding"
                            values={lettering.padding}
                            onChange={(side, value) =>
                              editLettering(
                                { padding: { ...lettering.padding, [side]: value } },
                                `Label ${side} padding · ${value} mm`,
                              )
                            }
                          />
                        </div>
                      </>
                    )}
                    {panelKind === "walls" && boxTop && (
                      <>
                        {numberField("wallThickness", "Standard wall thickness (mm)", boxTop.wallThickness,
                          (n) => patch({ wallThickness: round(n) }, `Standard wall thickness · ${round(n)} mm`),
                          minWallThickness, seatInset)}
                        <p className="field-note">
                          Shared by Box and Cut-out. Sets the walls, partitions, tab top, supports and transparent bottom.
                          Range {minWallThickness}–{seatInset} mm.
                        </p>
                      </>
                    )}
                    {isWallSide(panelKind) && (
                      <WallEditor params={p} mode={mode} side={panelKind}
                        onChange={(walls, label) => patch({ walls }, label)} />
                    )}
                    {panelKind === "partition" && boxTop && (
                      <>
                        <h4>Partition direction <Help topic="partition" /></h4>
                        <div className="segmented" role="group" aria-label="Partition direction">
                          {(["front-back", "left-right"] as const).map((direction) => {
                            const name =
                              direction === "front-back" ? "Front to back" : "Left to right";
                            return (
                              <button
                                key={direction}
                                aria-pressed={partition.direction === direction}
                                className={partition.direction === direction ? "selected" : ""}
                                onClick={() =>
                                  patch({ partition: { ...partition, direction } }, "Partition · " + name)
                                }
                              >
                                {name}
                              </button>
                            );
                          })}
                        </div>
                        {numberField(
                          partition.direction === "front-back" ? "splitX" : "splitY",
                          partition.direction === "front-back"
                            ? "Position from left (%)"
                            : "Position from front (%)",
                          partition.position,
                          (position) =>
                            patch(
                              { partition: { ...partition, position: round(position) } },
                              "Partition split · " + round(position) + "%",
                            ),
                          10,
                          90,
                        )}
                        {overlap && <div className="field-note grid-warning" role="status">
                          This position overlaps a parallel partition.
                          {freePosition !== undefined && <button className="grid-fit" onClick={() =>
                            patch({partition:{...partition,position:freePosition}}, "Move partition · " + freePosition + "%")
                          }>Move to {freePosition}%</button>}
                        </div>}
                        {!partition.enabled && <p className="field-note">Enable this partition to include it in the model.</p>}
                        <Field topic="wallHeight" label="Wall height">
                          <select
                            value={partition.heightMode ?? "full"}
                            onChange={(e) => patch(
                              { partition: { ...partition, heightMode: e.target.value as typeof partition.heightMode } },
                              "Wall height · " + e.target.selectedOptions[0].text,
                            )}
                          >
                            <option value="full">Full height</option>
                            <option value="custom">Custom</option>
                            <option value="tab" disabled={!boxTop.hasLabel}>Match tab underside</option>
                          </select>
                        </Field>
                        {partition.heightMode === "custom" && boxTop.surfaceOffset > 0 && numberField(
                          "partitionHeight",
                          "Height from floor (mm)",
                          boxTop.partitionHeight,
                          (height) => patch(
                            { partition: { ...partition, height: round(height) } },
                            `Partition height · ${round(height)} mm`,
                          ),
                          Math.min(0.1, boxTop.surfaceOffset),
                          boxTop.surfaceOffset,
                        )}
                        {boxTop.surfaceOffset === 0 ? (
                          <p className="field-note">Add or edit Top edge and increase the surface offset to give the partition height.</p>
                        ) : partition.heightMode === "tab" && (
                          <p className="field-note">
                            {p.label && !boxTop.hasLabel
                              ? "The back is open. This partition uses full height until the label tab is restored."
                              : !p.label
                              ? "Add or enable Label tab to match its underside. The wall currently uses full height."
                              : boxTop.partitionHeight > 0
                                ? `${round(boxTop.partitionHeight)} mm above the inside floor.`
                                : "The tab underside is at or below the floor. Increase the surface offset to show the wall."}
                          </p>
                        )}
                      </>
                    )}
                    {panelKind === "recess" && boxTop && (
                      <>
                        <p className="field-note">
                          Cuts upward into each foot. Choose Bottom in the camera menu to see the opening.
                        </p>
                        <Field topic="matchSides" label="Match side cuts" className="toggle-row">
                          <input type="checkbox" checked={!!recess.matchSides}
                            onChange={(e) => editRecess(
                              { matchSides: e.target.checked },
                              e.target.checked ? "Match side cuts" : "Stop matching side cuts",
                            )} />
                        </Field>
                        <Field topic="matchScoop" label="Match Finger Scoop" className="toggle-row">
                          <input type="checkbox" checked={!!recess.matchScoop}
                            onChange={(e) => editRecess(
                              { matchScoop: e.target.checked },
                              e.target.checked ? "Match Finger Scoop" : "Stop matching finger scoop",
                            )} />
                        </Field>
                        {recess.matchScoop && (
                          <p className="field-note">
                            {!p.scoop ? "Add or enable Finger scoop to trim the front row."
                              : p.walls?.front?.kind === "open" ? "The front is open. The recess keeps its full length."
                              : !boxTop.scoop ? "Increase the surface offset to give the scoop room."
                              : boxTop.recessLayout.frontLength.size < boxTop.recessLayout.length.size
                                ? `Front row trimmed to ${round(boxTop.recessLayout.frontLength.size)} mm at the scoop. The back edge stays fixed.`
                                : "The front row already clears the scoop."}
                          </p>
                        )}
                        {recess.matchSides && !boxTop.recessLayout.width.options.length && !boxTop.recessLayout.length.options.length && (
                          <p className="field-note">Add a transparent or glass window under Box walls to match its opening.</p>
                        )}
                        {(["width", "length"] as const).map((dimension) => {
                          const axis = boxTop.recessLayout[dimension];
                          const label = dimension === "width" ? "Width" : "Length";
                          const key = dimension === "width" ? "widthFrom" : "lengthFrom";
                          return <div key={dimension}>
                            {axis.options.length > 0 && (
                              <Field topic={dimension === "width" ? "recessWidth" : "recessLength"} label={label + " from"}>
                                <select value={axis.side ?? "manual"}
                                  onChange={(e) => editRecess({ [key]: e.target.value }, `Recess ${dimension} · ${e.target.value}`)}>
                                  {axis.options.map(({ side, size }) => (
                                    <option key={side} value={side}>{side[0].toUpperCase() + side.slice(1)} · {round(size)} mm</option>
                                  ))}
                                  <option value="manual">Manual</option>
                                </select>
                              </Field>
                            )}
                            {axis.side ? axis.limited && (
                              <p className="field-note">{label} {round(axis.size)} mm. Adjusted to stay inside the foot.</p>
                            ) : numberField(dimension === "width" ? "recessWidth" : "recessLength", `Recess ${dimension} (mm)`, recess[dimension],
                              (n) => editRecess({ [dimension]: round(n) }, `Recess ${dimension} · ${round(n)} mm`),
                              dimension === "width" ? boxTop.minWidth : boxTop.minLength, boxTop.maxRecessSize)}
                          </div>;
                        })}
                        {recess.material !== "transparent" && (
                          <>
                            {numberField("recessDepth", "Cut depth (mm)", boxTop.depth,
                              (depth) => editRecess(
                                { depth: depth >= boxTop.maxDepth ? undefined : round(depth) },
                                `Recess depth · ${round(depth)} mm`,
                              ),
                              0.1, boxTop.maxDepth)}
                            <p className="field-note">
                              Ceiling thickness {round(boxTop.ceilingZ - boxTop.depth)} mm. Maximum depth {round(boxTop.maxDepth)} mm.
                            </p>
                          </>
                        )}
                        <Field topic="bottomSupport" label="Bottom support">
                          <select value={boxTop.support}
                            onChange={(e) => editRecess(
                              { support: e.target.value as BottomRecess["support"] },
                              "Bottom support · " + e.target.selectedOptions[0].text,
                            )}>
                            <option value="none">None</option>
                            <option value="cross">Cross</option>
                            <option value="vertical">Vertical</option>
                            <option value="horizontal">Horizontal</option>
                          </select>
                        </Field>
                        {boxTop.support !== "none" && (
                          <p className="field-note">
                            {boxTop.support === "cross"
                              ? `Two ${boxTop.wallThickness} mm ribs cross at the center.`
                              : `One ${boxTop.wallThickness} mm rib runs ${boxTop.vertical ? "front to back" : "left to right"}.`}
                          </p>
                        )}
                        <Field topic="ceiling" label="Ceiling material">
                          <select
                            value={recess.material}
                            onChange={(e) => editRecess(
                              { material: e.target.value as BottomRecess["material"] },
                              "Recess ceiling · " + e.target.selectedOptions[0].text,
                            )}
                          >
                            <option value="box">Box color</option>
                            <option value="transparent">Transparent</option>
                            <option value="color">Custom color</option>
                          </select>
                        </Field>
                        {recess.material === "transparent" && (
                          <>
                            {numberField("ceilingOverlap", "Body overlap (mm)", boxTop.ceilingOverlap,
                              (n) => editRecess({ ceilingOverlap: round(n) }, `Body overlap · ${round(n)} mm`),
                              0, boxTop.recessLayout.maxOverlap)}
                            <p className="field-note">
                              {recess.ceilingOverlap === undefined
                                ? "Overlap follows wall thickness."
                                : recess.ceilingOverlap > boxTop.recessLayout.maxOverlap
                                  ? "Overlap reduced to fit the foot."
                                  : "Overlap applies on every side."}
                              {" "}Maximum {boxTop.recessLayout.maxOverlap} mm per side.
                              {" "}Ceiling thickness {boxTop.wallThickness} mm. Cut depth {round(boxTop.depth)} mm.
                            </p>
                            {recess.ceilingOverlap !== undefined && (
                              <button type="button" className="reuse"
                                onClick={() => editRecess({ ceilingOverlap: undefined }, "Match overlap to wall thickness")}>
                                Match overlap to wall thickness
                              </button>
                            )}
                          </>
                        )}
                        {recess.material === "color" && (
                          <Field topic="ceiling" label="Ceiling color">
                            <input type="color" value={recess.color}
                              onChange={(e) => editRecess({ color: e.target.value }, "Change ceiling color")} />
                          </Field>
                        )}
                      </>
                    )}
                    {(panelKind === "magnets" || panelKind === "screws") && (
                      <FootHoleFields params={p} kind={panelKind} change={patch}
                        linked={label => !!bindings?.some(v => v.target?.label === label)} />
                    )}
                    {panelKind === "scoop" && (
                      <p className="field-note">Rounds the inside front of the box so small parts slide up the wall. <Help topic="scoop" /></p>
                    )}
                  </BoxFeatureEditor>
                )}
                {feature && (
                  <div className="panel-section">
                    {feature.suppressed && (
                      <p className="field-note">
                        Suppressed. Enable this operation from its timeline menu to apply it to the model.
                      </p>
                    )}
                    {"depth" in feature && (
                      <>
                        <Field topic="operation" label="Operation">
                          <select
                            value={feature.kind}
                            onChange={(e) =>
                              editFeature(
                                {
                                  ...feature,
                                  kind: e.target.value as Operation["kind"],
                                },
                                "Change operation",
                              )
                            }
                          >
                            <option value="cut">Pocket cut</option>
                            <option value="extrude">Extrude</option>
                          </select>
                        </Field>
                        <Field topic="sourceSketch" label="Source sketch">
                          <select
                            value={feature.sketch}
                            onChange={(e) =>
                              editFeature(
                                { ...feature, sketch: e.target.value },
                                "Change source sketch",
                              )
                            }
                          >
                            {operations
                              .slice(
                                0,
                                editing
                                  ? operations.findIndex((s) => s.id === feature.id)
                                  : undefined,
                              )
                              .map(
                                (s, i) =>
                                  s.kind === "sketch" && usableProfile(s) && (
                                    <option key={s.id} value={s.id}>
                                      {s.name || "Sketch " + (i + 1)}
                                    </option>
                                  ),
                              )}
                          </select>
                        </Field>
                      </>
                    )}
                    {finish && (
                      <>
                        <h4>Edge finish <Help topic="finish" /></h4>
                        <div className="segmented">
                          {(["fillet", "chamfer"] as const).map(kind => (
                            <button key={kind} aria-pressed={kind === finish.kind}
                              className={kind === finish.kind ? "selected" : ""}
                              onClick={() => editFeature({ ...finish, kind }, "Change finish")}>
                              {stepName(kind)}
                            </button>
                          ))}
                        </div>
                        <div className="section-title edge-count">
                          <span>{finishEdges(finish).length} {finish.additionalEdges?.length ? "edges" : "edge"} selected</span>
                          <button className="secondary" onClick={() => {
                            setPanel(finish.kind);
                            setPick("edge");
                          }}>Edit edges</button>
                        </div>
                        <FinishSizeField label={finishLabel} input={input} locked={sizeLocked}
                          setInput={setFinishInput}
                          onBlur={() => {
                            if (typedFinish) editFeature(typedFinish, finishLabel + " · " + typedFinish.size + " mm");
                            setFinishInput(null);
                          }} />
                      </>
                    )}
                    {(feature.kind === "push" || feature.kind === "pattern") &&
                      <SolidFields value={feature} items={items} edit={editFeature} locked={bindings?.map(v=>v.target!.label)??[]} />}
                    {"depth" in feature && <PocketFields operation={feature.kind} value={feature.pocket}
                      onChange={(pocket, label) => editFeature({ ...feature, pocket }, label)}
                      depth={feature.depth} maxDepth={Number.MAX_SAFE_INTEGER}
                      locked={!!bindings?.some(v => v.target?.label === "Depth")}
                      onDepth={depth => editFeature({ ...feature, depth }, "Depth · " + depth + " mm")} />}
                    <div className="feature-actions">
                      {pending&&<button className="secondary" onClick={() => setFeature(null)}>Cancel</button>}
                      {editing && !usesSketch(items,feature.id) && (
                        <button
                          className="secondary"
                          onClick={() => {
                            update(
                              withSteps(doc,operations.filter(s=>s.id!==feature.id)),
                              "Remove " + stepName(feature.kind).toLowerCase(),
                            );
                            setFeature(null);
                          }}
                        >
                          Remove feature
                        </button>
                      )}
                      {pending&&<button
                        className="action push"
                        disabled={
                          busy || !!error || (!!finish && !validSize) || (feature.kind==="push"?feature.distance===0:feature.kind==="pattern"?false:("depth" in feature ? feature.depth : feature.size) <= 0)
                        }
                        onClick={() => {
                          if (editing) {
                            const changes = featureHistory!.entries
                              .slice(1, featureHistory!.index + 1)
                              .map(({ label, value }) => ({
                                label,
                                value: withSteps(doc,operations.map(s=>s.id===feature.id?value:s)),
                              }));
                            commit(changes);
                            setNote("");
                          } else {
                            update(
                              withSteps(doc,[...operations,feature]),
                              "Add " + stepName(feature.kind).toLowerCase(),
                            );
                          }
                          setFeature(feature);
                        }}
                      >
                        Apply feature
                      </button>}
                    </div>
                    {pending && <p className="field-note">Apply or cancel these changes to select another feature.</p>}
                  </div>
                )}
                </>}
              </>)}
            </FeatureTimeline>
          )}
          <div className="summary-box">
            <div className="eyebrow">
              <Ruler size={14} /> {overview ? "LAYOUT SIZE" : part ? "PART SIZE" : "MODEL ENVELOPE"}
            </div>
            <div className="size-row">
              {["Width", "Depth", "Height"].map((n, i) => (
                <div key={n}>
                  <b>{size ? size[i] : "—"}</b>
                  <span>
                    {n} <small>/ mm</small>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </aside>
        <div className="workspace">
          <Viewport
            layoutContext={layoutEdit?.inPlace ? context : undefined}
            placements={placement?.items}
            onMove={moveActive ? moveModule : undefined}
            finishMove={() => setMoving(false)}
            tools={!moveActive && !overview && !meshOnly && !sketch&&<ModelTools {...toolProps}/>}
            probes={probes} section={section} measuring={panel==="measure"}
            dimensions={dimensions}
            onDimension={pickingFinish ? (_, n, commit) => {
              setDragSize(commit ? null : n);
              if (commit) setFinishInput(String(n));
            } : editDimension}
            cancelDimension={() => pickingFinish ? setDragSize(null) : setDirect(null)}
            adjusting={!!direct}
            validating={!!direct?.commit}
            mesh={reference.view}
            thumbnailKey={!layoutEdit && ready && displayed === doc && !direct && !part && !linked.error
              ? metadata.thumbnailKey : undefined}
            onThumbnail={metadata.setImage}
            finishPreview={live.mesh ?? (busy ? appliedPreview : undefined)}
            project={displayed}
            inspect={overview ? ready && !exporting : !moveActive && canInspect}
            detail={detail}
            detailTitle={panelTitle}
            onShowAll={() => setView(null)}
            onContext={(anchor) => { if (canInspect) setMenu(anchor); }}
            pointedTitle={overview && pointed !== null ? mesh?.layout?.[Number(pointed)]?.name : pointedItem?.title}
            onPoint={setPointed}
            onFeature={selectGeometry}
            sketchPreview={moveActive ? null : sketchPreview}
            featureId={overview ? pointed : !moveActive && !meshOnly && ready && !pick && !sketch && !pending ? highlightId : null}
            pick={ready && exact ? pick : null}
            chain={pickingFinish ? chain : "off"}
            selectedEdges={selectedEdges}
            cancel={closePanel}
            onPick={selected}
            busy={busy || live.busy}
            error={error || live.error || ""}
            title={overview ? "All parts" : part?.name || p.baseName || (doc.stock ? stockNames[doc.stock.kind] : titles[mode])}
            subtitle={overview ? (project.parts!.length + 1) + " parts · spaced for viewing" :
              doc.stock ? stockNames[doc.stock.kind] + " · mm" :
              `${p.cols} × ${p.rows} cells${mode === "grid" ? "" : " · " + p.units + "U"}${footprint ? " · " + footprint : ""}`}
          />
          {sketch && (
            <Suspense fallback={<div className="sketch-loading" role="status">Opening sketch…</div>}>
              <SketchEditor
                sketch={sketch}
                optionsContainer={sketchOptions}
                onClose={() => setSketch(null)}
                params={preset}
                mode={mode}
                boxCenter={moduleCenterInSketch(sketch.face, preset, mode)}
                editing={editing}
                requiresProfile={operations.some(
                  (step) => "sketch" in step && step.sketch === sketch.id,
                )}
                onSave={saveSketch}
              />
            </Suspense>
          )}
        </div>
      </main>
      {menu && !modalOpen && !sketch && !rolling && !pending && (
        <FeatureMenu
          items={items}
          anchor={menu}
          close={() => setMenu(null)}
          rename={() => setMenu({ ...menu, rename: true })}
          rollback={rollTo}
          select={editItem}
          act={manageItem}
          view={canFrame ? showFeature : undefined}
          viewing={detail?.id === menu.id ? (detail.isolated ? "isolated" : "focused") : undefined}
        />
      )}
      <footer className="status-bar" inert={modalOpen}>
        <span>
          <i className={"light " + (busy || error || live.busy || live.error ? "pending" : "")} />
          {live.error ? "Build needs attention" : live.busy ? "Updating preview" : direct ? (direct.commit ? "Checking " : "Adjusting ") + direct.label : sketch ? "Editing sketch" : pending ? "Editing feature" : busy
            ? (meshOnly ? "Building mesh" : exact ? "Building editable faces" : "Updating preview")
            : error
              ? "Build needs attention"
              : rolling ? "Rollback preview · " + (cursor+1) + " / " + items.length
              : exporting ? "Building " + formatName(exporting) + " for download" : note || (exact ? "Model ready" : "Preview ready")}
        </span>
        {!direct && !sketch && !pending && !rolling && (
          <span className="save-status">
            {saveStatus === "Saved locally" && <Check size={12} />}
            {layoutEdit ? "Editing layout copy" : saveStatus}
          </span>
        )}
        <div className="model-stats push">
          <span>
            <Box size={12} />
            {ready && mesh
              ? ((live.mesh ?? mesh).triangles.length / 3).toLocaleString() + " triangles"
              : "— triangles"}
          </span>
          <i className="status-divider" />
          <span>Units: mm</span>
        </div>
        <span className="project-badges">
          <a
            href="https://opensource.org/license/mit"
            target="_blank"
            rel="noopener noreferrer"
            title="Read the MIT License (opens in a new tab)"
          >
            <img src="./license-mit.svg" alt="License: MIT" width="82" height="20" />
          </a>
          <RepoBadge />
        </span>
      </footer>
      {help && (
        <div className="scrim">
          <section className="small-dialog" role="dialog" aria-modal="true" aria-labelledby="help-title">
            <header>
              <h2 id="help-title">Gridform help</h2>
              <button
                autoFocus
                className="icon-btn"
                aria-label="Close help"
                onClick={() => setHelp(false)}
              >
                <X />
              </button>
            </header>
            <h3>Navigate the viewport</h3>
            <p>
              Drag to orbit, scroll to zoom, or use the hand tool to pan. Choose
              Top or Bottom from the camera menu to inspect a face.
              Right-click a feature on the model or in the timeline. Focus feature
              centers it in the model. Isolate feature shows just its surfaces or
              sketch outline. Choose Show all or press Escape to return.
            </p>
            <h3>Import parts</h3>
            <p>
              Choose Import or Add part to bring STEP solids, STL meshes or 3MF objects into this model.
              Select a part to change its placement. Turn on Show main body to check alignment.
              Subtract and Join create a separate result and keep both originals.
            </p>
            <h3>Add features</h3>
            <p>
              Choose Add feature in the timeline and select a feature in the side panel.
              Open a timeline entry to change its settings. Hover over a question mark or focus it
              with Tab to see an illustrated example. Click or tap to keep it open. Press Escape
              or click outside to close it. Select the entry again to collapse it. Right-click or use its
              three-dot menu to rename, duplicate, move, suppress or delete it.
              Drag a feature to reorder it. Add or duplicate a partition to create more compartments.
              Each side can have its own wall pattern or window.
            </p>
            <h3>Edit dimensions in the viewport</h3>
            <p>
              Drag a teal dimension along its arrow or click it to enter a value.
              Hold Shift for finer steps. Escape cancels a drag and Undo restores the previous value.
              Use Apply feature to keep changes to cuts, extrusions, face edits, patterns and edge finishes.
              Toggle dimensions hides both the handles and the gray reference measurements.
            </p>
            <h3>Solid operations</h3>
            <p>
              Choose Push/Pull and pick a flat face. Positive distances add material and negative
              distances remove it. Hold Shift to bypass snapping. For Fillet or Chamfer, click edges to toggle them.
              Chain follows tangent edges or a face loop. Adjust the radius or distance
              in the live preview, then choose Apply feature. Feature pattern repeats a cut, extrusion, face edit
              or edge finish in a line, around an axis or across a mirror plane.
            </p>
            <h3>Measure and section</h3>
            <p>
              Measure compares two picked locations and reports minimum clearance between their faces
              or edges. Pick a circular edge for its radius. Section view reveals the interior along
              X, Y or Z. Drag the slider or type a position and use Flip direction to see the other side.
              Both tools leave the printed model unchanged.
            </p>
            <h3>Link dimensions</h3>
            <p>
              Open Parameters and add named variables. Use names in expressions such as
              {" "}gridPitch - gap. Choose the dimension each expression drives and apply the table.
              Choose Variable only to release a dimension.
            </p>
            <h3>Inspect the model</h3>
            <p>
              Click the model to open a feature’s settings. Hover over the model or the
              timeline to highlight the matching entry and geometry. Select an entry to see
              warnings and links to related features. Drag the orange handle or choose
              Roll back here to preview an earlier stage. Press Escape to return to the full design.
              Delete or Backspace removes the selected feature or selected sketch shapes.
              Use Undo to restore them.
            </p>
            <h3>Sketch on a face</h3>
            <p>
              In any module, choose Add feature → New sketch. Click a face, draw a profile and
              enter its dimensions. Line and Arc each draw one edge. Join endpoints
              to shade a closed profile, or use Polyline for a connected path.
              Curved faces use a tangent plane at the
              point you click. Choose Pocket cut, Extrude or Sketch only, then select a new
              face to continue. Select a sketch in the timeline to preview it on the model,
              then choose Edit sketch to change the drawing.
            </p>
            <h3>Export for CAD</h3>
            <p>
              Choose Export → SolidCraft for an editable .sc design. Change dimensions in
              Parameters or open a sketch in the SolidCraft timeline. Edit label text
              through Lettering. Check its fit because SolidCraft uses its own font.
              Choose Export → STEP for the finished solid.
              Choose Export → JSON to keep editable Gridform sketches and parameters.
            </p>
            <h3>Export a print</h3>
            <p>
              Choose Export → 3MF for multicolor printing. In your slicer, expand
              the model and assign a filament to the box, top edge, label tab, tab supports, recess ceiling, transparent windows, lettering, or
              individual sketch extrusions. Choose Export → STL for a single mesh.
            </p>
          </section>
        </div>
      )}
    </div>
    </HelpProvider>
  );
}
