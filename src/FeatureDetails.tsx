import { AlertTriangle, CircleAlert, Link2, History } from "lucide-react";
import type { Inspection } from "./featureInspection";
import type { TimelineItem } from "./FeatureTimeline";

export function FeatureDetails({
  items,
  active,
  info,
  onJump,
  rollback,
}: {
  items: TimelineItem[];
  active: string;
  info?: Inspection;
  onJump: (item: TimelineItem) => void;
  rollback?: boolean;
}) {
  if (!info) return null;
  const index = items.findIndex((i) => i.id === active);
  const links = (label: string, ids: string[]) =>
    ids.length > 0 && (
      <div className="feature-links">
        <span>
          <Link2 size={13} />
          {label}
        </span>
        {ids.map((id) => {
          const target = items.find((i) => i.id === id);
          return (
            target && (
              <button
                key={id}
                onClick={() => onJump(target)}
                title={target.title}
              >
                {target.title}
              </button>
            )
          );
        })}
      </div>
    );
  if (
    !rollback &&
    !info.error &&
    !info.warnings.length &&
    !info.uses.length &&
    !info.usedBy.length
  )
    return null;
  return (
    <section className="feature-details" aria-label="Feature information">
      {rollback && (
        <div className="rollback-panel">
          <div>
            <History size={15} />
            Rollback preview
          </div>
          <p>
            Showing the first {index + 1} of {items.length} features. Return to
            the end to edit or export.
          </p>
        </div>
      )}
      {info.error && (
        <p className="feature-issue error">
          <CircleAlert size={15} />
          {info.error}
        </p>
      )}
      {info.warnings.map((message) => (
        <p className="feature-issue" key={message}>
          <AlertTriangle size={15} />
          {message}
        </p>
      ))}
      {links("Uses", info.uses)}
      {links("Used by", info.usedBy)}
    </section>
  );
}
