import { beforeAll, expect, test } from "bun:test";
import init from "manifold-3d";
import { parse } from "opentype.js";
import {
  bodyColor,
  defaultLettering,
  defaultBottomRecess,
  defaultPartition,
  initialProject,
  footprintLabel,
  modelSize,
  transparentColor,
  type WallFeature,
} from "../src/model";
import { cutoutFit, maxPaneWidth, patternLayout, scoopRadius, wallArea } from "../src/wallFeatures";
import { createFeaturePicker, featureHighlight } from "../src/featureHighlight";
import { boxFeatureChange } from "../src/boxFeatures";
import { newGridFeature } from "../src/gridFeatures";
import { labelLayout, removableLabelIssue } from "../src/removableLabel";
import { previewBuilder } from "../src/preview";

let preview: ReturnType<typeof previewBuilder>;
beforeAll(async () => {
  const api = await init();
  api.setup();
  preview = previewBuilder(api);
});

test("cell labels use the measured footprint including an outer offset and box clearance", () => {
  const { grid, box } = initialProject().presets;
  grid.cols = 8;
  grid.gridFeatures = [{
    id: "offset", kind: "offset", fill: "solid", offsets: { ...grid.offsets, left: 6 },
  }];
  expect(footprintLabel(modelSize(preview(grid, "grid").bounds))).toBe("342 × 84 mm");
  grid.gridFeatures[0].suppressed = true;
  expect(footprintLabel(modelSize(preview(grid, "grid").bounds))).toBe("336 × 84 mm");
  expect(footprintLabel(modelSize(preview(box, "box").bounds))).toBe("83.5 × 83.5 mm");
});

test("box preview reuses patterns across height edits and updates changed holes and footprints", () => {
  const { box } = initialProject().presets;
  const plain = preview(box, "box");
  expect(plain.bounds[1]).toEqual([41.75, 41.75, 24.8]);
  const magnets = preview({ ...box, magnets: true }, "box");
  const holes = preview({ ...box, magnets: true, screws: true }, "box");
  expect(magnets.volume).toBeLessThan(plain.volume);
  expect(holes.volume).toBeLessThan(magnets.volume);

  const taller = preview({ ...box, units: 4 }, "box");
  expect(taller.bounds[1][2]).toBe(31.8);
  expect(preview({ ...box, cols: 4 }, "box").bounds[1][0]).toBe(83.75);
  expect(preview(box, "box").volume).toBeCloseTo(plain.volume, 6);
  expect(preview({ ...box, scoop: true }, "box").volume).toBeGreaterThan(
    plain.volume,
  );
  expect(
    preview(
      { ...box, partition: { ...defaultPartition, enabled: true } },
      "box",
    ).volume,
  ).toBeGreaterThan(plain.volume);
});

test("each magnet and screw count cuts the selected number of holes per foot in both presets", () => {
  for (const mode of ["box", "custom"] as const) {
    for (const [feature, field] of [["magnets", "magnetCount"], ["screws", "screwCount"]] as const) {
      const p = initialProject().presets[mode];
      const plain = preview(p, mode).volume;
      p[feature] = true;
      const perHole = (plain - preview(p, mode).volume) / 4;
      for (let count = 1; count <= 9; count++) {
        p[field] = count;
        expect(plain - preview(p, mode).volume).toBeCloseTo(count * perHole, 5);
      }
    }
  }
});

test("magnet layout keeps screw-only corners selectable and checks the bottom recess", () => {
  const doc = initialProject();
  doc.mode = "box";
  const p = doc.presets.box;
  Object.assign(p, { cols: 1, rows: 1, magnets: true, screws: true, magnetCount: 2 });
  const pick = createFeaturePicker(doc, preview(p, "box"));
  expect(pick([-13, -13, 1], 0)).toBe("magnets");
  expect(pick([-13, 13, 1], 0)).toBe("screws");
  expect(pick([-13, -13, 5], 0)).toBe("screws");
  p.bottomRecess = { ...defaultBottomRecess, enabled: true };
  expect(() => preview(p, "box")).not.toThrow();
  p.magnetCount = 1;
  expect(() => preview(p, "box")).toThrow("even pocket count");
  p.screwCount = 1;
  p.magnetCount = 8;
  expect(() => preview(p, "box")).toThrow("even screw hole count");
  p.screwCount = 2;
  p.bottomRecess.width = 18;
  expect(() => preview(p, "box")).toThrow("mounting holes");
});

test("foot magnet pitch moves preview cuts and respects the foot, screws and other pockets", () => {
  for (const mode of ["box", "custom"] as const) {
    const doc = initialProject();
    doc.mode = mode;
    const p = doc.presets[mode];
    Object.assign(p, { cols: 1, rows: 1, magnets: true, magnetCount: 9 });
    const extent = () => {
      const mesh = preview(p, mode);
      return Math.max(...featureHighlight(doc, mesh, "magnets").positions.filter((_, i) => i % 3 === 0));
    };
    expect(extent()).toBeCloseTo(16.25);
    p.magnetPitch = 21.5;
    expect(extent()).toBeCloseTo(14);
    p.magnetPitch = 13;
    expect(extent).toThrow("between pockets");
    p.magnetPitch = 29;
    expect(extent).toThrow("foot edge");
    p.magnetCount = 1;
    expect(extent()).toBeCloseTo(3.25);
    Object.assign(p, { magnetCount: 4, magnetPitch: 22, screws: true });
    expect(extent).toThrow("screw holes");
    p.magnetPitch = 18;
    expect(extent()).toBeCloseTo(12.25);
    p.bottomRecess = { ...defaultBottomRecess, enabled: true };
    expect(extent).toThrow("mounting holes");
  }
});

test("screw edits refresh the preview, picking and clearance checks independently", () => {
  const doc = initialProject();
  doc.mode = "custom";
  const p = doc.presets.custom;
  Object.assign(p, { cols: 1, rows: 1 });
  const mesh = () => preview(p, "custom");
  const plain = mesh().volume;
  p.screws = true;
  const removed = plain - mesh().volume;
  p.screwDiameter = 4;
  expect(plain - mesh().volume).toBeCloseTo(removed * (4 / 3) ** 2, 5);
  p.screwDepth = 3;
  expect(plain - mesh().volume).toBeCloseTo(removed * (4 / 3) ** 2 / 2, 5);
  p.screwPitch = 18;
  const moved = mesh();
  const points = featureHighlight(doc, moved, "screws").positions;
  expect(Math.max(...points.filter((_, i) => i % 3 === 0))).toBeCloseTo(11);
  expect(Math.max(...points.filter((_, i) => i % 3 === 2))).toBeCloseTo(3);
  const pick = createFeaturePicker(doc, moved);
  expect(pick([9, 9, 3], 0)).toBe("screws");
  expect(pick([13, 13, 3], 0)).not.toBe("screws");
  p.screwCount = 1;
  const centered = createFeaturePicker(doc, mesh());
  expect(centered([0, 0, 3], 0)).toBe("screws");
  expect(centered([9, 9, 3], 0)).not.toBe("screws");
  p.screwCount = 4;
  p.screwPitch = 31;
  expect(mesh).toThrow("foot edge");
  p.screwPitch = 4;
  expect(mesh).toThrow("between holes");
  p.screwPitch = 18;
  p.bottomRecess = { ...defaultBottomRecess, enabled: true };
  expect(mesh).toThrow("mounting holes");
  p.bottomRecess.enabled = false;
  Object.assign(p, { magnets: true, magnetCount: 1, screwPitch: 6 });
  expect(mesh).toThrow("screw holes");
});

test("magnet preview updates diameter and depth independently and highlights the pocket", () => {
  const doc = initialProject();
  doc.mode = "custom";
  const p = doc.presets.custom;
  const plain = preview(p, "custom").volume;
  p.magnets = true;
  const removed = plain - preview(p, "custom").volume;
  p.magnetDiameter = 5;
  expect(plain - preview(p, "custom").volume).toBeCloseTo(removed * (5 / 6.5) ** 2, 5);
  p.magnetDepth = 5.2;
  const mesh = preview(p, "custom");
  expect(plain - mesh.volume).toBeCloseTo(removed * (5 / 6.5) ** 2 * 5.2 / 2.4, 5);
  const points = featureHighlight(doc, mesh, "magnets").positions;
  expect(Math.max(...points.filter((_, i) => i % 3 === 2))).toBeCloseTo(5.2);
});

test("recess dimensions update across edits and the ceiling follows the inside floor", () => {
  const { box, custom } = initialProject().presets;
  const recess = { ...defaultBottomRecess, enabled: true, material: "transparent" as const };
  const clear = preview({ ...box, bottomRecess: recess }, "box");
  expect(clear.volume).toBeLessThan(preview(box, "box").volume);
  expect(clear.coloredParts?.[0].color).toBe(transparentColor);
  const cross = preview({ ...box, bottomRecess: { ...recess, crossSupport: true } }, "box");
  expect(cross.volume - clear.volume).toBeCloseTo(box.cols * box.rows * 5.55 * 1.25 * (32 - 1.25), 4);
  const wider = { ...recess, width: 23, length: 20, material: "color" as const };
  const insert = preview({ ...custom, bottomRecess: wider, surfaceOffset: 6 }, "custom");
  const roof = insert.coloredParts![0];
  const heights = roof.vertices.filter((_, i) => i % 3 === 2);
  expect(roof.color).toBe(wider.color);
  expect(Math.min(...heights)).toBeCloseTo(13.75, 5);
  expect(Math.max(...heights)).toBeCloseTo(15, 5);
  expect(() => preview({ ...box, bottomRecess: wider, magnets: true }, "box")).toThrow("mounting holes");
  expect(preview({ ...box, bottomRecess: recess }, "box").volume).toBeCloseTo(clear.volume, 5);
});

test("transparent ceilings ignore saved cut depths and track every wall and support edit", () => {
  const { box } = initialProject().presets;
  const recess = { ...defaultBottomRecess, enabled: true, material: "transparent" as const, depth: 2, length: 22 };
  for (const wallThickness of [0.65, 1.25, 1.6, 2.6]) {
    const p = { ...box, wallThickness, rows: 1, cols: 1, bottomRecess: recess };
    const plain = preview(p, "box");
    const panelSize = (model: typeof plain, axis: number) => {
      const values = model.coloredParts![0].vertices.filter((_, i) => i % 3 === axis);
      return Math.max(...values) - Math.min(...values);
    };
    expect(panelSize(plain, 0)).toBeCloseTo(16 + 2 * wallThickness, 5);
    expect(panelSize(plain, 1)).toBeCloseTo(22 + 2 * wallThickness, 5);
    expect(panelSize(plain, 2)).toBeCloseTo(wallThickness, 5);
    const depth = 6.8 - wallThickness;
    for (const support of ["vertical", "horizontal", "cross"] as const) {
      const rib = preview({ ...p, bottomRecess: { ...recess, support } }, "box");
      const span = support === "vertical" ? 22 : support === "horizontal" ? 16 : 38 - wallThickness;
      expect(rib.volume - plain.volume).toBeCloseTo(depth * span * wallThickness, 4);
    }
    for (const ceilingOverlap of [0, 0.4, 3, 99]) {
      const edited = preview({ ...p, bottomRecess: { ...recess, ceilingOverlap } }, "box");
      const overlap = Math.min(ceilingOverlap, (35.6 - 22) / 2);
      expect(panelSize(edited, 0)).toBeCloseTo(16 + 2 * overlap, 5);
      expect(panelSize(edited, 1)).toBeCloseTo(22 + 2 * overlap, 5);
      expect(panelSize(edited, 2)).toBeCloseTo(wallThickness, 5);
      expect(edited.volume).toBeCloseTo(plain.volume, 5);
    }
    const custom = preview({ ...p, bottomRecess: { ...recess, material: "color", ceilingOverlap: 3 } }, "box");
    expect(panelSize(custom, 0)).toBeCloseTo(16, 5);
    expect(panelSize(custom, 1)).toBeCloseTo(22, 5);
    const heights = custom.coloredParts![0].vertices.filter((_, i) => i % 3 === 2);
    expect(Math.min(...heights)).toBeCloseTo(2, 5);
  }
});

test("scoop matching trims the front of a side-matched recess and preserves the other rows", () => {
  const box = { ...initialProject().presets.box, units: 4, scoop: true };
  const bottomRecess = { ...defaultBottomRecess, enabled: true, matchSides: true };
  const walls = { left: { kind: "transparent" as const, width: 28 } };
  const p = { ...box, bottomRecess, walls };
  const matched = { ...p, bottomRecess: { ...bottomRecess, matchScoop: true } };
  // The foot limits the 28 mm opening's center to +2.55 mm. The scoop ends at -5.5 mm.
  const trim = 14 - 2.55 - 5.5;
  expect(preview(matched, "box").volume - preview(p, "box").volume)
    .toBeCloseTo(box.cols * trim * 16 * 5.55, 4);
  for (const change of [{ scoop: false }, { surfaceOffset: 0 }, { walls: {}, units: 3 }]) {
    expect(preview({ ...matched, ...change }, "box").volume)
      .toBeCloseTo(preview({ ...p, ...change }, "box").volume, 5);
  }
});

test("Cut-out keeps a flush insert flat and fits the scoop, front pane and recess after lowering the surface", () => {
  const p = initialProject().presets.custom;
  const flush = preview(p, "custom");
  Object.assign(p, boxFeatureChange(p, "custom", "scoop", "add"));
  expect(preview(p, "custom").volume).toBeCloseTo(flush.volume, 5);
  Object.assign(p, { units: 4, surfaceOffset: 20 });
  p.walls = { front: { kind: "transparent", width: 18, aboveScoop: true, scoopGap: 1 } };
  p.bottomRecess = { ...defaultBottomRecess, enabled: true };
  const full = preview(p, "custom");
  expect(full.volume).toBeGreaterThan(preview({ ...p, scoop: false }, "custom").volume);
  const z = full.panes![0].vertices.filter((_, i) => i % 3 === 2);
  expect(Math.min(...z)).toBeCloseTo(8 + 14 + 1, 5);
  p.bottomRecess.matchScoop = true;
  // Only the front row loses 2.5 mm of the 16 mm opening at the 14 mm scoop.
  expect(preview(p, "custom").volume - full.volume).toBeCloseTo(p.cols * 2.5 * 16 * (8 - 1.25), 4);
});

test("the recess tracks the wall openings and the front pane follows the scoop", () => {
  const box = { ...initialProject().presets.box, cols: 1, rows: 1, units: 5, label: true, scoop: true };
  const bottomRecess = { ...defaultBottomRecess, enabled: true, matchSides: true, material: "transparent" as const };
  const front = { kind: "transparent" as const, width: 20, aboveScoop: true, scoopGap: 1 };
  const left = { kind: "transparent" as const, width: 12 };
  const right = { ...left, width: 10 };
  const p = { ...box, walls: { front, left, right }, bottomRecess };
  const bounds = (mesh: { vertices: number[] }, axis: number) => {
    const values = mesh.vertices.filter((_, i) => i % 3 === axis);
    return [Math.min(...values), Math.max(...values)];
  };
  const first = preview(p, "box");
  expect(bounds(first.panes![0], 2)[0]).toBeCloseTo(21.8, 5);
  expect(bounds(first.coloredParts![0], 0)).toEqual([-11.25, 11.25]);
  expect(bounds(first.coloredParts![0], 1)).toEqual([-5.75, 8.75]);
  const next = preview({ ...p, bottomRecess: { ...bottomRecess, lengthFrom: "right", crossSupport: true },
    walls: { ...p.walls, front: { ...front, width: 18 } } }, "box");
  expect(bounds(next.coloredParts![0], 0)).toEqual([-10.25, 10.25]);
  expect(bounds(next.coloredParts![0], 1)).toEqual([-4.75, 7.75]);
  const flat = preview({ ...p, scoop: false, walls: { front } }, "box");
  expect(bounds(flat.panes![0], 2)[0]).toBeCloseTo(6.8, 5);
  expect(bounds(flat.coloredParts![0], 1)).toEqual([-9.25, 9.25]);
  const shallow = preview({ ...p, units: 2, topEdge: "flat", walls: { front: { ...front, scoopGap: 20 } } }, "box");
  expect(bounds(shallow.panes![0], 2)[0]).toBeCloseTo(12.75, 5);
});

test("label preview shows raised, engraved and colored lettering and rejects oversized labels", async () => {
  const file = new URL(
    import.meta.resolve(
      "@fontsource/barlow/files/barlow-latin-400-normal.woff",
    ),
  );
  const font = parse(await Bun.file(file).arrayBuffer());
  const box = {
    ...initialProject().presets.box,
    label: true,
    colorTab: true,
    colorTopEdge: true,
    tabColor: "#eecc88",
    topEdgeColor: "#338855",
    topEdge: "flat" as const,
  };
  const blank = preview(box, "box").volume;
  const lettering = { ...defaultLettering, text: "M8" };
  const raised = preview(
    { ...box, lettering: { ...lettering, style: "raised" } },
    "box",
    font,
  );
  const engraved = preview(
    { ...box, lettering: { ...lettering, style: "engraved" } },
    "box",
    font,
  );
  const colored = preview(
    { ...box, lettering: { ...lettering, style: "colored" } },
    "box",
    font,
  );
  expect(raised.volume).toBeGreaterThan(blank);
  expect(engraved.volume).toBeLessThan(blank);
  expect(colored.volume).toBeCloseTo(blank, 6);
  expect(colored.coloredParts?.map(part => [part.name, part.color])).toEqual([
    ["Colored lettering", "#25394a"], ["Top edge", box.topEdgeColor], ["Label tab", box.tabColor],
  ]);
  for (const part of colored.coloredParts!) expect(part.triangles.length).toBeGreaterThan(0);
  const clear = preview(
    { ...box, transparentTab: true, lettering: { ...lettering, style: "colored" } },
    "box",
    font,
  );
  expect(clear.coloredParts?.map(part => part.color)).toEqual([
    "#25394a", box.topEdgeColor, transparentColor,
  ]);
  expect(clear.volume).toBeCloseTo(colored.volume, 6);
  const ribbed = { ...box, centerRib: true, transparentTab: true };
  for (const tabWidth of ["left", "right"] as const) {
    for (const style of ["raised", "colored"] as const) {
      const material = style === "raised" ? "transparent" : "box";
      const half = preview({ ...ribbed, cols: 1, tabWidth, sideRibs: true,
        lettering: { ...lettering, style, material } }, "box", font);
      const letters = half.coloredParts![0];
      expect(letters.color).toBe(style === "raised" ? transparentColor : bodyColor);
      const xs = letters.vertices.filter((_, i) => i % 3 === 0);
      expect(xs.every(x => tabWidth === "left" ? x < 0 : x > 0)).toBe(true);
    }
  }
  const rib = preview({ ...ribbed, lettering: { ...lettering, style: "colored" } }, "box", font);
  expect(rib.volume).toBeLessThan(clear.volume);
  expect(rib.coloredParts?.map(part => part.color)).toEqual(clear.coloredParts?.map(part => part.color));
  const braced = preview({ ...ribbed, sideRibs: true, lettering: { ...lettering, style: "colored" } }, "box", font);
  expect(braced.volume).toBeGreaterThan(rib.volume);
  expect(braced.volume).toBeLessThan(clear.volume);
  expect(braced.coloredParts?.map(part => part.color)).toEqual(clear.coloredParts?.map(part => part.color));
  expect(preview({ ...box, sideRibs: true }, "box").volume).toBeCloseTo(blank, 6);
  expect(() => preview({ ...ribbed, lettering: { ...lettering, height: 1.25 } }, "box", font))
    .toThrow("cut through the tab");
  const disabled = preview({ ...box, transparentTab: true, colorTab: false }, "box");
  expect(disabled.coloredParts?.map(part => part.name)).toEqual(["Top edge"]);
  const shortBox = preview({
    ...box, units: 1, topEdge: "stackable", lettering: { ...lettering, style: "raised" },
  }, "box", font);
  const shortTab = shortBox.coloredParts!.find(part => part.name === "Label tab")!;
  const heights = shortTab.vertices.filter((_, index) => index % 3 === 2);
  expect(Math.max(...heights)).toBeCloseTo(6.9 - lettering.height, 5);
  expect(Math.min(...heights)).toBeCloseTo(5.65 - lettering.height, 5);
  expect(() =>
    preview(
      { ...box, lettering: { ...lettering, fontSize: 100 } },
      "box",
      font,
    ),
  ).toThrow("too large");
  expect(preview(box, "box").volume).toBeCloseTo(blank, 6);
});

test("tab padding and typed spaces move the full label within the printable area", async () => {
  const file = new URL(import.meta.resolve("@fontsource/barlow/files/barlow-latin-400-normal.woff"));
  const font = parse(await Bun.file(file).arrayBuffer());
  const box = {
    ...initialProject().presets.box, cols: 1, rows: 1, label: true,
    centerRib: true, colorTab: true, transparentTab: true,
  };
  const label = { ...defaultLettering, text: "M4", style: "colored" as const };
  function bounds(lettering: typeof label) {
    const mesh = preview({ ...box, lettering }, "box", font);
    const letters = mesh.coloredParts!.find(part => part.name === "Colored lettering")!;
    const xs = letters.vertices.filter((_, i) => i % 3 === 0);
    const ys = letters.vertices.filter((_, i) => i % 3 === 1);
    return { left: Math.min(...xs), right: Math.max(...xs), front: Math.min(...ys), back: Math.max(...ys) };
  }
  const padding = { left: 5, right: 2, front: 1, back: 2 };
  const original = bounds(label);
  const centered = bounds({ ...label, padding });
  expect(centered.left - original.left).toBeCloseTo(1.5, 4);
  expect(centered.right - original.right).toBeCloseTo(1.5, 4);
  expect(centered.front - original.front).toBeCloseTo(-0.5, 4);
  expect(centered.back - original.back).toBeCloseTo(-0.5, 4);
  const spaces = font.getAdvanceWidth("  ", label.fontSize);
  const left = bounds({ ...label, align: "left", padding, text: "  M4" });
  const right = bounds({ ...label, align: "right", padding, text: "M4  " });
  expect(left.left).toBeCloseTo(-16 + padding.left + spaces, 4);
  expect(right.right).toBeCloseTo(16 - padding.right - spaces, 4);
  expect(() => bounds({ ...label, padding: { left: 30 } })).toThrow("Reduce the padding");
  expect(() => bounds({ ...label, padding: { front: 8 } })).toThrow("Reduce the padding");
});

test("blank tabs and top edges can be colored independently on either edge profile", () => {
  const box = { ...initialProject().presets.box, label: true, tabColor: "#eecc88", topEdgeColor: "#338855" };
  for (const topEdge of ["flat", "stackable"] as const) {
    for (const colorTopEdge of [false, true]) {
      for (const colorTab of [false, true]) {
        const mesh = preview({ ...box, topEdge, colorTopEdge, colorTab }, "box");
        const expected = [
          ...(colorTopEdge ? [["Top edge", box.topEdgeColor]] : []),
          ...(colorTab ? [["Label tab", box.tabColor]] : []),
        ];
        expect(mesh.coloredParts?.map(part => [part.name, part.color])).toEqual(expected);
        if (colorTab) {
          const tab = mesh.coloredParts!.find(part => part.name === "Label tab")!;
          const heights = tab.vertices.filter((_, index) => index % 3 === 2);
          expect(Math.max(...heights)).toBeCloseTo(20.9, 5);
          expect(Math.min(...heights)).toBeCloseTo(19.65, 5);
        }
      }
    }
  }
});

test("tab supports follow the selected material for full width, center, and side ribs", () => {
  const { box } = initialProject().presets;
  for (const support of [{}, { centerRib: true }, { centerRib: true, sideRibs: true }]) {
    const params = {
      ...box, ...support, label: true, colorTab: true, colorTopEdge: true,
      topEdgeColor: "#367981", tabColor: "#eeddaa",
    };
    const original = preview(params, "box");
    for (const supportColor of ["tab", "edge"] as const) {
      const mesh = preview({ ...params, supportColor }, "box");
      const rib = mesh.coloredParts!.find(part => part.name === "Tab support")!;
      expect(rib.color).toBe(supportColor === "tab" ? params.tabColor : params.topEdgeColor);
      expect(mesh.volume).toBeCloseTo(original.volume, 6);
      expect(Math.max(...rib.vertices.filter((_, i) => i % 3 === 2))).toBeCloseTo(19.65, 5);
    }
    const clear = { ...params, supportColor: "tab" as const, transparentTab: true };
    expect(preview(clear, "box").coloredParts!.find(part => part.name === "Tab support")?.color)
      .toBe(transparentColor);
    for (const changed of [{ colorTab: false }, { units: 1 }])
      expect(preview({ ...clear, ...changed }, "box").coloredParts!.some(part => part.name === "Tab support"))
        .toBe(false);
  }
});

test("open ends round two side walls on every orientation and preserve the floor", () => {
  const { box, custom } = initialProject().presets;
  const p = { ...box, cols: 3, topEdge: "flat" as const, wallThickness: 1.6 };
  const open = { kind: "open" } as const;
  const rounded = { ...open, cornerRadius: 6 };
  const plainVolume = preview(p, "box").volume;
  const loss = 6 ** 2 * (1 - Math.PI / 4) * p.wallThickness;
  for (const side of ["front", "right", "back", "left"] as const) {
    const square = preview({ ...p, walls: { [side]: open } }, "box");
    const curved = preview({ ...p, walls: { [side]: rounded } }, "box");
    expect(square.volume).toBeLessThan(plainVolume);
    // The preview tessellates each quarter circle with short chords.
    expect(Math.abs(square.volume - curved.volume - 2 * loss)).toBeLessThan(0.3);
    expect(curved.bounds).toEqual(square.bounds);
    expect(curved.panes).toHaveLength(0);
  }
  const adjacent = (front: WallFeature) => preview({ ...p, walls: { front, left: open } }, "box");
  expect(Math.abs(adjacent(open).volume - adjacent(rounded).volume - loss)).toBeLessThan(0.15);
  const walls = { front: rounded, back: open, left: rounded, right: open };
  const flat = preview({ ...p, walls, label: true, scoop: true }, "box");
  expect(flat.bounds[1][2]).toBeCloseTo(6.8);
  expect(flat.volume).toBeCloseTo(preview({ ...p, walls }, "box").volume, 5);
  expect(preview({ ...custom, walls }, "custom").volume).toBeCloseTo(preview(custom, "custom").volume, 5);
});

test("opposing rounded openings leave room for a window even on a single cell", () => {
  const { box } = initialProject().presets;
  const open = { kind: "open", cornerRadius: 60 } as const;
  const pane = { kind: "window", width: 40 } as const;
  const p = { ...box, cols: 1, rows: 1, walls: { front: open, back: open, right: pane } };
  const area = wallArea(p, "box", "right");
  expect(area.left).toBeCloseTo(-area.right);
  expect(maxPaneWidth(area, true)).toBeCloseTo(3);
  expect(preview(p, "box").volume).toBeGreaterThan(0);
});

test("wall cut-outs preview straight and tapered through cuts on every side without panes", () => {
  const box = { ...initialProject().presets.box, topEdge: "flat" as const };
  const cut = { kind: "cutout", width: 30, depth: 10, topRadius: 0, bottomRadius: 0 } as const;
  const plain = preview(box, "box").volume;
  for (const side of ["front", "right", "back", "left"] as const) {
    const show = (feature: WallFeature) =>
      preview({ ...box, walls: { [side]: feature } }, "box");
    const straight = show(cut);
    expect(straight.panes).toHaveLength(0);
    expect(plain - straight.volume).toBeCloseTo(30 * 10 * 1.25, 4);
    expect(plain - show({ ...cut, angle: 45 }).volume).toBeCloseTo(20 * 10 * 1.25, 4);
    const rounded = show({ ...cut, topRadius: 2, bottomRadius: 3 });
    const area = 26 * 10 + 2 * (2 ** 2 - 3 ** 2) * (1 - Math.PI / 4);
    expect(Math.abs(plain - rounded.volume - area * 1.25)).toBeLessThan(0.04);
  }
});

test("clearing a rounded front cut-out through the scoop preserves the center divider", () => {
  const { box } = initialProject().presets;
  const cut = { kind: "cutout", width: 40, topRadius: 3, bottomRadius: 4, angle: 15 } as const;
  const addedVolume = (scoop: boolean) => {
    const p = { ...box, scoop, walls: { front: cut } };
    const partition = { ...defaultPartition, enabled: true };
    return preview({ ...p, partition }, "box").volume - preview(p, "box").volume;
  };
  expect(addedVolume(true)).toBeCloseTo(addedVolume(false), 4);
});

test("cut-out offsets fit the available span and follow the floor as the box resizes", () => {
  const { box, custom } = initialProject().presets;
  const cut = { kind: "cutout", width: 24, offset: -14, bottomOffset: 4, topRadius: 2, bottomRadius: 3 } as const;
  for (const units of [3, 5]) {
    const p = { ...box, units, topEdge: "flat" as const };
    const fit = cutoutFit(wallArea(p, "box", "front"), cut);
    expect(fit.bottom).toBeCloseTo(10.8);
    expect(fit.offset).toBe(-14);
    const mesh = preview({ ...p, walls: { front: cut } }, "box");
    // Both endpoints of the flat sill are on the outside of the front wall.
    const xs = mesh.vertices.filter((_, i, v) => i % 3 === 0 &&
      Math.abs(v[i + 1] + 41.75) < 1e-5 && Math.abs(v[i + 2] - 10.8) < 1e-5);
    expect(Math.min(...xs)).toBeCloseTo(-21);
    expect(Math.max(...xs)).toBeCloseTo(-7);
  }
  const small = wallArea({ ...custom, cols: 1, surfaceOffset: 3 }, "custom", "front");
  expect(cutoutFit(small, cut)).toMatchObject({ offset: -3.75, bottomOffset: 2, depth: 1, clipped: true });
  expect(cutoutFit(small, { ...cut, offset: 14 }).offset).toBe(3.75);
  expect(cutoutFit(wallArea(custom, "custom", "front"), cut).bottom).toBeCloseTo(8.75);
});

test("cut-outs fit the radii, width and angle when resized and keep the floor intact", () => {
  const { box, custom } = initialProject().presets;
  const cut = { kind: "cutout", width: 50, topRadius: 8, bottomRadius: 8, angle: 45 } as const;
  const p = { ...box, cols: 1, units: 10, walls: { front: cut } };
  const fit = cutoutFit(wallArea(p, "box", "front"), cut);
  expect(fit.clipped).toBe(true);
  expect(fit.width).toBeCloseTo(31.5);
  expect(fit.flatWidth).toBeGreaterThan(0);
  expect(fit.bottom).toBeCloseTo(6.8);
  expect(fit.angle).toBeLessThan(45);
  expect(preview(p, "box").volume).toBeLessThan(preview({ ...p, walls: {} }, "box").volume);
  const shallow = { ...custom, surfaceOffset: 0.5 };
  expect(cutoutFit(wallArea(shallow, "custom", "front"), cut).depth).toBeCloseTo(0.5);
  expect(preview({ ...custom, walls: { left: cut } }, "custom").volume)
    .toBeLessThan(preview(custom, "custom").volume);
});

test("wall previews show a glass seat, perforations and separate pane geometry", () => {
  const { box } = initialProject().presets;
  const plain = preview(box, "box");
  const pane = { width: 30, height: 8 };
  box.walls = { back: { kind: "window", ...pane } };
  const open = preview(box, "box");
  expect(open.volume).toBeLessThan(plain.volume);
  box.walls = { right: { kind: "transparent", ...pane }, front: { kind: "transparent", ...pane } };
  const assembly = preview(box, "box");
  // Only the width of the two windows loses the excess interior wall profile.
  const extraArea = 1.35 ** 2 / 2 + 0.7 * (2.25 - 1.25) +
    1.8 * (1.9 - 1.25) + 0.65 ** 2 / 2;
  expect(plain.volume - assembly.volume).toBeCloseTo(2 * pane.width * extraArea, 4);
  expect(assembly.panes).toHaveLength(2);
  expect(assembly.triangles.length).toBeGreaterThan(plain.triangles.length);
  box.walls = { left: { kind: "pattern", pattern: "diamond", finish: "engraved" } };
  const flat = { ...box, topEdge: "flat" as const };
  const plainFlat = preview({ ...flat, walls: {} }, "box");
  const engraved = preview(flat, "box");
  box.walls.left = { kind: "pattern", pattern: "diamond", finish: "through" };
  const perforated = preview(flat, "box");
  expect(plainFlat.volume - engraved.volume).toBeGreaterThan(0);
  expect(plainFlat.volume - perforated.volume).toBeCloseTo((plainFlat.volume - engraved.volume) * 1.25 / 0.4, 4);
  const flatBox = { ...box, topEdge: "flat" as const, walls: {
    front: { kind: "transparent" as const, width: 30 },
  } };
  const flatPane = preview(flatBox, "box").panes![0];
  for (const [pane, axis, top] of [
    [flatPane, 1, 21], [assembly.panes![0], 1, 24.8], [assembly.panes![1], 0, 24.8],
  ] as const) {
    const depths = pane.vertices.filter((_, j) => j % 3 === axis);
    expect(Math.max(...depths) - Math.min(...depths)).toBeCloseTo(1.25, 5);
    const tip = pane.vertices.filter((_, j) => j % 3 === axis &&
      Math.abs(pane.vertices[j - axis + 2] - top) < 1e-5);
    expect(Math.max(...tip) - Math.min(...tip)).toBeCloseTo(0.6, 5);
    const heights = pane.vertices.filter((_, i) => i % 3 === 2);
    expect(Math.max(...heights)).toBeCloseTo(top, 5);
    expect(Math.min(...heights)).toBeCloseTo(6.8, 5);
  }
});

test("transparent pane height follows the fixed edge and fits resized walls", () => {
  const box = { ...initialProject().presets.box, cols: 1, rows: 1, units: 4 };
  const pane = { kind: "transparent" as const, width: 19.1, paneHeight: 10 };
  const bounds = (params: typeof box, fixedEdge: "top" | "bottom", verticalOffset?: number) => {
    const model = preview({ ...params, walls: { back: { ...pane, fixedEdge, verticalOffset } } }, "box");
    const z = model.panes![0].vertices.filter((_, i) => i % 3 === 2);
    return [Math.min(...z), Math.max(...z)].map(v => Number(v.toFixed(2)));
  };
  expect(bounds(box, "bottom")).toEqual([6.8, 16.8]);
  expect(bounds(box, "top")).toEqual([21.8, 31.8]);
  expect(bounds(box, "bottom", 4)).toEqual([10.8, 20.8]);
  expect(bounds(box, "top", 4)).toEqual([17.8, 27.8]);
  expect(bounds(box, "bottom", 25)).toEqual([21.8, 31.8]);
  expect(bounds({ ...box, units: 1 }, "top", 4)).toEqual([6.8, 10.8]);
  expect(bounds({ ...box, topEdge: "flat" }, "top")).toEqual([18, 28]);
  expect(bounds({ ...box, units: 1 }, "bottom")).toEqual([6.8, 10.8]);
  expect(bounds(box, "bottom")).toEqual([6.8, 16.8]);
});

test("the preview clears the scoop across the fitted transparent pane after a resize", () => {
  const box = { ...initialProject().presets.box, cols: 1, rows: 1 };
  const walls = { front: { kind: "transparent" as const, width: 60 } };
  const area = wallArea(box, "box", "front");
  const fitted = maxPaneWidth(area, false);
  const addedScoop = preview({ ...box, scoop: true }, "box").volume - preview(box, "box").volume;
  const withPane = preview({ ...box, walls, scoop: true }, "box");
  const remainingScoop = withPane.volume - preview({ ...box, walls }, "box").volume;
  const radius = scoopRadius(area.nominal - area.bottom);
  // The preview tessellates the quarter circle, so allow a small volume tolerance.
  const removed = fitted * radius ** 2 * (1 - Math.PI / 4);
  expect(Math.abs(addedScoop - remainingScoop - removed)).toBeLessThan(removed * 0.02);
  expect(remainingScoop).toBeGreaterThan(0);
  expect(withPane.panes).toHaveLength(1);
});

test("wall patterns fit staggered rows to short, solid and obstructed walls", () => {
  const box = { ...initialProject().presets.box, cols: 1, rows: 1 };
  for (const pattern of ["hexagon", "diamond"] as const) {
    for (const params of [
      { ...box, units: 1, topEdge: "flat" as const },
      { ...box, surfaceOffset: 0, topEdge: "flat" as const },
      { ...box, scoop: true },
      { ...box, label: true },
    ]) {
      const mode = "surfaceOffset" in params ? "custom" : "box";
      const side = params.label ? "back" : "front";
      const area = wallArea(params, mode, side);
      let lastSize = 0;
      for (const size of ["small", "medium", "large"] as const) {
        const feature = { kind: "pattern" as const, pattern, size, finish: "through" as const };
        const { centers, polygon } = patternLayout(area, feature);
        const rows = [...new Set(centers.map(([, z]) => z))];
        expect(rows.length).toBeGreaterThanOrEqual(2);
        expect(rows.at(-1)).toBeCloseTo(area.top, 6);
        expect(rows[0] - polygon[0][1]).toBeGreaterThanOrEqual(area.patternBottom);
        const first = centers.filter(([, z]) => z === rows[0]);
        const second = centers.filter(([, z]) => z === rows[1]);
        expect(second[0][0]).toBeCloseTo((first[0][0] + first[1][0]) / 2, 6);
        expect(polygon[0][1]).toBeGreaterThan(lastSize);
        lastSize = polygon[0][1];
        const mesh = preview({ ...params, walls: { [side]: feature } }, mode);
        expect(mesh.volume).toBeGreaterThan(0);
        expect(mesh.volume).toBeLessThan(preview(params, mode).volume);
      }
    }
  }
});

test("parallel and crossing partitions add material exactly once at their intersections", () => {
  const p = initialProject().presets.box;
  p.topEdge = "flat";
  p.surfaceOffset = 10;
  const plain = preview(p, "box").volume;
  const partition = { ...defaultPartition, enabled: true };
  p.boxFeatures = [
    { kind: "partition", partition },
    {
      kind: "partition",
      id: "cross",
      partition: {
        ...partition,
        direction: "left-right",
        heightMode: "custom",
        height: 4,
      },
    },
  ];
  const w = 1.25,
    span = 83.5 - 2 * w;
  const volume = preview(p, "box").volume;
  expect(volume - plain).toBeCloseTo(span * w * 10 + (span - w) * w * 4, 4);
  p.boxFeatures.reverse();
  expect(preview(p, "box").volume).toBeCloseTo(volume, 5);
  p.boxFeatures[0].partition!.enabled = false;
  expect(preview(p, "box").volume - plain).toBeCloseTo(span * w * 10, 4);
  p.boxFeatures[1].partition!.enabled = false;
  expect(preview(p, "box").volume).toBeCloseTo(plain, 4);
});

test("timeline highlights stay within an individual divider, including cut triangles", () => {
  const doc = initialProject();
  doc.mode = "box";
  const p = doc.presets.box;
  for (const kind of ["partition","partition","magnets","screws","edge","scoop","label"])
    Object.assign(p, boxFeatureChange(p,"box",kind,"add"));
  const mesh = preview(p,"box");
  const band = featureHighlight(doc, mesh, "partition").positions;
  expect(band.length).toBeGreaterThan(18);
  expect(band.every((v,i)=>i%3!==0 || Math.abs(v)<=.63)).toBe(true);
  for (const f of p.boxFeatures!)
    expect(featureHighlight(doc,mesh,f.id ?? f.kind).positions.length).toBeGreaterThan(0);
  Object.assign(p, boxFeatureChange(p,"box","partition","toggle"));
  expect(featureHighlight(doc,mesh,"partition").positions).toEqual([]);
});

test("grid highlights find the fitted handle, offset, floor, wall and hardware", () => {
  const doc = initialProject();
  const p = doc.presets.grid;
  const floor = newGridFeature("floor");
  if (floor.kind !== "floor") throw Error();
  floor.thickness = 4;
  p.offsets.left = 7;
  p.gridFeatures = [floor, newGridFeature("wall"), newGridFeature("handle"), newGridFeature("magnets")];
  const mesh = preview(p, "grid");
  for (const f of p.gridFeatures)
    expect(featureHighlight(doc, mesh, f.id).positions.length).toBeGreaterThan(0);
  const offset = featureHighlight(doc, mesh, "offset").positions;
  expect(offset.length).toBeGreaterThan(18);
  expect(offset.every((v,i)=>i%3!==0 || v<=-63+.005)).toBe(true);
});

test("viewport picks the rim, specific wall and each partition before generic box walls", () => {
  const doc = initialProject();
  doc.mode = "box";
  const p = doc.presets.box;
  for (const kind of ["partition","partition","edge","front","walls"])
    Object.assign(p,boxFeatureChange(p,"box",kind,"add"));
  const at = createFeaturePicker(doc,preview(p,"box"));
  expect(at([0,0,21],0)).toBe("partition");
  expect(at([-19.9375,0,21],0)).toBe(p.boxFeatures![1].id);
  expect(at([10,-41.75,22],0)).toBe("edge");
  expect(at([10,-41.75,10],0)).toBe("front");
  expect(at([41.75,10,10],0)).toBe("walls");
  expect(at([12,10,6.8],0)).toBe("base");
  Object.assign(p,boxFeatureChange(p,"box","front","toggle"));
  expect(createFeaturePicker(doc,preview(p,"box"))([10,-41.75,10],0)).toBe("walls");
});

test("grid picking prioritizes handles and hardware over the wall and floor", () => {
  const doc = initialProject();
  const p = doc.presets.grid;
  const wall = newGridFeature("wall"), handle = newGridFeature("handle");
  const floor = newGridFeature("floor"), holes = newGridFeature("magnets");
  if (floor.kind !== "floor") throw Error();
  floor.thickness = 4;
  p.gridFeatures = [handle,wall,holes,floor];
  p.offsets.left = 7;
  const at = createFeaturePicker(doc,preview(p,"grid"));
  expect(at([0,-44.4,36],0)).toBe(handle.id);
  expect(at([0,-44.4,17],0)).toBe(wall.id);
  expect(at([-55,-34,1.6],0)).toBe(holes.id);
  expect(at([0,21,4],0)).toBe(floor.id);
  expect(at([-67,0,8.65],0)).toBe("offset");
  expect(at([21,21,8.65],0)).toBe("base");
});

test("the raised grip stays selectable across its thicker frame and higher base", () => {
  const doc = initialProject();
  const grip = newGridFeature("handle");
  if (grip.kind !== "handle") throw Error();
  grip.thickness = 7;
  grip.baseThickness = 9;
  const p = doc.presets.grid;
  p.gridFeatures = [grip];
  const at = createFeaturePicker(doc, preview(p, "grid"));
  expect(at([35, -45, 20], 0)).toBe(grip.id);
  expect(at([0, -45, 38.65], 0)).toBe(grip.id);
});

test("the T profile selects the stem and bar without taking the grid beside the stem", () => {
  const doc = initialProject();
  const handle = newGridFeature("handle");
  if (handle.kind !== "handle") throw Error();
  handle.style = "tee";
  handle.offset = 10;
  const p = doc.presets.grid;
  p.gridFeatures = [handle];
  const at = createFeaturePicker(doc, preview(p, "grid"));
  expect(at([10, -45, 15], 0)).toBe(handle.id);
  expect(at([35, -45, 24], 0)).toBe(handle.id);
  expect(at([35, -42, 3], 0)).toBe("base");
});

test("removable labels preview the tilted lettering, empty rail and incompatible walls", async () => {
  const file = new URL(import.meta.resolve("@fontsource/barlow/files/barlow-latin-400-normal.woff"));
  const font = parse(await Bun.file(file).arrayBuffer());
  const p = initialProject().presets.box;
  Object.assign(p, { label: true, labelStyle: "removable", cols: 1, rows: 1,
    lettering: { ...defaultLettering, text: "BT2.5x10", style: "colored" } });
  const fitted = preview(p, "box", font);
  expect(fitted.coloredParts!.map(part => part.name)).toEqual(["Colored lettering", "Label insert"]);
  const glyphs = fitted.coloredParts![0].vertices;
  const offsets = glyphs.flatMap((v, i) => i % 3 === 2 ? [(v - glyphs[i - 1]) / Math.SQRT2] : []);
  expect(Math.max(...offsets) - Math.min(...offsets)).toBeCloseTo(defaultLettering.height, 4);
  const empty = preview({ ...p, hideLabelInsert: true }, "box");
  expect(empty.volume).toBeLessThan(fitted.volume);
  expect(empty.volume).toBeGreaterThan(preview({ ...p, label: false }, "box").volume);
  expect(preview({ ...p, labelClearance: 0.5, hideLabelInsert: true }, "box").volume).not.toBeCloseTo(empty.volume);
  expect(preview({ ...p, units: 1 }, "box").volume).toBeCloseTo(preview({ ...p, label: false, units: 1 }, "box").volume);
  expect(preview({ ...p, walls: { back: { kind: "open" } } }, "box").coloredParts).toHaveLength(0);
  expect(() => preview({ ...p, tabWidth: "left" }, "box", font)).toThrow("too large");
});

test("adjustable face angle rotates the text and face height sets its available space", async () => {
  const file = new URL(import.meta.resolve("@fontsource/barlow/files/barlow-latin-400-normal.woff"));
  const font = parse(await Bun.file(file).arrayBuffer());
  const p = initialProject().presets.box;
  Object.assign(p, { label: true, labelStyle: "removable", cols: 1, rows: 1,
    lettering: { ...defaultLettering, text: "M3", fontSize: 9, style: "colored" } });
  expect(() => preview(p, "box", font)).toThrow("too large");
  p.labelHeight = 12;
  for (const angle of [0, 30, 45, 59.5, 75]) {
    const mesh = preview({ ...p, labelAngle: angle }, "box", font);
    const glyphs = mesh.coloredParts!.find(part => part.name === "Colored lettering")!.vertices;
    const r = angle * Math.PI / 180;
    const offsets = glyphs.flatMap((v, i) => i % 3 === 2 ? [v * Math.cos(r) - glyphs[i - 1] * Math.sin(r)] : []);
    expect(Math.max(...offsets) - Math.min(...offsets)).toBeCloseTo(defaultLettering.height, 4);
    expect(mesh.bounds[1][2]).toBeCloseTo(24.8);
  }
});

test("label width and slot layout stay independent of the holder width", () => {
  const box = initialProject().presets.box;
  Object.assign(box, { label: true, labelStyle: "removable", cols: 1, rows: 1 });
  const original = labelLayout(box);
  expect(original.slots[0]).toMatchObject({ width: 31.1, x: 0, slotWidth: 31.5 });
  box.labelSlotWidth = 18;
  expect(labelLayout(box).slots[0]).toMatchObject({ width: 17.6, x: 0, slotWidth: 18 });
  box.additionalLabels = [{ text: "" }];
  const mixed = labelLayout(box);
  expect([mixed.left, mixed.right]).toEqual([original.left, original.right]);
  expect(mixed.slots.map(slot => slot.slotWidth)).toEqual([18, 12.5]);
  expect(mixed.slots[1].slotLeft - mixed.slots[0].slotRight).toBeCloseTo(1);
  box.additionalLabels = [{ text: "", slotWidth: 18 }];
  const small = labelLayout(box);
  expect(small.limited).toBe(true);
  expect(small.slots.map(slot => slot.slotWidth)).toEqual([15.25, 15.25]);
  box.cols = 2;
  const bigger = labelLayout(box);
  expect(bigger.limited).toBe(false);
  expect(bigger.slots.map(slot => slot.slotWidth)).toEqual([18, 18]);
  expect(bigger.slots[0].x).toBe(-bigger.slots[1].x);
  box.tabWidth = "right";
  expect(labelLayout(box).slots.every(slot => slot.slotLeft > 0)).toBe(true);
  box.cols = 1;
  box.additionalLabels.push({ text: "" });
  expect(removableLabelIssue(box)).toContain("Too many labels");
});

test("secondary labels preview even if the first is blank and identify oversized text", async () => {
  const file = new URL(import.meta.resolve("@fontsource/barlow/files/barlow-latin-400-normal.woff"));
  const font = parse(await Bun.file(file).arrayBuffer());
  const box = initialProject().presets.box;
  Object.assign(box, { label: true, labelStyle: "removable", cols: 2, rows: 1,
    lettering: { ...defaultLettering, style: "colored" }, additionalLabels: [{ text: "M4" }] });
  const parts = preview(box, "box", font).coloredParts!;
  expect(parts.map(part => part.name)).toEqual(["Colored lettering 2", "Label insert 1", "Label insert 2"]);
  const xs = parts.map(part => part.vertices.filter((_, i) => i % 3 === 0));
  expect(Math.min(...xs[0])).toBeGreaterThan(0);
  expect(Math.max(...xs[1])).toBeLessThan(0);
  expect(Math.min(...xs[2])).toBeGreaterThan(0);
  box.additionalLabels = [{ text: "M4x20", slotWidth: 6 }];
  expect(() => preview(box, "box", font)).toThrow("Label 2");
});

test("clip-in preview shows the selected supports, loose plate and lettering independently", async () => {
  const file = new URL(import.meta.resolve("@fontsource/barlow/files/barlow-latin-400-normal.woff"));
  const font = parse(await Bun.file(file).arrayBuffer());
  const p = initialProject().presets.box;
  Object.assign(p, { label: true, labelStyle: "clip", cols: 1, rows: 1,
    lettering: { ...defaultLettering, text: "M4", style: "colored" } });
  const fitted = preview(p, "box", font);
  expect(fitted.coloredParts!.map(part => part.name)).toEqual(["Colored lettering", "Label insert"]);
  p.hideLabelInsert = true;
  const empty = preview(p, "box");
  expect(empty.coloredParts).toHaveLength(0);
  expect(empty.volume).toBeLessThan(fitted.volume);
  const center = preview({ ...p, labelSupport: "center" }, "box");
  expect(center.volume).toBeGreaterThan(empty.volume);
  expect(preview({ ...p, labelSupport: "full" }, "box").volume).toBeGreaterThan(center.volume);
  expect(preview({ ...p, labelHooks: "left" }, "box").volume).toBeGreaterThan(empty.volume);
  expect(preview({ ...p, hideLabelInsert: false, walls: { left: { kind: "open" } } }, "box").coloredParts).toHaveLength(0);
});
