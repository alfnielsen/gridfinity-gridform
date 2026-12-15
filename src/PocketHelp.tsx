import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";

export const pocketHelp = {
  depth: ["Depth", "The green arrow measures depth straight in from the sketch plane to the floor center. Both pockets are 8 mm deep."],
  floorAngle: ["Floor angle", "Tilt the floor without changing the wall angle. Positive angles slope down in the floor direction. Negative angles slope up."],
  cutAngle: ["Cut angle", "A 90° cut goes straight in. Smaller angles shift the bottom farther sideways at the same depth."],
  clearAbove: ["Clear above floor", "Turn this on to remove the overhang shown in green. The floor and the opposite wall stay in place."],
  floorDirection: ["Floor direction", "The arrow shows which way a positive floor angle slopes down. A negative angle reverses the slope."],
  cutDirection: ["Cut direction", "The arrow shows where the bottom shifts relative to the opening, viewed from the sketch plane."],
};
export type PocketTopic = keyof typeof pocketHelp;

// Side views of the example pockets. Coordinates are in mm, with depth
// increasing down the page. The 55° cut travels left and the 30° floor drops right.
function Section({ sloped, tilted, clear, dimension, depth = 8 }: {
  sloped?: boolean; tilted?: boolean; clear?: boolean; dimension?: boolean;
  depth?: number;
}) {
  const run = tilted ? 1 / Math.tan(55 * Math.PI / 180) : 0;
  const slope = sloped ? Math.tan(Math.PI / 6) : 0;
  const half = 13 / (1 + run * slope);
  const mid = -depth * run;
  const left = mid - half, right = mid + half;
  const low = depth + half * slope, high = depth - half * slope;
  const wall = clear ? left : -13;
  const outline = `M-23 0 H${wall} L${left} ${high} L${right} ${low} L13 0 H23`;
  return (
    <svg viewBox="-23 -1 46 22" aria-hidden="true">
      <path d={outline + " V21 H-23 Z"} fill="#ffe1c9" />
      <path d="M-13 0 H13" stroke="#a5aca4" strokeDasharray="1.5 1" strokeWidth=".35" />
      <path d={outline} fill="none" stroke="#953e18" strokeWidth=".85" strokeLinejoin="round" />
      {clear && <>
        <path d={`M${left} 0 H-13 L${left} ${high} Z`} fill="#a5ddd4" />
        <path d={`M-13 0 L${left} ${high}`} stroke="#126d63" strokeDasharray="1 1" strokeWidth=".5" />
        <path d={`M${left} 0 V${high}`} stroke="#126d63" strokeWidth="1" />
      </>}
      {dimension && <g transform={`translate(${mid} 0)`} fill="#126d63">
        <path d="M0 0 V8" stroke="#126d63" strokeWidth=".65" />
        <path d="M0 0 l-1.2 2.4 h2.4 Z M0 8 l-1.2 -2.4 h2.4 Z" />
      </g>}
    </svg>
  );
}

function Examples({ topic, direction }: { topic: PocketTopic; direction: number }) {
  if (topic === "cutDirection" || topic === "floorDirection")
    return (
      <svg className="pocket-compass" viewBox="0 0 300 126" aria-hidden="true">
        <circle cx="150" cy="63" r="40" fill="#ecf6f2" stroke="#b3cbc2" />
        <path d="M105 63 H195 M150 18 V108" stroke="#82968b" strokeDasharray="3 3" />
        <g textAnchor="middle" fill="#42544c" fontSize="13">
          <text x="150" y="13">90° (+Y)</text><text x="150" y="123">270°</text>
          <text x="226" y="67">0° (+X)</text><text x="82" y="67">180°</text>
        </g>
        <g transform={`translate(150 63) rotate(${-direction})`} fill="#126d63">
          <circle r="4" /><path d="M0 -1.6 H26 V-6 L38 0 26 6 V1.6 H0Z" />
        </g>
      </svg>
    );
  const clearance = topic === "clearAbove";
  const floor = topic === "floorAngle";
  const depth = topic === "depth";
  const labels = clearance ? ["Off", "On"] : floor ? ["0° floor", "30° floor"]
    : depth ? ["8 mm straight", "8 mm angled"] : ["90° cut", "55° cut"];
  return (
    <div className="pocket-examples" aria-hidden="true">
      {labels.map((label, i) => <div key={label}>
        <Section tilted={clearance || (!floor && i === 1)} sloped={floor && i === 1}
          clear={clearance && i === 1} depth={floor ? 11 : 8} dimension={depth} />
        {clearance && <Section tilted sloped clear={i === 1} depth={12} />}
        <span>{label}</span>
      </div>)}
    </div>
  );
}

export function PocketHelp({ id, anchor, topic, direction, dismiss }: {
  id: string;
  anchor: HTMLButtonElement;
  topic: PocketTopic;
  direction: number;
  dismiss: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = panel.current!;
    const position = () => {
      const rect = anchor.getBoundingClientRect();
      const track = anchor.closest(".timeline-track")?.getBoundingClientRect();
      if (rect.bottom < Math.max(0, track?.top ?? 0) ||
          rect.top > Math.min(innerHeight, track?.bottom ?? innerHeight)) return dismiss();
      const right = anchor.closest(".pocket-row")!.getBoundingClientRect().right + 12;
      const beside = right + el.offsetWidth < innerWidth - 8;
      const above = rect.top - el.offsetHeight - 8;
      const top = beside ? rect.top + (rect.height - el.offsetHeight) / 2
        : above >= 8 ? above : rect.bottom + 8;
      el.style.left = (beside ? right : (innerWidth - el.offsetWidth) / 2) + "px";
      el.style.top = Math.max(8, Math.min(top, innerHeight - el.offsetHeight - 8)) + "px";
    };
    position();
    const outside = (e: Event) => {
      if (!el.contains(e.target as Node) && !anchor.contains(e.target as Node)) dismiss();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      dismiss();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    window.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
      window.removeEventListener("keydown", escape, true);
    };
  }, [anchor, dismiss]);
  return createPortal(
    <div className="pocket-help" ref={panel} role="tooltip" id={id}>
      <strong>{pocketHelp[topic][0]}</strong>
      <Examples topic={topic} direction={direction} />
      <p>{pocketHelp[topic][1]}</p>
    </div>, document.body,
  );
}
