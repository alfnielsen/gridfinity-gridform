import { Copy, Eye, EyeOff, Trash2, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Help } from "./help/Field";
import { magnetPatternNames, magnetPatterns } from "./model";

export function HolePatternPicker({ topic, pattern, total, onChange }: {
  topic: "magnets" | "screws" | "magnetPattern";
  pattern: keyof typeof magnetPatterns;
  total?: number;
  onChange: (pattern: typeof magnetPatternNames[number]) => void;
}) {
  const unit = topic === "magnetPattern" ? "cell" : "foot";
  const noun = topic === "screws" ? "hole" : "pocket";
  const label = (topic === "screws" ? "Holes per " : "Pockets per ") + unit;
  return (
    <>
      <div className="section-title magnet-count">
        <span>{label} <Help topic={topic} /></span>
        {total !== undefined && <span className="unit-chip" aria-live="polite">{total} total</span>}
      </div>
      <div className="magnet-patterns" role="group" aria-label={label}>
        {magnetPatternNames.map(name => {
          const selected = pattern === name || (name === "diagonal" && pattern === "opposite");
          const points = magnetPatterns[selected ? pattern : name];
          return (
            <button key={name} type="button" aria-pressed={selected}
              aria-label={`${points.length} ${noun}${points.length === 1 ? "" : "s"} per ${unit}`}
              onClick={() => !selected && onChange(name)}>
              <svg width="20" height="20" viewBox="-20 -20 40 40" aria-hidden="true">
                {points.map(([x, y]) => <circle key={x + "," + y} cx={x} cy={-y} r="4.3" fill="currentColor" />)}
              </svg>
              {points.length}
            </button>
          );
        })}
      </div>
    </>
  );
}

export function FeatureChoice({
  title,
  icon: Icon,
  caption,
  added,
  onAdd,
}: {
  title: string;
  icon: LucideIcon;
  caption: string;
  added: boolean;
  onAdd: () => void;
}) {
  return (
    <button
      aria-label={"Add " + title.toLowerCase()}
      disabled={added}
      onClick={onAdd}
    >
      <Icon size={19} />
      <span>
        <b>{title}</b>
        <small>{added ? "Already added" : caption}</small>
      </span>
    </button>
  );
}

export function FeaturePanel({
  title,
  detail,
  suppressed,
  onToggle,
  onDuplicate,
  onDelete,
  children,
  className,
}: {
  title: string;
  detail: string;
  suppressed?: boolean;
  onToggle: () => void;
  onDuplicate?: () => void;
  onDelete: () => void;
  children: ReactNode;
  className: string;
}) {
  const name = title.toLowerCase();
  const action = suppressed ? "Enable" : "Suppress";
  return (
    <section className={"panel-section " + className}>
      <div className="section-title grid-status">
        <span>{detail}</span>
        <button aria-label={action + " " + name} onClick={onToggle}>
          {suppressed ? <EyeOff size={16} /> : <Eye size={16} />}
          {action}
        </button>
      </div>
      {children}
      <div className="grid-actions">
        {onDuplicate && (
          <button aria-label={"Duplicate " + name} onClick={onDuplicate}>
            <Copy size={14} /> Duplicate
          </button>
        )}
        <button aria-label={"Delete " + name} onClick={onDelete}>
          <Trash2 size={14} /> Delete
        </button>
      </div>
    </section>
  );
}
