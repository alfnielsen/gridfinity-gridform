import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { GridFeatureEditor } from "../src/GridFeatureEditor";
import { newGridFeature } from "../src/gridFeatures";
import { HelpContent, topics, type Topic } from "../src/help/Field";
import { initialProject } from "../src/model";
import { SolidFields } from "../src/ModelTools";
import { WallEditor } from "../src/WallEditor";

test("Every help topic has a title, an illustration and explanatory text", () => {
  for (const topic of Object.keys(topics) as Topic[]) {
    const markup = renderToStaticMarkup(<HelpContent topic={topic} />);
    expect(markup).toContain("<svg");
    expect(markup).toMatch(/<strong>.+<\/strong>/);
    expect(markup).toMatch(/<p>.+<\/p>/);
    expect(markup).not.toContain("NaN");
  }
});

test("Depth illustrates the selected operation, and directions reflect the current setting", () => {
  expect(renderToStaticMarkup(<HelpContent topic="extrude" />)).toContain("outward");
  expect(renderToStaticMarkup(<HelpContent topic="depth" />)).toContain("floor center");
  expect(renderToStaticMarkup(<HelpContent topic="floorDirection" direction={123} />)).toContain("rotate(-123)");
});

test("A grid feature has help for each input, including conditional controls", () => {
  const params = initialProject().presets.grid;
  const wall = newGridFeature("wall");
  if (wall.kind !== "wall") throw Error("Expected a wall");
  const render = (enabled: boolean) =>
    renderToStaticMarkup(
      <GridFeatureEditor
        params={{ ...params, gridFeatures: [{ ...wall, cornerLayerHolder: enabled }] }}
        active={wall.id}
        select={() => {}}
        change={() => {}}
        manage={() => {}}
      />,
    );
  expect(render(false)).not.toContain("Holder height help");
  const markup = render(true);
  for (const name of [
    "Wall sides",
    "Height",
    "Thickness",
    "Outer radius",
    "Corner layer holder",
    "Holder height",
    "Reach",
  ])
    expect(markup).toContain('aria-label="' + name + ' help"');
  expect(markup).not.toMatch(/<label[^>]*>[^<]*<button/);
});

test("Wall openings and pattern settings show guides for their own dimensions", () => {
  const params = initialProject().presets.box;
  const wall = renderToStaticMarkup(
    <WallEditor
      params={{ ...params, walls: { front: { kind: "cutout", width: 30, angle: 10, topRadius: 2, bottomRadius: 3 } } }}
      side="front"
      mode="box"
      onChange={() => {}}
    />,
  );
  expect(wall).toContain("Width at rim help");
  expect(wall).toContain("Angle from vertical help");
  expect(wall).not.toContain("Pane width help");
  const pattern = renderToStaticMarkup(
    <SolidFields
      value={{
        kind: "pattern",
        id: "p",
        source: "s",
        layout: "circular",
        axis: 2,
        count: 4,
        spacing: 15,
        sweep: 360,
        center: [0, 0, 0],
      }}
      items={[]}
      locked={[]}
      edit={() => {}}
    />,
  );
  expect(pattern).toContain("Rotation axis help");
  expect(pattern).toContain("Sweep help");
  expect(pattern).toContain("Center X help");
  expect(pattern).not.toContain("Spacing help");
});
