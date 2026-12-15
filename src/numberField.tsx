import { Field, type Topic } from "./help/Field";
import { round } from "./model";

export function numberField(
  topic: Topic,
  name: string,
  value: number,
  update: (n: number) => void,
  min?: number,
  max?: number,
  linked: boolean | string = false,
) {
  return (
    <Field topic={topic} label={name} key={name}
      direction={topic === "cutDirection" || topic === "floorDirection" ? value : undefined}>
      <input
        aria-label={name}
        type="number"
        readOnly={!!linked}
        title={typeof linked === "string" ? linked : linked ? "Edit this value in Parameters" : undefined}
        step="any"
        key={value}
        defaultValue={round(value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const n = e.target.valueAsNumber;
          e.target.value = String(round(value));
          if (Number.isFinite(n) && n !== round(value))
            update(Math.max(min ?? -10000, Math.min(max ?? 10000, n)));
        }}
      />
    </Field>
  );
}
