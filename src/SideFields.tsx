import type { Side } from "./model";
const sides: Side[] = ["left", "right", "front", "back"];
export function SideFields({
  label,
  values,
  onChange,
}: {
  label: "offset" | "padding";
  values?: Partial<Record<Side, number>>;
  onChange: (side: Side, value: number) => void;
}) {
  return (
    <div
      className="offsets"
      role="group"
      aria-label={label === "padding" ? "Text padding" : "Outer offset"}
    >
      {sides.map((side) => {
        const value = values?.[side] ?? 0;
        return (
          <label key={side}>
            <span>{side}</span>
            <div>
              <input
                type="number"
                aria-label={
                  side + (label === "padding" ? " padding (mm)" : " offset")
                }
                key={value}
                defaultValue={value}
                min="0"
                max="500"
                step="0.1"
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
                onBlur={(e) => {
                  const input = e.currentTarget;
                  const next = Math.max(
                    0,
                    Math.min(500, input.valueAsNumber || 0),
                  );
                  input.value = String(next);
                  if (next !== value) onChange(side, next);
                }}
              />
              <small>mm</small>
            </div>
          </label>
        );
      })}
    </div>
  );
}
