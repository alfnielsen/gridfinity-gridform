import { Copy, Eye, EyeOff, Trash2, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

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
