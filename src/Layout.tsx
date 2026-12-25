import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive, ArrowLeft, Ban, Box, Check, ChevronDown, ChevronRight, Copy, Eye, EyeOff, Layers3, LoaderCircle, Lock,
  LockOpen, Pencil, Plus, Search, Trash2, Blend, X, Cuboid, RotateCw, Scissors,
} from "lucide-react";
import { MainNavigation, type StartView } from "./Brand";
import { ModuleButtons, ModuleIcon, typeNames } from "./ModuleButtons";
import { HistoryControls } from "./HistoryControls";
import { historyShortcut, recordChanges, restoreRevision, startHistory, type ChangeHistory } from "./history";
import { footprintLabel, initialProject, modelSize, uid, type ModelMesh, type Mode, type Project } from "./model";
import { mainBody } from "./modelParts";
import { dimensions } from "./templateInfo";
import { evaluateTable } from "./modelParameters";
import { matchesModel } from "./modelTags";
import { savedCard, templates, type Card } from "./modelCatalog";
import { ModelThumbnail } from "./ModelThumbnail";
import { libraryModels, newModel, readLayouts, writeLayouts, type Model } from "./projectStorage";
import {
  flushWallLayout, layoutBounds, layoutCells, moveBlocker, outside, placeNew, removeInstance, rotatePlacement, supportIds,
  type Instance, type Surface, type Layout, type LayoutWorkspace as Workspace,
} from "./layoutPlacement";
import { layoutMeshes } from "./layoutMeshes";
import { LayoutViewport } from "./LayoutViewport";
import { SplitGridDialog } from "./SplitGridDialog";
import { buildSplit } from "./splitGrid";
import "./layout.css";

const ModuleEditor = lazy(async () => ({ default: (await import("./App")).App }));

type Props = {
  current?: Model;
  onOpen: (model: Model) => void;
  onNavigate: (view: StartView) => void;
};
function blank(layouts: Layout[]): Layout {
  let n = 1;
  while (layouts.some(l => l.name === "Layout " + n)) n++;
  return { id: uid(), name: "Layout " + n, items: [],
    surface: { kind: "table", width: 340, depth: 255, height: 80 } };
}

function revision(model: Model) {
  return model.history.entries[model.history.index].value;
}

function sourceCard(model: Model, section: string): Card {
  const project = revision(model);
  return { id: model.id, name: model.name, section, mode: project.mode,
    tags: model.tags, size: dimensions(project).size, extraCount: project.parts?.length ?? 0, load: () => model };
}

function ModulePicker({ current, onAdd, close, busy }: {
  current?: Model; onAdd: (card: Card) => void; close: () => void; busy: string;
}) {
  const [query, setQuery] = useState("");
  const [saved, setSaved] = useState<Card[]>([]);
  const [error, setError] = useState("");
  const [limit, setLimit] = useState(20);
  const defaults = useMemo(() => (["grid", "box", "custom"] as const).map(mode =>
    sourceCard(newModel(typeNames[mode], { ...initialProject(), mode }), "Standard")), []);
  useEffect(() => {
    libraryModels().then(entries => setSaved(entries.filter(entry => entry.id !== current?.id)
      .map(entry => savedCard(entry, "Saved")))).catch(() => setError("Saved models unavailable."));
  }, [current]);
  const cards: Card[] = [...(current ? [sourceCard(current, "Current model")] : []), ...saved, ...defaults, ...templates];
  const matches = cards.filter(c => matchesModel(c, query, "") ||
    (c.mode && typeNames[c.mode].toLowerCase().includes(query.trim().toLowerCase())));
  return (
    <div className="layout-picker">
      <div className="layout-search">
        <Search size={16} />
        <input type="search" autoFocus={window.matchMedia("(pointer:fine)").matches} aria-label="Search modules" placeholder="Search modules or tags"
          value={query} onChange={e => { setQuery(e.target.value); setLimit(20); }}
          onKeyDown={e => {
            if (e.key === "Escape") close();
            if (e.key === "Enter" && matches.length && !busy) onAdd(matches[0]);
          }} />
        <button title="Close search" aria-label="Close search" onClick={close}><X size={16} /></button>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="layout-results">
        {!matches.length && <p>No matching modules</p>}
        {matches.slice(0, limit).map(c => (
          <button key={c.id} disabled={!!busy} onClick={() => onAdd(c)} title={"Add " + c.name}>
            <span className="layout-thumb">
              <ModelThumbnail id={c.id} thumbnailKey={c.thumbnailKey} src={c.preview}
                fallback={<ModuleIcon mode={c.mode ?? "box"} />} />
            </span>
            <span><strong>{c.name}</strong><small>{c.collection ? "Template" : c.section} · {c.size}
              {c.extraCount ? " · Main body" : ""}</small></span>
            {busy === c.id ? <LoaderCircle size={16} /> : <Plus size={16} />}
          </button>
        ))}
        {matches.length > limit && <button onClick={() => setLimit(limit + 20)}>Show more <ChevronDown size={16} /></button>}
      </div>
    </div>
  );
}

function TableIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2" y="5" width="20" height="4" rx="1" />
    <path d="M5 9v10m14-10v10M5 13h14" />
  </svg>;
}

const surfaces = {
  drawer: { name: "Drawer", icon: Archive },
  table: { name: "Table", icon: TableIcon },
  none: { name: "None", icon: Ban },
};

function SurfaceControls({ value, change }: { value: Surface; change: (s: Surface) => void }) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const { name, icon: Icon } = surfaces[value.kind];
  useEffect(() => {
    if (!open) return;
    function outside(event: Event) {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  return (
    <div className="layout-surface">
      <div className="surface-picker" ref={menu} onKeyDown={e => {
        if (e.key === "Escape" && open) close();
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
        e.preventDefault();
        if (!open) return setOpen(true);
        const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>(".surface-options button"));
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next = index < 0 ? buttons.findIndex(b => b.ariaPressed === "true")
          : (index + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
        buttons[next]?.focus();
      }}>
        <button ref={trigger} className="surface-trigger" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon /><span>Surface: <b>{name}</b></span><ChevronDown className="push" />
        </button>
        {open && <div className="surface-options" role="group" aria-label="Surface">
          {(["drawer", "table", "none"] as const).map(kind => {
            const { name, icon: ChoiceIcon } = surfaces[kind];
            return <button key={kind} aria-pressed={kind === value.kind} onClick={() => {
              if (value.kind !== kind) change({ ...value, kind });
              close();
            }}>
              <ChoiceIcon />{name}{kind === value.kind && <Check className="push" />}
            </button>;
          })}
        </div>}
      </div>
      {value.kind === "drawer" && <div className="drawer-size" role="group" aria-label="Inside dimensions in millimeters">
        {(["width", "depth", "height"] as const).map(axis =>
          <label key={axis} title={"Drawer " + axis + " (mm)"}>
            {axis[0].toUpperCase()}
            <input key={value[axis]} type="number" step="any" min="1" max="5000" aria-label={"Drawer " + axis}
              defaultValue={value[axis]} onFocus={e => e.currentTarget.select()}
              onKeyDown={e => {
                if (e.key === "Escape") e.currentTarget.value = String(value[axis]);
                if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
              }}
              onBlur={e => {
                const n = e.currentTarget.valueAsNumber;
                if (n >= 1 && n <= 5000 && n !== value[axis]) change({ ...value, [axis]: n });
                else e.currentTarget.value = String(value[axis]);
              }} />
          </label>)}
        <span>mm</span>
      </div>}
    </div>
  );
}

function ModuleRow({ item, selected, support, overflow, select, toggle, edit, split, rotate, duplicate, remove }: {
  item: Instance; selected: boolean; support?: string; overflow: boolean; select: () => void;
  toggle: (key: "locked" | "visible" | "wireframe" | "transparent") => void;
  edit: (inPlace: boolean) => void;
  split: () => void; rotate: () => void;
  duplicate?: () => void; remove: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (expanded) row.current?.scrollIntoView({ block: "nearest" });
  }, [expanded]);
  const { cols, rows } = layoutCells(item);
  const units = item.project.presets[item.project.mode].units;
  const cells = cols + " × " + rows + (item.project.mode === "grid"
    ? (cols * rows === 1 ? " cell" : " cells") : " · " + units + "U");
  const size = cells + " · " + footprintLabel(modelSize(layoutBounds(item)));
  const splitReason = item.locked ? "Unlock the grid to split it" :
    cols === 1 && rows === 1 ? "A split needs at least two cells" : "";
  return (
    <li ref={row} className="layout-row" aria-current={selected}>
      <div className="layout-main-row">
        <button className="layout-select" aria-expanded={expanded}
          title={item.name + " · " + size + (support ? " · On " + support : "")}
          onClick={() => {
            select();
            setExpanded(!expanded);
          }}>
          <ChevronRight className="layout-chevron" size={14} />
          <ModuleIcon mode={item.project.mode} />
          <span><strong>{item.name}</strong><small>{size}</small></span>
        </button>
        <div className="layout-actions">
          {([
            ["locked", "Lock", item.locked ? Lock : LockOpen],
            ["visible", "Visible", item.visible ? Eye : EyeOff],
            ["wireframe", "Wireframe", item.wireframe ? Cuboid : Box],
            ["transparent", "Transparent", Blend],
          ] as const).map(([key, label, Icon]) =>
            <button key={key} title={label} aria-label={label + " " + item.name} aria-pressed={item[key]}
              onClick={() => toggle(key)}><Icon /></button>)}
        </div>
      </div>
      {overflow && <small className="layout-warning">Exceeds drawer dimensions</small>}
      {expanded && <>
        {(support || !!item.rotation) && <small className="layout-support">
          {[support && "On " + support, item.rotation && item.rotation + "° clockwise"].filter(Boolean).join(" · ")}
        </small>}
        <div className="layout-edit-actions">
          <button aria-label={"Edit " + item.name} onClick={() => edit(false)}><Pencil />Edit</button>
          {item.project.mode === "grid" && !item.project.stock &&
            <button aria-label={"Split " + item.name} title={splitReason || "Split base grid"}
              disabled={!!splitReason} onClick={split}><Scissors />Split</button>}
          <button className="edit-in-place" aria-label={"Edit in place " + item.name} onClick={() => edit(true)}>
            <Layers3 />Edit in place
          </button>
          <button className="module-command" disabled={item.locked}
            title={item.locked ? "Unlock to rotate" : "Rotate 90° clockwise"}
            aria-label={"Rotate " + item.name + " 90° clockwise"} onClick={rotate}><RotateCw /></button>
          <button className="module-command" disabled={!duplicate} title="Duplicate"
            aria-label={"Duplicate " + item.name} onClick={duplicate}><Copy /></button>
          <button className="module-command" title="Remove" aria-label={"Remove " + item.name} onClick={remove}>
            <Trash2 />
          </button>
        </div>
      </>}
    </li>
  );
}

export default function LayoutPage(props: Props) {
  const [initial, setInitial] = useState<Workspace>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    function empty() {
      const first = blank([]);
      setInitial({ active: first.id, layouts: [first] });
    }
    readLayouts().then(data => {
      if (!data) return empty();
      if (!data.layouts.some(l => l.id === data.active) ||
          data.layouts.some(l => !l.surface || !Array.isArray(l.items)))
        throw Error("Unreadable layout");
      setInitial(data);
    }).catch(() => {
      // Do not overwrite an unreadable workspace with an empty one.
      setFailed(true);
      empty();
    });
  }, []);
  return initial ? <LayoutEditor {...props} initial={initial} failed={failed} /> : <p role="status">Opening layouts…</p>;
}

function LayoutEditor({ current, onOpen, onNavigate, initial, failed }: Props & { initial: Workspace; failed: boolean }) {
  const [history, setHistory] = useState<ChangeHistory<Workspace>>(() => startHistory("Open layout", initial));
  const workspace = history.entries[history.index].value;
  const { active, layouts } = workspace;
  const [meshes, setMeshes] = useState(() => new Map<Project, ModelMesh>());
  const saved = layouts.find(l => l.id === active)!;
  const layout = useMemo(() => flushWallLayout(saved, meshes), [saved, meshes]);
  const { items, surface } = layout;
  const [selected, select] = useState<string>();
  const [picker, setPicker] = useState(!items.length);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState(failed ? "Session only" : "Saved locally");
  const [builder] = useState(layoutMeshes);
  const [editing, setEditing] = useState<{ item: Instance; model: Model; inPlace: boolean }>();
  const [splitting, setSplitting] = useState<Instance>();
  const context = useMemo(() => editing && { layout, item: editing.item, meshes }, [layout, editing, meshes]);
  const list = useRef<HTMLUListElement>(null);
  const inspector = useRef<HTMLElement>(null);

  useEffect(() => () => builder.dispose(), [builder]);
  useEffect(() => {
    let canceled = false;
    for (const item of saved.items) {
      if (meshes.has(item.project)) continue;
      builder.load(item.project).then(mesh => {
        if (!canceled) setMeshes(prev => new Map(prev).set(item.project, mesh));
      }).catch(e => { if (!canceled) setError(item.name + " · " + e.message); });
    }
    return () => { canceled = true; };
  }, [builder, saved.items]);
  useEffect(() => {
    if (failed) return;
    let active = true;
    setStatus("Saving…");
    writeLayouts(workspace).then(() => { if (active) setStatus("Saved locally"); },
      () => { if (active) setStatus("Session only"); });
    return () => { active = false; };
  }, [workspace, failed]);
  useEffect(() => {
    list.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }, [selected, picker, editing]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      const delta = historyShortcut(e);
      if (editing || splitting || busy || !delta) return;
      e.preventDefault();
      setHistory(h => restoreRevision(h, h.index + delta));
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [busy, editing, splitting]);

  function commit(value: Workspace, label: string) {
    setHistory(h => recordChanges(h, [{ label, value }]));
  }
  function change(patch: Partial<Layout>, label: string) {
    commit({ active, layouts: layouts.map(l => l.id === active ? { ...layout, ...patch } : l) }, label);
  }
  function switchLayout(next: Layout, all: Layout[], label: string) {
    select(undefined);
    setPicker(!next.items.length);
    setError("");
    commit({ active: next.id, layouts: all }, label);
  }
  function create() {
    const next = blank(layouts);
    switchLayout(next, [...layouts, next], "New layout");
  }
  function rename() {
    const name = prompt("Layout name", layout.name)?.trim();
    if (!name || name === layout.name) return;
    if (layouts.some(l => l.name === name)) return setError("That layout name is already in use.");
    change({ name }, "Rename layout");
  }
  function removeLayout() {
    if (!confirm("Delete “" + layout.name + "” and its placements?")) return;
    const all = layouts.filter(l => l.id !== active);
    if (!all.length) all.push(blank([]));
    switchLayout(all[0], all, "Delete layout");
  }
  function rotate(item: Instance) {
    select(item.id);
    const next = rotatePlacement(items, item, surface);
    if (!next) return setError(moveBlocker(items, item) ?? "No room to rotate this stack. Move it to a clear space first.");
    setError("");
    change({ items: next }, "Rotate " + item.name + " 90°");
  }
  function insert(name: string, project: Project, mesh: ModelMesh, rotation: Instance["rotation"] = 0) {
    const id = uid();
    let label = name;
    for (let i = 2; items.some(m => m.name === label); i++) label = name + " (" + i + ")";
    const item = placeNew(items, {
      id, name: label, project, bounds: mesh.bounds, rotation, x: 0, y: 0, z: 0,
      locked: false, visible: true, transparent: false, wireframe: false,
    }, surface);
    setMeshes(prev => new Map(prev).set(project, mesh));
    change({ items: [...items, item] }, "Add " + label);
    setPicker(false);
    select(id);
  }
  async function add(card: Card) {
    setBusy(card.id);
    setError("");
    try {
      const body = mainBody(revision(await card.load()));
      const rows = body.parameters?.[body.mode];
      const project = rows?.length ? evaluateTable(body, rows).doc : body;
      insert(card.name, project, await builder.load(project));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open this module.");
    } finally { setBusy(""); }
  }
  function openMode(mode: Mode) {
    if (current && revision(current).mode === mode) onOpen(current);
    else onOpen(newModel(undefined, { ...initialProject(), mode }));
  }
  if (editing && context) return (
    <Suspense fallback={<p role="status">Opening editor…</p>}>
      <ModuleEditor model={editing.model} onOpen={onOpen} onNavigate={onNavigate} onLayout={() => setEditing(undefined)}
        layoutEdit={{
          context, inPlace: editing.inPlace,
          toggle: () => setEditing({ ...editing, inPlace: !editing.inPlace }),
          cancel: () => setEditing(undefined),
          apply(next, mesh) {
            const updated = next.find(m => m.id === editing.item.id)!;
            setMeshes(prev => new Map(prev).set(updated.project, mesh));
            change({ items: next }, "Edit " + editing.item.name);
            setEditing(undefined);
          },
        }} />
    </Suspense>
  );
  return (
    <div className="app-shell layout-shell">
      <header className="app-header">
        <MainNavigation onNavigate={onNavigate} />
        <ModuleButtons mode="layout" onSelect={openMode} onLayout={() => select(undefined)} />
        <div className="header-actions">
          <HistoryControls history={history} disabled={!!busy} onRestore={i => setHistory(restoreRevision(history, i))} />
          {current && <button className="layout-back" onClick={() => onOpen(current)}><ArrowLeft size={16} />Back to model</button>}
          <button className="action" disabled={!!busy} onClick={create}><Plus size={16} />New layout</button>
        </div>
      </header>
      <main className="workbench">
        <aside ref={inspector} className="inspector layout-inspector" aria-label="Layout settings">
          <div className="layout-title" inert={!!busy}>
            <Layers3 size={18} />
            <select aria-label="Choose layout" value={active} onChange={e =>
              switchLayout(layouts.find(l => l.id === e.target.value)!, layouts, "Switch layout")}>
              {layouts.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
            <button title="Rename layout" aria-label="Rename layout" onClick={rename}><Pencil size={15} /></button>
            <button title="Delete layout" aria-label="Delete layout" onClick={removeLayout}><Trash2 size={15} /></button>
          </div>
          <div inert={!!busy}>
            <SurfaceControls value={surface} change={s => change({ surface: s }, "Change surface")} />
          </div>
          <div className="layout-modules">
            <h3>Modules ({items.length})</h3>
            <button className="action" disabled={!!busy} aria-expanded={picker} onClick={() => {
              if (picker) inspector.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
              else setPicker(true);
            }}>
              <Plus size={15} />Add module
            </button>
          </div>
          {error && <div role="alert" className="layout-error">{error}
            <button aria-label="Dismiss error" onClick={() => setError("")}><X size={15} /></button></div>}
          {picker && <ModulePicker current={current} onAdd={add} busy={busy} close={() => setPicker(false)} />}
          <ul ref={list} className="layout-list" inert={!!busy}>
            {items.map(item => <ModuleRow key={item.id} item={item} selected={selected === item.id}
              select={() => select(item.id)} support={supportIds(item).map(id => items.find(m => m.id === id)?.name).join(", ")}
              overflow={outside(item, surface)}
              split={() => {
                select(item.id);
                setPicker(false);
                setSplitting(item);
              }}
              toggle={key => {
                select(item.id);
                change({ items: items.map(m => m === item ? { ...m, [key]: !m[key] } : m) }, "Toggle " + key);
              }}
              edit={inPlace => {
                select(item.id);
                setPicker(false);
                setEditing({ item, inPlace, model: {
                  id: item.id, name: item.name, tags: [], history: startHistory("Open module", item.project),
                } });
              }}
              rotate={() => rotate(item)}
              duplicate={meshes.has(item.project) ? () => insert(item.name, item.project, meshes.get(item.project)!, item.rotation) : undefined}
              remove={() => {
                change({ items: removeInstance(items, item, surface) }, "Remove " + item.name);
                if (items.length === 1) setPicker(true);
              }} />)}
          </ul>
          <div className="layout-status" role="status">
            {busy ? "Building module…" : items.some(m => !meshes.has(m.project)) && !error ? "Loading modules…" :
              <>{status === "Saved locally" && <Check size={14} />}{status}</>}
          </div>
        </aside>
        <div className="layout-canvas" inert={!!busy}>
          <LayoutViewport key={active} items={items} meshes={meshes} surface={surface} selected={selected}
            select={select} rotate={rotate} move={next => change({ items: next }, "Move module")} />
        </div>
      </main>
      {splitting && <SplitGridDialog base={splitting} items={items} close={() => setSplitting(undefined)}
        apply={async plan => {
          const result = await buildSplit(items, splitting, plan, builder.load);
          setMeshes(prev => new Map([...prev, ...result.meshes]));
          change({ items: result.items }, "Split " + splitting.name);
          select(result.selected);
          setSplitting(undefined);
        }} />}
    </div>
  );
}
