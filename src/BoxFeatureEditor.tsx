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
import {
  boxMagnetPocket, boxScrewHoles, boxSettings, footHoleDepthRange, footHoleDiameterRange,
  holePitchRange, magnetPatterns, round, wallPatterns, type Params,
} from "./model";
import { numberField } from "./numberField";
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
import { FeatureChoice, FeaturePanel, HolePatternPicker } from "./FeatureControls";

export function FootHoleFields({ params: p, kind, change, linked }: {
  params: Params;
  kind: "magnets" | "screws";
  change: (delta: Partial<Params>, label: string) => void;
  linked: (label: string) => boolean;
}) {
  const magnet = boxMagnetPocket(p);
  const screw = boxScrewHoles(p);
  const screws = kind === "screws";
  const holes = screws ? screw : magnet;
  const name = screws ? "Screw hole" : "Magnet";
  const aligned = p.magnets && p.screws && magnet.points.some(([x, y]) =>
    screw.points.some(([u, v]) => x === u && y === v));
  return (
    <>
      <HolePatternPicker topic={kind} pattern={holes.pattern}
        total={holes.points.length * p.cols * p.rows}
        onChange={pattern => {
          const count = magnetPatterns[pattern].length;
          change(screws ? { screwCount: count } : { magnetCount: count },
            `${screws ? "Screw holes" : "Magnet pockets"} per foot · ${count}`);
        }} />
      {numberField(screws ? "screwDiameter" : "magnetDiameter", "Diameter (mm)", holes.diameter,
        n => change(screws ? { screwDiameter: round(n) } : { magnetDiameter: round(n) }, `${name} diameter · ${round(n)} mm`),
        ...footHoleDiameterRange, linked("Diameter"))}
      {numberField(screws ? "screwDepth" : "boxMagnetDepth", screws ? "Hole depth (mm)" : "Pocket depth (mm)", holes.depth,
        n => change(screws ? { screwDepth: round(n) } : { magnetDepth: round(n) }, `${name} depth · ${round(n)} mm`),
        ...footHoleDepthRange, linked("Depth"))}
      {holes.points.length > 1 && numberField(screws ? "screwPitch" : "pitch", "Center pitch (mm)", holes.pitch,
        n => change(screws ? { screwPitch: round(n) } : { magnetPitch: round(n) }, `${name} pitch · ${round(n)} mm`),
        ...holePitchRange, linked("Pitch"))}
      {aligned && (screw.diameter >= magnet.diameter || screw.depth <= magnet.depth) && (
        <p className="field-note grid-warning">
          At shared centers, make the screw hole narrower and deeper than the magnet pocket.
        </p>
      )}
      <p className="field-note">
        {screws ? "Depth includes any magnet pocket at the same center. "
          : holes.points.length > 1 && "Use the same pitch as the base grid. "}
        Choose Bottom in the camera menu to see the pattern.
      </p>
    </>
  );
}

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
    caption: "Add a fixed shelf or removable label",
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
    caption: "Seat 1–9 magnets in each foot",
  },
  screws: {
    title: "Screw holes",
    icon: CircleDot,
    caption: "Add 1–9 screw holes per foot",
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
      if (p.labelStyle === "clip")
        return "Clip-in · " + ({ left: "left hook", right: "right hook", both: "both hooks" })[p.labelHooks ?? "both"];
      if (p.labelStyle === "removable") return p.additionalLabels?.length
        ? (p.additionalLabels.length + 1) + " removable labels"
        : "Removable · " + (p.tabWidth ?? "full");
      return p.tabWidth === "left"
        ? "Left half"
        : p.tabWidth === "right"
          ? "Right half"
          : "Full width";
    case "magnets":
    case "screws": {
      const { points, diameter, depth } = kind === "screws" ? boxScrewHoles(p) : boxMagnetPocket(p);
      return `${points.length} per foot · Ø${diameter} × ${depth} mm`;
    }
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
