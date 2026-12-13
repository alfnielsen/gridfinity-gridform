import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ConstraintPanel } from "../src/ConstraintPanel";
import { constraintPaths, relationNames } from "../src/ConstraintIcon";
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
