import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowDownToLine, ChevronDown } from "lucide-react";
import type { ExportFormat as SingleFormat } from "./export";
export type ExportFormat = SingleFormat | "zip";

const formats = [
  ["3mf", "Multicolor print"],
  ["stl", "Single mesh"],
  ["step", "CAD solid"],
  ["sc", "Editable design (.sc)"],
  ["zip", "All parts · STL files"],
  ["json", "Gridform project"],
] as const;

export function formatName(format: ExportFormat | "json") {
  return format === "sc" ? "SolidCraft" : format.toUpperCase();
}

type Props = {
  exporting: ExportFormat | null;
  geometryDisabled: boolean;
  multipart?: boolean;
  labelCount?: number;
  clipLabel?: boolean;
  overview?: boolean;
  stock?: boolean;
  meshOnly?: boolean;
  jsonDisabled: boolean;
  onExport: (format: ExportFormat, insertOnly?: boolean) => void;
  onExportJson: () => void;
};

export function ExportMenu({ exporting, geometryDisabled, jsonDisabled, onExport, onExportJson, multipart, overview, stock, meshOnly, clipLabel, labelCount = 0 }: Props) {
  const [open, setOpen] = useState<"first" | "last" | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const disabled = geometryDisabled && jsonDisabled;
  const labelInsert = labelCount > 0;
  const boxTarget = clipLabel ? "Box with hook openings" : labelCount > 1 ? "Box with slots" : "Box with slot";
  const target = labelInsert ? boxTarget : multipart ? "Selected part" : undefined;

  function items() {
    return Array.from(root.current!.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:enabled'));
  }

  useLayoutEffect(() => {
    if (disabled) setOpen(null);
    else if (open) items().at(open === "first" ? 0 : -1)?.focus();
  }, [open, disabled]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(null);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);

  function dismiss() {
    setOpen(null);
    trigger.current?.focus();
  }

  return (
    <div className="export-menu" ref={root} onKeyDown={event => {
      const { key } = event;
      if (open && (key === "Escape" || key === "Tab")) {
        event.stopPropagation();
        dismiss();
        return;
      }
      if (!open && (key === "ArrowDown" || key === "ArrowUp")) {
        event.preventDefault();
        setOpen(key === "ArrowUp" ? "last" : "first");
        return;
      }
      if (!open || !["ArrowDown", "ArrowUp", "Home", "End"].includes(key)) return;
      event.preventDefault();
      const buttons = items();
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const step = key === "ArrowDown" ? 1 : -1;
      const next = (index + step + buttons.length) % buttons.length;
      buttons.at(key === "Home" ? 0 : key === "End" ? -1 : next)?.focus();
    }}>
      <button ref={trigger} className="export-btn" disabled={disabled}
        aria-haspopup="menu" aria-expanded={!!open} aria-busy={!!exporting}
        onClick={() => setOpen(open ? null : "first")}>
        <ArrowDownToLine size={17} />
        {exporting ? "Exporting…" : "Export"}
        <ChevronDown size={15} />
      </button>
      {open && (
        <div className="export-options" role="menu" aria-label="Export format">
          {formats.filter(([format]) => {
            if (format === "zip") return multipart || labelInsert;
            if (format === "json") return true;
            return !overview && !(meshOnly && format === "step") && !(stock && format === "sc");
          }).map(([format, description]) => (
            <button key={format} role="menuitem" tabIndex={-1}
              disabled={format === "json" ? jsonDisabled : geometryDisabled}
              aria-label={"Export " + formatName(format)}
              aria-description={description}
              onClick={() => {
                dismiss();
                if (format === "json") onExportJson();
                else onExport(format);
              }}>
              <strong>{formatName(format)}</strong>
              <span>{format === "json" || format === "zip" ? description : target ?? description}</span>
            </button>
          ))}
          {labelInsert && (["3mf", "stl", "step"] as const).map(format => (
            <button key={"label-" + format} role="menuitem" tabIndex={-1}
              disabled={geometryDisabled} aria-label={"Export label " + formatName(format)}
              onClick={() => { dismiss(); onExport(format, true); }}>
              <strong>{formatName(format)}</strong>
              <span>{labelCount > 1 ? "All " + labelCount + " inserts" : clipLabel ? "Clip-in label" : "Label insert"}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
