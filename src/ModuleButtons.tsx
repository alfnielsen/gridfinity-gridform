import type { Mode } from "./model";

export const typeNames = { grid: "Base grid", box: "Box", custom: "Cut-out" } satisfies Record<Mode, string>;

type Props = {
  mode?: Mode;
  onSelect: (mode: Mode) => void;
  disabled?: boolean;
  inert?: boolean;
};

export function ModuleButtons({ mode, onSelect, disabled, inert }: Props) {
  return (
    <div className="module-list" role="group" aria-label="Module type" inert={inert}>
      {(["grid", "box", "custom"] as const).map(type => (
        <button
          key={type}
          disabled={disabled}
          aria-pressed={mode === undefined ? undefined : type === mode}
          title={mode === undefined ? "New " + typeNames[type].toLowerCase() : undefined}
          onClick={() => onSelect(type)}
        >
          <ModuleIcon mode={type} />
          {typeNames[type]}
        </button>
      ))}
    </div>
  );
}

function ModuleIcon({ mode }: { mode: Mode }) {
  const pt = (x: number, y: number, z: number) =>
    [33 + x * 10 - y * 10, 19 + x * 5 + y * 5 - z * 9].join(",");
  const poly = (points: number[][], color: string) => (
    <polygon
      points={points.map((p) => pt(p[0], p[1], p[2])).join(" ")}
      fill={color}
    />
  );
  return (
    <svg viewBox="0 0 66 40" className="module-icon" aria-hidden="true">
      <g stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round">
        {mode === "grid" ? (
          [
            [-1.3, -1.3],
            [0, -1.3],
            [-1.3, 0],
            [0, 0],
          ].map(([x, y]) => (
            <g key={x + "," + y}>
              {poly(
                [
                  [x, y, 0.25],
                  [x + 1.3, y, 0.25],
                  [x + 1.3, y + 1.3, 0.25],
                  [x, y + 1.3, 0.25],
                ],
                "var(--tile-top)",
              )}
              {poly(
                [
                  [x + 0.19, y + 0.19, 0.25],
                  [x + 1.11, y + 0.19, 0.25],
                  [x + 1.11, y + 1.11, 0.25],
                  [x + 0.19, y + 1.11, 0.25],
                ],
                "var(--tile-hole)",
              )}
              {poly(
                [
                  [x, y + 1.3, 0.25],
                  [x + 1.3, y + 1.3, 0.25],
                  [x + 1.3, y + 1.3, -0.05],
                  [x, y + 1.3, -0.05],
                ],
                "var(--tile-side)",
              )}
              {poly(
                [
                  [x + 1.3, y, 0.25],
                  [x + 1.3, y + 1.3, 0.25],
                  [x + 1.3, y + 1.3, -0.05],
                  [x + 1.3, y, -0.05],
                ],
                "var(--tile-side)",
              )}
            </g>
          ))
        ) : (
          <>
            {poly(
              [
                [-1, -1, 0.95],
                [1.3, -1, 0.95],
                [1.3, 1, 0.95],
                [-1, 1, 0.95],
              ],
              "var(--tile-top)",
            )}
            {poly(
              [
                [-1, 1, 0.95],
                [1.3, 1, 0.95],
                [1.3, 1, -0.35],
                [-1, 1, -0.35],
              ],
              "var(--tile-side)",
            )}
            {poly(
              [
                [1.3, -1, 0.95],
                [1.3, 1, 0.95],
                [1.3, 1, -0.35],
                [1.3, -1, -0.35],
              ],
              "var(--tile-top)",
            )}
            {mode === "box" ? (
              poly(
                [
                  [-0.72, -0.72, 0.95],
                  [1.01, -0.72, 0.95],
                  [1.01, 0.72, 0.95],
                  [-0.72, 0.72, 0.95],
                ],
                "var(--tile-hole)",
              )
            ) : (
              <ellipse
                cx="34"
                cy="11.5"
                rx="8"
                ry="3.5"
                fill="var(--tile-hole)"
              />
            )}
          </>
        )}
      </g>
    </svg>
  );
}
