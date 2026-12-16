import { Plus, X } from "lucide-react";
import { Help } from "./help/Field";
import { defaultLettering, round, type Params, type RemovableLabel } from "./model";
import { labelEntries, labelLayout, minSlotWidth } from "./removableLabel";

export function LabelSlots({ params, change }: {
  params: Params;
  change: (delta: Partial<Params>, title: string) => void;
}) {
  const { slots, left, right, gap, limited, capacity, maxSlotWidth } = labelLayout(params);
  const entries = labelEntries(params);
  const count = entries.length;
  const fits = count <= capacity;
  function save([first, ...others]: RemovableLabel[], title: string) {
    change({
      labelSlotWidth: first.slotWidth,
      additionalLabels: others.length ? others : undefined,
      lettering: { ...(params.lettering ?? defaultLettering), text: first.text },
    }, title);
  }
  function update(i: number, patch: Partial<RemovableLabel>) {
    save(entries.map((entry, j) => i === j ? { ...entry, ...patch } : entry), "Edit label " + (i + 1));
  }
  return (
    <div className="label-slots">
      <h4>Labels <Help topic="labelSlots" /></h4>
      {fits && (
        <svg className="slot-plan" viewBox={`0 0 ${right - left} 1`} preserveAspectRatio="none" aria-hidden="true">
          {slots.map((slot, i) => <rect key={i} x={slot.slotLeft - left} y={0} width={slot.slotWidth} height={1} />)}
        </svg>
      )}
      <div className="slot-row slot-head" aria-hidden="true">
        <span>Text</span><span>Label mm</span><span>Slot mm</span>
      </div>
      {slots.map((slot, i) => {
        const number = i + 1;
        const width = (opening: boolean) => {
          const value = round(opening ? slot.slotWidth : slot.width);
          const name = opening ? "Slot" : "Label";
          const title = name + (count > 1 ? " " + number : "") + " width (mm)";
          return (
            <input type="number" step="any" key={name + value} aria-label={title} defaultValue={value}
              disabled={!fits} className={slot.requested === undefined ? "slot-auto" : ""}
              title={title + " · Clear to use automatic width"}
              onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}
              onBlur={e => {
                const input = e.currentTarget;
                const n = input.valueAsNumber;
                const clear = input.value === "" && !input.validity.badInput;
                input.value = String(value);
                if (clear && slot.requested !== undefined) update(i, { slotWidth: undefined });
                else if (Number.isFinite(n) && n !== value) {
                  const size = n + (opening ? 0 : 2 * gap);
                  update(i, { slotWidth: round(Math.min(maxSlotWidth, Math.max(minSlotWidth, size))) });
                }
              }} />
          );
        };
        return (
          <div className="slot-row" key={i}>
            <input type="text" key={"text-" + slot.text} aria-label={count === 1 ? "Label text (optional)" : "Label " + number + " text"}
              placeholder={"Label " + number} defaultValue={slot.text}
              onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}
              onBlur={e => { if (e.target.value !== slot.text) update(i, { text: e.target.value }); }} />
            {width(false)}
            {width(true)}
            {count > 1 && <button aria-label={"Remove label " + number} title={"Remove label " + number}
              onClick={() => save(entries.filter((_, j) => i !== j), "Remove label " + number)}>
              <X size={15} />
            </button>}
          </div>
        );
      })}
      <div className="slot-actions">
        <button disabled={count >= capacity} onClick={() => save([...entries, { text: "" }], "Add label")}>
          <Plus size={14} /> Add label
        </button>
        <button disabled={entries.every(entry => entry.slotWidth === undefined)}
          onClick={() => save(entries.map(({ text }) => ({ text })), "Reset label widths")}>
          Auto widths
        </button>
      </div>
      {fits && limited && <p className="field-note grid-warning">Slot widths reduced to fit the holder. Widen it or use Auto widths.</p>}
    </div>
  );
}
