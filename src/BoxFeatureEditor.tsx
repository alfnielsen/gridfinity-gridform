import {
  BrickWall,
  CircleDot,
  Columns2,
  EyeOff,
  Magnet,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Rows2,
  Plus,
  Check,
  PanelTop,
  Radius,
  Tag,
} from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { boxSettings, wallPatterns, type Params } from "./model";
import { wallWidth } from "./wallFeatures";
import {
  boxFeatureChange,
  boxId,
  isSuppressed,
  isWallSide,
  wallSides,
  type BoxFeature,
  boxFeatureList,
  boxKinds,
  type BoxKind,
  type BoxMode,
} from "./boxFeatures";
import { FeatureChoice, FeaturePanel } from "./FeatureControls";

const library = {
  edge: {
    title: "Top edge",
    icon: PanelTop,
    caption: "Rim style, color and surface offset",
  },
  walls: {
    title: "Box walls",
    icon: BrickWall,
    caption: "Set the standard wall thickness",
  },
  front: { title: "Front wall", icon: PanelBottom },
  right: { title: "Right wall", icon: PanelRight },
  back: { title: "Back wall", icon: PanelTop },
  left: { title: "Left wall", icon: PanelLeft },
  label: {
    title: "Label tab",
    icon: Tag,
    caption: "Add a shelf with optional lettering",
  },
  partition: {
    title: "Partition",
    icon: Columns2,
    caption: "Divide the interior into compartments",
  },
  recess: {
    title: "Bottom recess",
    icon: PanelBottom,
    caption: "Cut a recess into each foot",
  },
  magnets: {
    title: "Magnet pockets",
    icon: Magnet,
    caption: "Seat four magnets in each foot",
  },
  screws: {
    title: "Screw holes",
    icon: CircleDot,
    caption: "Add four screw holes per foot",
  },
  scoop: {
    title: "Finger scoop",
    icon: Radius,
    caption: "Round the inside front corner",
  },
};

function detail(p: Params, mode: BoxMode, f: BoxFeature) {
  const { kind, partition } = f;
  if (isSuppressed(f)) return "Suppressed";
  if (isWallSide(kind)) {
    const wall = p.walls?.[kind];
    if (!wall) return "Plain";
    if (wall.kind === "open") return "Open-ended";
    if (wall.kind === "cutout") return "Cut-out";
    if (wall.kind === "pattern") return wallPatterns[wall.pattern];
    return wall.kind === "window" ? "Glass slot" : "Transparent";
  }
  switch (kind) {
    case "edge":
      return boxSettings(p, mode).topEdge === "flat" ? "Flat" : "Stackable";
    case "walls":
      return wallWidth(p) + " mm";
    case "partition":
      return (
        partition?.position +
        "% · " +
        (partition?.direction === "front-back" ? "From left" : "From front")
      );
    case "label":
      return p.tabWidth === "left"
        ? "Left half"
        : p.tabWidth === "right"
          ? "Right half"
          : "Full width";
    case "magnets":
      return "4 × Ø6.5 mm";
    case "screws":
      return "4 × Ø3 mm";
    default:
      return "Enabled";
  }
}

export function boxTimelineItems(p: Params, mode: BoxMode) {
  return boxFeatureList(p, mode).map((f) => ({
    id: boxId(f),
    title: f.name || library[f.kind].title,
    detail: detail(p, mode, f),
    suppressed: isSuppressed(f),
    icon: isSuppressed(f)
      ? EyeOff
      : f.partition?.direction === "left-right"
        ? Rows2
        : library[f.kind].icon,
  }));
}

export function BoxFeatureEditor({
  params,
  mode,
  active,
  select,
  change,
  children,
  manage,
}: {
  params: Params;
  mode: BoxMode;
  active: string;
  select: (id: string) => void;
  change: (delta: Partial<Params>, label: string) => void;
  children: ReactNode;
  manage: (action: "toggle" | "delete" | "duplicate") => void;
}) {
  const list = boxFeatureList(params, mode);
  function add(kind: BoxKind) {
    const delta = boxFeatureChange(params, mode, kind, "add");
    const entry = delta.boxFeatures?.at(-1);
    if (!entry) return;
    change(delta, "Add " + library[kind].title.toLowerCase());
    select(boxId(entry));
  }
  function wallChoices() {
    return (
      <div className="wall-choices" role="group" aria-label="Individual walls">
        {wallSides.map((side) => {
          const { icon: Icon, title } = library[side];
          const existing =
            list.find((f) => f.kind === side && !f.saved) ??
            list.find((f) => f.kind === side);
          const label = (existing ? "Edit " : "Add ") + title.toLowerCase();
          return (
            <button
              key={side}
              title={label}
              aria-label={label}
              onClick={() => (existing ? select(boxId(existing)) : add(side))}
            >
              <Icon size={16} />
              {title}
              {existing ? (
                <Check size={14} className="push" />
              ) : (
                <Plus size={14} className="push" />
              )}
            </button>
          );
        })}
      </div>
    );
  }
  if (active === "add")
    return (
      <section className="panel-section box-library">
        <div className="grid-library">
          {boxKinds(mode).map((kind) => {
            if (isWallSide(kind)) return null;
            return (
              <Fragment key={kind}>
                <FeatureChoice
                  {...library[kind]}
                  added={
                    kind !== "partition" && list.some((f) => f.kind === kind)
                  }
                  onAdd={() => add(kind)}
                />
                {kind === "walls" && wallChoices()}
              </Fragment>
            );
          })}
        </div>
      </section>
    );
  const feature = list.find((f) => boxId(f) === active);
  if (!feature) return null;
  const { kind, saved } = feature;
  const title = feature.name || library[kind].title;
  return (
    <FeaturePanel
      title={title}
      className="box-top"
      suppressed={isSuppressed(feature)}
      detail={detail(params, mode, feature)}
      onToggle={() => manage("toggle")}
      onDuplicate={() => manage("duplicate")}
      onDelete={() => manage("delete")}
    >
      {saved && (
        <p className="field-note">
          {list.some((f) => f.kind === kind && !f.saved)
            ? "Edit this copy here. Enabling it suppresses the active version."
            : "Your edits are saved. Enable this feature to see them on the model."}
        </p>
      )}
      {kind === "partition" && (
        <PartitionPlan
          p={params}
          features={list}
          active={active}
          select={select}
        />
      )}
      {children}
      {kind === "walls" && (
        <>
          <h4>Individual walls</h4>
          {wallChoices()}
        </>
      )}
    </FeaturePanel>
  );
}

function PartitionPlan({
  p,
  features,
  active,
  select,
}: {
  p: Params;
  features: BoxFeature[];
  active: string;
  select: (id: string) => void;
}) {
  const ratio = Math.max(0.35, Math.min(p.cols / p.rows, 3));
  const width = Math.min(220, 120 * ratio);
  return (
    <div className="partition-plan">
      <div
        role="group"
        aria-label="Partitions, top view"
        style={{ width, height: width / ratio }}
      >
        {features.map((f) => {
          if (!f.partition) return null;
          const id = boxId(f);
          const selected = id === active;
          if (!selected && !f.partition.enabled) return null;
          const vertical = f.partition.direction === "front-back";
          const position = f.partition.position + "%";
          const title = (f.name || "Partition") + " · " + position;
          return (
            <button
              key={id}
              type="button"
              className={vertical ? "divider-y" : "divider-x"}
              title={title}
              aria-label={"Select " + title}
              aria-pressed={selected}
              data-suppressed={!f.partition.enabled || undefined}
              style={vertical ? { left: position } : { bottom: position }}
              onClick={() => select(id)}
            />
          );
        })}
      </div>
      <small>Front</small>
    </div>
  );
}
