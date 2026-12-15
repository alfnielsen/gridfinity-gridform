import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight, Box, Boxes, ChevronDown, Clock3, DraftingCompass, Download, Grid2X2,
  FolderOpen, LayoutGrid, ListFilter, Plus, Search, Tags, Upload, X,
} from "lucide-react";
import { MainNavigation, type StartView } from "./Brand";
import { initialProject, type Mode, type Project } from "./model";
import { ModuleButtons, typeNames } from "./ModuleButtons";
import { validateModel } from "./importModel";
import { isNewModel } from "./modelFile";
import { matchesModel, normalizeTags } from "./modelTags";
import { importModel, libraryModels, newModel, openModel, recentModels, type LibraryEntry, type Model } from "./projectStorage";
import { collectionGroups, matchesCollection } from "./templateCollections";
import "./startPage.css";

const homeSections = [
  { id: "recent", title: "Recent", icon: Clock3 },
  { id: "custom", title: "Custom", icon: DraftingCompass },
  { id: "base-grid", title: "Base grids", icon: Grid2X2 },
  { id: "boxes", title: "Boxes", icon: Box },
  { id: "complex", title: "Complex models", icon: Boxes },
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
  { id: "templates", title: "Templates", icon: LayoutGrid },
];

type Card = {
  id: string;
  section: string;
  name: string;
  tags: string[];
  mode?: Mode;
  project?: Project;
  timestamp?: string;
  preview?: string;
  parts?: string;
  collection?: string;
  load: () => Model | Promise<Model>;
};

const files = import.meta.glob("./models/*/*.json", { eager: true, import: "default" });
const parts = import.meta.glob<string>("./models/*/*.zip", { eager: true, query: "?url&no-inline", import: "default" });
const previews = import.meta.glob<string>("./models/*/*.webp", { eager: true, import: "default" });
const templates: Card[] = Object.entries(files).sort(([a], [b]) => a.localeCompare(b)).flatMap(([path, json]) => {
  try {
    const { name, project, timestamp, tags = [] } = validateModel(json);
    const collection = path.split("/")[2];
    return [{
      id: path, section: homeSections.some(({ id }) => id === collection) ? collection : "collections",
      collection, name, tags, project, mode: project.mode, timestamp,
      parts: parts[path.replace(/\.json$/, ".zip")],
      preview: previews[path.replace(/\.json$/, ".webp")],
      load: () => newModel(name, structuredClone(project), timestamp, tags),
    }];
  } catch (error) {
    console.error("Could not load template", path, error);
    return [];
  }
});

function savedCard(model: LibraryEntry): Card {
  // Only reuse a template render while it still represents the saved design.
  const source = templates.find(card => card.timestamp === model.timestamp &&
    JSON.stringify(card.project) === JSON.stringify(model.project));
  return {
    ...model, section: "saved", preview: source?.preview,
    load: () => openModel(model.id),
  };
}

function recentCards(): Card[] {
  try {
    return recentModels().map(model => ({ ...savedCard(model), section: "recent" }));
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

function dimensions(project?: Project) {
  if (!project) return "Saved model";
  const { cols, rows, units } = project.presets[project.mode];
  const cells = cols + " × " + rows;
  if (project.mode === "grid") return cells + (cols * rows === 1 ? " cell" : " cells");
  return cells + " · " + units + "U";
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
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const filtering = !!(search.trim() || type || collection || tag);
  const sections = inLibrary ? librarySections : filtering
    ? [...homeSections, { id: "collections", title: "Library templates", icon: LayoutGrid }]
    : homeSections;
  // Show recent additions until there is local history. Search each template once.
  const suggestions = !inLibrary && !recent.length && !filtering ? latestTemplates() : [];
  const cards = inLibrary ? [...saved, ...libraryTemplates] : [...recent, ...suggestions, ...templates];
  const tags = inLibrary
    ? normalizeTags(cards.flatMap(card => card.tags)).sort((a, b) => a.localeCompare(b))
    : [];
  const matches = cards.filter(card =>
    matchesCollection(collection, card.collection) &&
    (!type || card.mode === type) && matchesModel(card, search, tag));

  useEffect(() => {
    if (!inLibrary) return;
    let active = true;
    libraryModels().then(entries => {
      if (active) setSaved(entries.map(savedCard));
    }).catch(() => {
      if (active) setError("Saved models are unavailable in this browser.");
    });
    return () => { active = false; };
  }, [inLibrary]);

  function clearFilters() {
    setSearch("");
    setType("");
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
      onOpen(await load());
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
          <button className="library-import" onClick={() => file.current?.click()} aria-label="Import JSON">
            <Upload size={16} /> Import<span> JSON</span>
          </button>
          <input ref={file} type="file" hidden accept=".json,application/json" onChange={e => {
            const selected = e.target.files?.[0];
            e.target.value = "";
            if (selected) open(() => importModel(selected));
          }} />
          <button className="action" onClick={() => open(() => newModel())}>
            <Plus size={18} /> New model
          </button>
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
                    {homeSections.filter(({ id }) => id !== "recent").map(({ id, title }) =>
                      <option key={id} value={id}>{title}</option>)}
                  </optgroup>
                </select>
              </label>
            )}
            <label>
              <ListFilter size={17} />
              <select aria-label="Filter by type" value={type} onChange={e => setType(e.target.value)}>
                <option value="">All types</option>
                {Object.entries(typeNames).map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}
              </select>
            </label>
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
              <div id={id} className="library-grid" hidden={!expanded}>
                {!items.length && <p>{id === "saved"
                  ? "Models you save or import in this browser will appear here."
                  : "Your last 10 models will appear here when you open or save them."}</p>}
                {items.map(card => {
                  const Shape = card.mode === "grid" ? Grid2X2 : card.mode === "custom" ? DraftingCompass : Box;
                  const button = (
                    <button className="model-card" key={card.id} title={card.name}
                      onClick={() => open(card.load)}>
                      <span className="card-preview">
                        {card.preview ? <img src={card.preview} loading="lazy" alt="" /> : <Shape />}
                        {isNewModel(card.timestamp) && <span className="new-label">New</span>}
                      </span>
                      <span className="card-details">
                        <strong>{card.name}</strong>
                        <small>
                          {inLibrary && card.mode && <span>{typeNames[card.mode]} · </span>}
                          {dimensions(card.project)}
                        </small>
                        <ArrowUpRight size={17} />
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
                      {card.parts && <a href={card.parts} download={card.name + " parts.zip"}
                        aria-label={"Download extra parts for " + card.name}
                        title="Extra STL parts for the original template dimensions">
                        <Download size={15} /> Extra parts
                      </a>}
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
