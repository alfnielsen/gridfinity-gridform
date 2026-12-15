import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { FeatureTimeline, timelineItems } from "../src/FeatureTimeline";
import { inspectFeatures, previewThrough } from "../src/featureInspection";
import { GridFeatureEditor } from "../src/GridFeatureEditor";
import { BoxFeatureEditor } from "../src/BoxFeatureEditor";
import {
  shareWallThickness,
  boxFeatureChange,
  boxFeatureList,
  boxKinds,
} from "../src/boxFeatures";
import { newGridFeature } from "../src/gridFeatures";
import { initialProject, type Step } from "../src/model";

test("Outer offset appears in addition order alongside other grid features", () => {
  const doc = initialProject();
  expect(timelineItems(doc).map((i) => i.id)).toEqual(["base"]);
  const floor = newGridFeature("floor");
  const handle = { ...newGridFeature("handle"), suppressed: true };
  doc.presets.grid.gridFeatures = [floor, newGridFeature("offset"), handle];
  const items = timelineItems(doc);
  expect(items.map((i) => i.title)).toEqual([
    "Base grid",
    "Floor",
    "Outer offset",
    "Handle",
  ]);
  expect(items.at(-1)?.detail).toBe("Suppressed");
  const panel = renderToStaticMarkup(
    <GridFeatureEditor
      params={doc.presets.grid}
      active={floor.id}
      manage={() => {}}
      select={() => {}}
      change={() => {}}
    />,
  );
  expect(panel).toContain("Include outer offsets");
  expect(panel).not.toContain("Handle");
  expect(panel).not.toContain("Add feature");
});

test("Box starts with the base alone and keeps partitions available after adding one", () => {
  const doc = initialProject();
  doc.mode = "box";
  const p = doc.presets.box;
  expect(timelineItems(doc).map((i) => i.id)).toEqual(["base"]);
  const order = [...boxKinds("box")].reverse();
  for (const kind of order) {
    Object.assign(p, boxFeatureChange(p, "box", kind, "add"));
    if (kind !== "partition")
      expect(boxFeatureChange(p, "box", kind, "add")).toEqual({});
  }
  expect(p).toMatchObject({
    label: true,

    bottomRecess: { enabled: true },
    screws: true,
    magnets: true,
    scoop: true,
  });
  const items = timelineItems(doc);
  expect(items.map((i) => i.id)).toEqual(["base", ...order]);
  const library = renderToStaticMarkup(
    <BoxFeatureEditor
      mode="box"
      active="add"
      params={p}
      manage={() => {}}
      select={() => {}}
      change={() => {}}
    >
      {null}
    </BoxFeatureEditor>,
  );
  expect(library.match(/Already added/g)).toHaveLength(7);
  expect(library).toContain("Add partition");
  expect(library).toContain("Edit front wall");
  expect(
    boxFeatureChange(p, "box", "partition", "add").boxFeatures,
  ).toHaveLength(order.length + 1);
  const html = renderToStaticMarkup(
    <FeatureTimeline
      items={items}
      active="walls"
      locked={false}
      inert={false}
      onSelect={() => {}}
    />,
  );
  expect(html.match(/aria-current="step"/g)).toHaveLength(1);
  expect(html.match(/class="node-icon"/g)).toHaveLength(items.length);
});

test("Cut-out shares the Box library and keeps the foot features independent", () => {
  const doc = initialProject();
  doc.mode = "custom";
  const p = doc.presets.custom;
  const library = renderToStaticMarkup(
    <BoxFeatureEditor
      mode="custom"
      active="add"
      params={p}
      manage={() => {}}
      select={() => {}}
      change={() => {}}
    >
      {null}
    </BoxFeatureEditor>,
  );
  expect(library).toContain("Add magnet pockets");
  expect(library).toContain("Add screw holes");
  expect(library).toContain("Add finger scoop");
  expect(boxKinds("custom")).toEqual(boxKinds("box"));
  for (const kind of ["magnets", "screws"]) {
    Object.assign(p, boxFeatureChange(p, "custom", kind, "add"));
    expect(boxFeatureChange(p, "custom", kind, "add")).toEqual({});
  }
  expect(timelineItems(doc).map((i) => i.id)).toEqual(["base", "magnets", "screws"]);
  expect(p).toMatchObject({ magnets: true, screws: true });
  Object.assign(p, boxFeatureChange(p, "custom", "magnets", "toggle"));
  expect(p).toMatchObject({ magnets: false, screws: true });
  Object.assign(p, boxFeatureChange(p, "custom", "screws", "delete"));
  Object.assign(p, boxFeatureChange(p, "custom", "magnets", "toggle"));
  expect(p).toMatchObject({ magnets: true, screws: false });
});

test("Cut-out keeps preset settings separate from numbered operations and drafts", () => {
  const doc = initialProject();
  doc.mode = "custom";
  doc.steps = [
    {
      id: "s",
      kind: "sketch",
      face: { index: 0, origin: [0, 0, 0], normal: [0, 0, 1] },
      outline: [],
      entities: [],
    },
    { id: "cut1", kind: "cut", sketch: "s", depth: 3 },
  ];
  const edit: Step = { id: "cut1", kind: "extrude", sketch: "s", depth: 8 };
  const items = timelineItems(doc, edit);
  expect(items.map((i) => i.title)).toEqual([
    "Cut-out box",
    "Sketch 1",
    "Extrusion 2",
  ]);
  expect(items.at(-1)?.step).toBe(edit);
  expect(timelineItems(doc).at(-1)?.title).toBe("Pocket cut 2");
  const draft = timelineItems(doc, { ...edit, id: "new" });
  expect(draft.at(-1)).toMatchObject({ title: "Extrusion 3", detail: "Draft" });
  expect(doc.steps).toHaveLength(2);
});

test("suppression preserves the order and saved settings, deletion resets only that feature", () => {
  const doc = initialProject();
  doc.mode = "box";
  const p = doc.presets.box;
  Object.assign(p, boxFeatureChange(p, "box", "label", "add"));
  p.tabWidth = "left";
  Object.assign(p, boxFeatureChange(p, "box", "edge", "add"));
  p.topEdge = "flat";
  p.surfaceOffset = 4;
  for (const kind of ["edge", "label"] as const) {
    Object.assign(p, boxFeatureChange(p, "box", kind, "toggle"));
  }
  expect(p.topEdge).toBe("stackable");
  expect(p.surfaceOffset).toBeUndefined();
  expect(p.label).toBe(false);
  expect(
    timelineItems(doc)
      .slice(1)
      .map((i) => i.detail),
  ).toEqual(["Suppressed", "Suppressed"]);
  const restored = JSON.parse(JSON.stringify(p));
  for (const kind of ["label", "edge"] as const) {
    Object.assign(restored, boxFeatureChange(restored, "box", kind, "toggle"));
  }
  expect(restored).toMatchObject({
    topEdge: "flat",
    surfaceOffset: 4,
    label: true,
    tabWidth: "left",
  });
  Object.assign(restored, boxFeatureChange(restored, "box", "label", "delete"));
  expect(restored).toMatchObject({
    topEdge: "flat",
    surfaceOffset: 4,
    label: false,
  });
  expect(restored.tabWidth).toBeUndefined();
  expect(boxFeatureList(restored, "box").map((f) => f.kind)).toEqual(["edge"]);
});

test("older projects retain their configured customizations without unrelated entries", () => {
  const doc = initialProject();
  doc.presets.grid.offsets.left = 8;
  expect(timelineItems(doc).map((i) => i.title)).toEqual([
    "Base grid",
    "Outer offset",
  ]);
  doc.mode = "box";
  Object.assign(doc.presets.box, {
    wallThickness: 1.6,
    surfaceOffset: 3,
    screws: true,
  });
  expect(timelineItems(doc).map((i) => i.id)).toEqual([
    "base",
    "edge",
    "walls",
    "screws",
  ]);
  doc.mode = "custom";
  Object.assign(doc.presets.custom, { label: true, magnets: true, screws: true });
  expect(timelineItems(doc).map((i) => i.id)).toEqual(["base", "label", "magnets", "screws"]);
});

test("sharing wall thickness leaves an unadded or suppressed editor out of the model", () => {
  const p = shareWallThickness(initialProject().presets.custom, "custom", 1.8);
  expect(boxFeatureList(p, "custom")).toEqual([]);
  Object.assign(p, boxFeatureChange(p, "custom", "walls", "add"));
  expect(p.wallThickness).toBe(1.8);
  Object.assign(p, boxFeatureChange(p, "custom", "walls", "toggle"));
  const shared = shareWallThickness(p, "custom", 2);
  expect(shared.wallThickness).toBeUndefined();
  Object.assign(shared, boxFeatureChange(shared, "custom", "walls", "toggle"));
  expect(shared.wallThickness).toBe(2);
});

test("the selected row opens its editor inline and can collapse without losing selection", () => {
  const doc = initialProject();
  const floor = newGridFeature("floor");
  doc.presets.grid.gridFeatures = [floor, newGridFeature("offset")];
  const items = timelineItems(doc);
  const render = (collapsed: boolean) => renderToStaticMarkup(
    <FeatureTimeline
      items={items}
      active={floor.id}
      collapsed={collapsed}
      locked={false}
      inert={false}
      onSelect={() => {}}
    >
      <label>Floor thickness<input type="number" /></label>
    </FeatureTimeline>,
  );
  const open = render(false);
  const rows = open.split('class="timeline-entry"').slice(1);
  expect(rows).toHaveLength(3);
  expect(open.match(/aria-expanded="true"/g)).toHaveLength(1);
  expect(rows[1]).toContain('aria-expanded="true"');
  expect(rows[1]).toContain("Floor thickness");
  expect(open.match(/Floor thickness/g)).toHaveLength(1);

  const closed = render(true);
  expect(closed).toContain('aria-current="step"');
  expect(closed).not.toContain('aria-expanded="true"');
  expect(closed).not.toContain("Floor thickness");
});

test("rollback keeps later features visible and disables editing their settings", () => {
  const doc = initialProject();
  const floor = newGridFeature("floor");
  const holes = newGridFeature("magnets");
  doc.presets.grid.gridFeatures = [floor, holes];
  const items = timelineItems(doc);
  const earlier = previewThrough(doc, floor.id);
  const html = renderToStaticMarkup(
    <FeatureTimeline items={items} active={floor.id} cursor={1}
      inspection={inspectFeatures(earlier, items.slice(0, 2))}
      onAction={() => {}} onRoll={() => {}} onSelect={() => {}}
      locked={false} inert={false} />,
  );
  expect(html).toContain('aria-valuetext="Through Floor"');
  expect(html).toContain('aria-orientation="vertical"');
  expect(html).toContain('aria-label="Roll to end"');
  expect(html).toContain("Magnet pockets");
  expect(html.match(/data-later="true"/g)).toHaveLength(1);
  expect(html).not.toContain('draggable="true"');
  expect(html).not.toContain("data-issue");
});
