import type { ReactElement, ReactNode } from "react";

export type Guide = readonly [title: string, description: string, diagram: ReactElement];

// Each drawing uses a 144 × 88 canvas. Orange is the part, teal is the setting.
export function Figure({ children }: { children: ReactNode }) {
  return (
    <svg
      className="help-figure"
      viewBox="0 0 144 88"
      aria-hidden="true"
      fill="#ffe1c9"
      stroke="#953e18"
      strokeWidth="1.8"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

export function pair(a: string, first: ReactNode, b: string, second: ReactNode) {
  return (
    <div className="help-pair" aria-hidden="true">
      <div>
        <Figure>{first}</Figure>
        <span>{a}</span>
      </div>
      <div>
        <Figure>{second}</Figure>
        <span>{b}</span>
      </div>
    </div>
  );
}

export function guide(d: string) {
  return <path d={d} fill="none" stroke="#82968b" strokeWidth="1.2" strokeDasharray="3 3" />;
}

export function mark(d: string, fill = "none") {
  return <path d={d} stroke="#126d63" strokeWidth="2" fill={fill} />;
}

export const mint = "#a5ddd4";
export const teal = "#126d63";

export function arrow(x: number, y: number, length: number, angle = 0, single = false) {
  const size = Math.min(5, length / 3);
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle})`} stroke="none" fill={teal}>
      <rect x={single ? 0 : size} y="-.8" width={length - size * (single ? 1 : 2)} height="1.6" />
      {!single && <path d={`M0 0 L${size} -2.6 V2.6Z`} />}
      <path d={`M${length} 0 l${-size} -2.6 v5.2Z`} />
    </g>
  );
}

export function dot(x: number, y: number, r = 2) {
  return <circle cx={x} cy={y} r={r} fill={teal} stroke="none" />;
}

export function text(x: number, y: number, value: string, size = 10) {
  return (
    <text x={x} y={y} textAnchor="middle" fill={teal} stroke="none" fontSize={size} fontWeight="600">
      {value}
    </text>
  );
}

export function plan(detail: ReactNode) {
  return (
    <Figure>
      <rect x="17" y="12" width="110" height="64" rx="6" />
      {detail}
    </Figure>
  );
}

export function roundPart(detail: ReactNode) {
  return (
    <Figure>
      <circle cx="72" cy="44" r="34" />
      {detail}
    </Figure>
  );
}
