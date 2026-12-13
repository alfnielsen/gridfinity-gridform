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
    <label className="number-field">
      Font
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value as LabelFont)}
      >
        {labelFonts.map((name) => (
          <option key={name}>{name}</option>
        ))}
      </select>
    </label>
  );
}
