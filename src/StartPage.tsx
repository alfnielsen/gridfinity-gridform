import { fileStem, importTypes, partFile, processParts } from "./importParts";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight, Box, Boxes, ChevronDown, Clock3, DraftingCompass, Download, Grid2X2,
  Copy, FolderOpen, LayoutGrid, ListFilter, Plus, Search, Tags, Upload, X,
} from "lucide-react";
import { MainNavigation, VersionSwitch, type StartView } from "./Brand";
import { otherVersion } from "./channel";
import { initialProject, type Mode } from "./model";
import { ModuleButtons, typeNames } from "./ModuleButtons";
import { ModelThumbnail } from "./ModelThumbnail";
import { validateModel } from "./importModel";
import { isNewModel } from "./modelFile";
import { matchesModel, normalizeTags } from "./modelTags";
import { previewKey, type TemplateInfo } from "./templateInfo";
import {
  importModel, libraryModels, newModel, openModel, otherVersionModels, recentModels,
  tryOtherVersionModel, type LibraryEntry, type Model,
} from "./projectStorage";
import { collectionGroups, matchesCollection, starterCollections } from "./templateCollections";
import "./startPage.css";

const starterIcons = { custom: DraftingCompass, "base-grid": Grid2X2, boxes: Box, complex: Boxes };
const homeSections = [
  { id: "recent", title: "Recent", icon: Clock3 },
  ...starterCollections.map(([id, title]) => ({ id, title, icon: starterIcons[id] })),
];

const collections = [
  ["everyday", "Everyday essentials"],
  ["electronics", "Charging and electronics"],
  ["desk", "Desk and school"],
  ["kitchen", "Kitchen drawers"],
  ["pantry", "Pantry and coffee"],
  ["bathroom", "Personal care"],
  ["household", "Household maintenance"],
  ["tools", "Tools and repairs"],
  ["crafts", "Crafts and sewing"],
  ["games", "Games and toys"],
];

const librarySections = [
  { id: "saved", title: "Saved models", icon: FolderOpen },
  ...(otherVersion ? [{ id: "other", title: "From " + otherVersion.name, icon: Copy }] : []),
  { id: "templates", title: "Templates", icon: LayoutGrid },
];

type Card = {
  id: string;
  section: string;
  name: string;
  tags: string[];
  mode?: Mode;
  size: string;
  cols?: number;
  rows?: number;
  extraCount: number;
  timestamp?: string;
  preview?: string;
  thumbnailKey?: string;
  parts?: string;
  collection?: string;
  load: () => Model | Promise<Model>;
};

const files = import.meta.glob("./models/*/*.json", { import: "default" });
const metadata = import.meta.glob<TemplateInfo>("./models/*/*.json", { eager: true, query: "?card", import: "default" });
const parts = import.meta.glob<string>("./models/*/*.zip", { eager: true, query: "?url&no-inline", import: "default" });
const previews = import.meta.glob<string>("./models/*/*.webp", { eager: true, import: "default" });

async function loadTemplate(path: string) {
  return validateModel(await files[path]());
}

const templates = Object.entries(metadata).sort(([a], [b]) => a.localeCompare(b)).map(([path, info]) => {
  const collection = path.split("/")[2];
  return {
    ...info, id: path, section: homeSections.some(({ id }) => id === collection) ? collection : "collections",
    collection,
    parts: parts[path.replace(/\.json$/, ".zip")],
    preview: previews[path.replace(/\.json$/, ".webp")],
    load: async () => {
      const { name, project, timestamp, tags } = await loadTemplate(path);
      return newModel(name, project, timestamp, tags);
    },
  } satisfies Card;
});

function originalParts(model: Pick<Model, "timestamp" | "tags">) {
  if (!model.timestamp || !model.tags.includes("extra-parts")) return;
  return templates.find(card => card.timestamp === model.timestamp && card.extraCount);
}

// Older template copies stored only the main body. An explicit empty list
// means the user removed the last accessory and must stay empty.
export async function withOriginalParts(model: Model): Promise<Model> {
  const template = originalParts(model);
  if (!template || model.history.entries[model.history.index].value.parts !== undefined) return model;
  const { project: source } = await loadTemplate(template.id);
  const parts = source.parts;
  const entries = model.history.entries.map(entry => entry.value.parts !== undefined ? entry : {
    ...entry, value: { ...entry.value, parts, partNotes: source.partNotes },
  });
  return { ...model, history: { ...model.history, entries } };
}

function savedCard(model: LibraryEntry, section = "saved"): Card {
  // Only reuse a template render while it still represents the saved design.
  const key = model.thumbnailKey ?? (model.project && previewKey(model.project));
  const source = templates.find(card => card.timestamp === model.timestamp && card.previewKey === key);
  return {
    ...model, section, preview: source?.preview, thumbnailKey: section === "other" ? undefined : model.thumbnailKey,
    size: model.dimensions?.size ?? "Saved model", cols: model.dimensions?.cols, rows: model.dimensions?.rows,
    extraCount: model.project?.parts?.length ?? originalParts(model)?.extraCount ?? 0,
    load: () => section === "other" ? tryOtherVersionModel(model.id) : openModel(model.id),
  };
}

function recentCards(): Card[] {
  try {
    return recentModels().map(model => savedCard(model, "recent"));
  } catch {
    return [];
  }
}

const libraryTemplates = templates.map(card => ({ ...card, section: "templates" }))
  .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

function latestTemplates() {
  return templates.filter(card => isNewModel(card.timestamp))
    .sort((a, b) => Date.parse(b.timestamp!) - Date.parse(a.timestamp!))
    .slice(0, 10)
    .map(card => ({ ...card, section: "recent" }));
}

function SizeFilter({ cards, axis, value, onChange }: {
  cards: Card[];
  axis: "cols" | "rows";
  value: string;
  onChange: (value: string) => void;
}) {
  const unit = axis === "cols" ? "column" : "row";
  const counts = new Set(cards.map(card => card[axis]).filter(count => count !== undefined));
  return (
    <label className="size-filter">
      <select aria-label={`Filter by ${unit}s`} value={value} onChange={e => onChange(e.target.value)}>
        <option value="">All {unit}s</option>
        {[...counts].sort((a, b) => a - b).map(count =>
          <option key={count} value={count}>{count} {unit}{count === 1 ? "" : "s"}</option>)}
      </select>
    </label>
  );
}

export function StartPage({ initialView, onOpen }: {
  initialView: StartView;
  onOpen: (model: Model) => void;
}) {
  const [view, setView] = useState(initialView);
  const inLibrary = view === "library";
  const [recent] = useState(recentCards);
  const [saved, setSaved] = useState<Card[]>([]);
  const [collection, setCollection] = useState("");
  const [tag, setTag] = useState("");
  const [type, setType] = useState("");
  const [cols, setCols] = useState("");
  const [rows, setRows] = useState("");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const filtering = !!(search.trim() || type || collection || tag || cols || rows);
  const sections = inLibrary ? librarySections : filtering
    ? [...homeSections, { id: "collections", title: "Library templates", icon: LayoutGrid }]
    : homeSections;
  // Show recent additions until there is local history. Search each template once.
  const suggestions = !inLibrary && !recent.length && !filtering ? latestTemplates() : [];
  const cards: Card[] = inLibrary ? [...saved, ...libraryTemplates] : [...recent, ...suggestions, ...templates];
  const tags = inLibrary
    ? normalizeTags(cards.flatMap(card => card.tags)).sort((a, b) => a.localeCompare(b))
    : [];
  const matches = cards.filter(card =>
    matchesCollection(collection, card.collection) &&
    (!cols || card.cols === Number(cols)) && (!rows || card.rows === Number(rows)) &&
    (!type || card.mode === type) && matchesModel(card, search, tag));

  useEffect(() => {
    if (!inLibrary) return;
    let active = true;
    async function refresh() {
      try {
        const entries = await libraryModels();
        if (!active) return;
        const others = otherVersion ? otherVersionModels() : [];
        setSaved([...entries.map(model => savedCard(model)), ...others.map(model => savedCard(model, "other"))]);
      } catch {
        if (active) setError("Saved models are unavailable in this browser.");
      }
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
    };
  }, [inLibrary]);

  function clearFilters() {
    setSearch("");
    setType("");
    setCols("");
    setRows("");
    setCollection("");
    setTag("");
  }

  function toggleTag(value: string) {
    setTag(tag === value ? "" : value);
    window.scrollTo(0, 0);
  }

  function navigate(next: StartView) {
    setView(next);
    if (next === "home") clearFilters();
    setError("");
    window.scrollTo(0, 0);
  }

  async function open(load: () => Model | Promise<Model>) {
    setBusy(true);
    try {
      await onOpen(await load());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open this model.");
      setBusy(false);
    }
  }

  return (
    <div className="library" inert={busy}>
      <header className="app-header">
        <MainNavigation current={view} onNavigate={navigate} />
        <ModuleButtons onSelect={mode => open(() => newModel(undefined, { ...initialProject(), mode }))} />
        <div className="header-actions">
          <button className="library-import" onClick={() => file.current?.click()} title="Import JSON, STEP, STL or 3MF">
            <Upload size={16} /> {busy ? "Opening…" : "Import"}
          </button>
          <input ref={file} type="file" hidden accept={importTypes} onChange={e => {
            const selected = e.target.files?.[0];
            e.target.value = "";
            if (selected) open(async () => partFile(selected)
              ? newModel(fileStem(selected), { ...initialProject(), parts: await processParts({ action: "import", file: selected }) })
              : importModel(selected));
          }} />
          <button className="action" onClick={() => open(() => newModel())}>
            <Plus size={18} /> New model
          </button>
          <VersionSwitch />
        </div>
      </header>
      <main>
        <div className="library-heading">
          <h1>{inLibrary ? "Library" : "Models"}</h1>
          <div className="library-filters">
            <label>
              <Search size={17} />
              <input type="search" aria-label="Search models" placeholder="Search names or tags" value={search}
                onChange={e => setSearch(e.target.value)} />
            </label>
            {inLibrary && (
              <label className="tag-filter">
                <Tags size={17} />
                <select aria-label="Filter by tag" value={tag} onChange={e => setTag(e.target.value)}>
                  <option value="">All tags</option>
                  {tags.map(value => <option key={value} value={value.toLowerCase()}>{value}</option>)}
                </select>
              </label>
            )}
            {inLibrary && (
              <label className="collection-filter">
                <select aria-label="Filter by collection" value={collection} onChange={e => setCollection(e.target.value)}>
                  <option value="">All collections</option>
                  {collectionGroups.map(group =>
                    <option key={group.id} value={group.id}>All {group.title.toLowerCase()}</option>)}
                  {collectionGroups.map(group => (
                    <optgroup key={group.id} label={group.title}>
                      {group.collections.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
                    </optgroup>
                  ))}
                  <optgroup label="Everyday collections">
                    {collections.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
                  </optgroup>
                  <optgroup label="Starter templates">
                    {starterCollections.map(([id, title]) =>
                      <option key={id} value={id}>{title}</option>)}
                  </optgroup>
                </select>
              </label>
            )}
            <label className="type-filter">
              <ListFilter size={17} />
              <select aria-label="Filter by type" value={type} onChange={e => setType(e.target.value)}>
                <option value="">All types</option>
                {Object.entries(typeNames).map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}
              </select>
            </label>
            {inLibrary && <>
              <SizeFilter cards={cards} axis="cols" value={cols} onChange={setCols} />
              <SizeFilter cards={cards} axis="rows" value={rows} onChange={setRows} />
            </>}
          </div>
        </div>
        {error && <p role="alert">{error}<button aria-label="Dismiss error" onClick={() => setError("")}><X size={16} /></button></p>}
        {filtering && !matches.length && (
          <p role="status">No models match your filters. <button onClick={clearFilters}>Clear filters</button></p>
        )}
        {sections.map(({ id, title, icon: Icon }) => {
          const items = matches.filter(card => card.section === id);
          if (filtering && !items.length) return null;
          const expanded = !collapsed[id];
          return (
            <section key={id} aria-label={title}>
              <h2>
                <button aria-expanded={expanded} aria-controls={id}
                  onClick={() => setCollapsed({ ...collapsed, [id]: expanded })}>
                  <Icon size={20} /> {title}
                  <span>{items.length}</span>
                  {id === "recent" && suggestions.length > 0 && <small>Latest additions</small>}
                  <i />
                  <ChevronDown size={18} />
                </button>
              </h2>
              {expanded && id === "other" && otherVersion && (
                <p className="version-copy">
                  {items.length ? "Choose a model to try an editable copy here. The original stays unchanged."
                    : "Models saved in the other version in this browser will appear here."}
                  {" "}<a href={otherVersion.href} target="_blank" rel="noopener">Open {otherVersion.name} ↗</a>
                </p>
              )}
              <div id={id} className="library-grid" hidden={!expanded || (id === "other" && !items.length)}>
                {!items.length && id !== "other" && <p>{id === "saved"
                  ? "Models you save or import in this browser will appear here."
                  : "Your last 10 models will appear here when you open or save them."}</p>}
                {items.map(card => {
                  const extras = card.extraCount;
                  const Shape = card.mode === "grid" ? Grid2X2 : card.mode === "custom" ? DraftingCompass : Box;
                  const preview = card.preview ? <img src={card.preview} loading="lazy" alt="" /> : <Shape />;
                  const button = (
                    <button className="model-card" key={card.id} title={card.name}
                      onClick={() => open(card.load)}>
                      <span className="card-preview">
                        {card.thumbnailKey
                          ? <ModelThumbnail id={card.id} thumbnailKey={card.thumbnailKey} fallback={preview} />
                          : preview}
                        {isNewModel(card.timestamp) && <span className="new-label">New</span>}
                      </span>
                      <span className="card-details">
                        <strong>{card.name}</strong>
                        <small>
                          {inLibrary && card.mode && <span>{typeNames[card.mode]} · </span>}
                          {card.size}
                        </small>
                        {id === "other" ? <Copy size={17} aria-label="Try a copy" /> : <ArrowUpRight size={17} />}
                      </span>
                    </button>
                  );
                  if (!inLibrary) return button;
                  return (
                    <div className="library-card" key={card.id}>
                      {button}
                      {card.tags.length > 0 && <div className="tag-list">
                        {card.tags.map(value => {
                          const key = value.toLowerCase();
                          return <button key={key} title={value} aria-label={"Filter by tag " + value}
                            aria-pressed={tag === key} onClick={() => toggleTag(key)}>
                            <span>{value}</span>
                          </button>;
                        })}
                      </div>}
                      {(extras > 0 || card.parts) && <div className="card-parts">
                        {extras > 0 && <button onClick={() => open(card.load)}
                          title="Open all editable parts" aria-label={"Open all parts of " + card.name}>
                          <Boxes size={15} />{extras + 1} parts
                        </button>}
                        {card.parts && <a href={card.parts} download={card.name + " parts.zip"}
                          aria-label={"Download extra parts for " + card.name}
                          title="Download original extra STL files">
                          <Download size={15} />
                        </a>}
                      </div>}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </main>
    </div>
  );
}
