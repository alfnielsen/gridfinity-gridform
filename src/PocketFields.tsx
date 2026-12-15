import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { CircleHelp } from "lucide-react";
import { type PocketSettings } from "./model";
import { numberField } from "./numberField";
import { PocketHelp, pocketHelp, type PocketTopic } from "./PocketHelp";

export function PocketFields({ value = {}, onChange, children, operation }: {
  value?: PocketSettings;
  onChange: (pocket: PocketSettings, label: string) => void;
  children: ReactNode;
  operation: "cut" | "extrude";
}) {
  const { floorAngle = 0, cutAngle = 90 } = value;
  const id = useId();
  const [help, setHelp] = useState<{
    topic: PocketTopic; anchor: HTMLButtonElement; pinned: boolean;
  }>();
  const timer = useRef<number>(undefined);
  const dismiss = useCallback(() => setHelp(undefined), []);
  const cancelHide = () => window.clearTimeout(timer.current);
  useEffect(() => cancelHide, []);
  if (operation === "extrude") return children;

  function row(topic: PocketTopic, field: ReactNode) {
    const active = help?.topic === topic;
    const show = (anchor: HTMLButtonElement, pinned = false) => {
      cancelHide();
      setHelp({ topic, anchor, pinned });
    };
    return (
      <div className="pocket-row" key={topic}>
        {field}
        <span className="pocket-hint" onPointerEnter={cancelHide}
          onPointerLeave={() => {
            if (active && !help.pinned) timer.current = window.setTimeout(dismiss, 220);
          }}>
          <button type="button" aria-label={pocketHelp[topic][0] + " help"}
            aria-describedby={active ? id : undefined}
            onPointerEnter={e => {
              if (e.pointerType === "mouse" && !help?.pinned) show(e.currentTarget);
            }}
            onFocus={e => {
              if (e.currentTarget.matches(":focus-visible")) show(e.currentTarget);
            }}
            onBlur={dismiss}
            onClick={e => active && help.pinned ? dismiss() : show(e.currentTarget, true)}>
            <CircleHelp size={15} aria-hidden="true" />
          </button>
          {active && <PocketHelp id={id} anchor={help.anchor} topic={topic} dismiss={dismiss}
            direction={(topic === "cutDirection" ? value.cutDirection : value.floorDirection) ?? 0} />}
        </span>
      </div>
    );
  }
  const direction = (key: "floorDirection" | "cutDirection", label: string) =>
    row(key, numberField(label + " (°)", value[key] ?? 0,
      n => onChange({ ...value, [key]: n }, label + " · " + n + "°"), 0, 360));
  return (
    <div className="pocket-fields">
      {row("depth", children)}
      {row("floorAngle", numberField("Floor angle (°)", floorAngle,
        n => onChange({ ...value, floorAngle: n }, "Floor angle · " + n + "°"), -89, 89))}
      {floorAngle !== 0 && direction("floorDirection", "Floor direction")}
      {row("cutAngle", numberField("Cut angle (°)", cutAngle,
        n => onChange({ ...value, cutAngle: n }, "Cut angle · " + n + "°"), 1, 90))}
      {cutAngle !== 90 && <>
        {direction("cutDirection", "Cut direction")}
        {row("clearAbove", <label className="toggle-row">
          <span>Clear above floor</span>
          <input type="checkbox" checked={!!value.clearAbove}
            onChange={e => onChange({ ...value, clearAbove: e.target.checked },
              e.target.checked ? "Clear above floor" : "Keep overhang")} />
          <i />
        </label>)}
      </>}
    </div>
  );
}
