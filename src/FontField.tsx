import { Field } from "./help/Field";
import { defaultFont, labelFonts, type LabelFont } from "./model";

export function FontField({
  label,
  value = defaultFont,
  onChange,
}: {
  label: string;
  value?: LabelFont;
  onChange: (font: LabelFont) => void;
}) {
  return (
    <Field topic="font" label="Font">
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value as LabelFont)}
      >
        {labelFonts.map((name) => (
          <option key={name}>{name}</option>
        ))}
      </select>
    </Field>
  );
}
