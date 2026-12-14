import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { Entity } from "../src/model";
import { ConstraintPanel } from "../src/ConstraintPanel";
import {
  constraintKind,
  constraintPaths,
  relationNames,
} from "../src/ConstraintIcon";
import { groupLabels, type GroupAction } from "../src/sketchActions";

function renderPanel(actions: GroupAction[] = []) {
  const noop = () => {};
  return renderToStaticMarkup(
    <ConstraintPanel
      active={actions.length ? null : "parallel"}
      hints={{ ...relationNames, smart: "Choose geometry" }}
      choose={noop}
      canComplete
      complete={noop}
      selectionSize={actions.length ? 3 : 0}
      actions={actions}
      constrain={noop}
      clear={noop}
    />,
  );
}

test("the side panel offers a distinct icon for every individual tool", () => {
  const html = renderPanel();
  expect(html).toContain('<aside aria-label="Add constraints"');
  expect(html).toContain('aria-pressed="true" title="Parallel');
  const { spaceX, spaceY, unfix, ...tools } = constraintPaths;
  const paths = Object.values(tools);
  expect(new Set(paths).size).toBe(paths.length);
  expect(html.match(/<button /g)).toHaveLength(paths.length);
  for (const path of paths) expect(html).toContain(`<path d="${path}"`);
});

test("selection constraints pair each action with its own icon and label", () => {
  const actions = Object.keys(groupLabels) as GroupAction[];
  const html = renderPanel(actions);
  expect(html).toContain("Constrain selection");
  expect(html).not.toContain("Smart dimension");
  const paths = actions.map((action) => constraintPaths[action]);
  expect(new Set(paths).size).toBe(actions.length);
  for (const action of actions) {
    expect(html).toContain(groupLabels[action]);
    expect(html).toContain(`<path d="${constraintPaths[action]}"`);
  }
});

test("curve constraints have specific tools and identify saved relations by their target", () => {
  const panel = renderPanel();
  const rule = {
    id: "join",
    kind: "pointOnCurve" as const,
    a: { entity: "line", handle: "node1" },
    b: { entity: "rim", curve: 0 },
  };
  const base = { id: "rim", x: 0, y: 0 };
  const targets: [Entity, string][] = [
    [{ ...base, kind: "circle", radius: 3 }, "Point on circle"],
    [{ ...base, kind: "ellipse", width: 7, height: 3 }, "Point on ellipse"],
    [
      {
        ...base,
        kind: "path",
        standalone: true,
        segments: [{ kind: "arc", radius: 3, angle: 0, sweep: 90 }],
      },
      "Point on arc",
    ],
  ];
  for (const [target, label] of targets) {
    expect(panel).toContain("<span>" + label + "</span>");
    expect(relationNames[constraintKind(rule, [target])]).toBe(label);
  }
});
