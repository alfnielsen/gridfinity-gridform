import { beforeAll, expect, test } from "bun:test";
import { strFromU8, unzipSync } from "fflate";
import init from "replicad-opencascadejs/src/replicad_with_exceptions.js";
import { setOC, measureVolume, loadFont } from "replicad";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { newGridFeature } from "../src/gridFeatures";
import { buildModel, modelMesh } from "../src/geometry";
import { parseModel } from "../src/importModel";
import {
  withSteps,
  defaultLettering,
  defaultBottomRecess,
  initialProject,
  type Project,
  type Sketch,
} from "../src/model";
import { exportSolidCraft } from "../src/solidcraft";

beforeAll(async () => {
  const wasm = import.meta.resolve("replicad-opencascadejs/src/replicad_with_exceptions.wasm");
  setOC(await init({ wasmBinary: await Bun.file(new URL(wasm)).arrayBuffer() }));
  const font = import.meta.resolve("@fontsource/barlow/files/barlow-latin-400-normal.woff");
  await loadFont(await Bun.file(new URL(font)).arrayBuffer(), "Barlow");
});

function fixture() {
  const doc = initialProject();
  doc.mode = "custom";
  Object.assign(doc.presets.custom, { cols: 1, rows: 1 });
  const sketch: Sketch = {
    id: "s",
    name: "Pilot",
    kind: "sketch",
    outline: [],
    face: { index: 0, normal: [0, 0, 1], origin: [0, 0, 21], boxSurface: true, surfaceZ: 21 },
    entities: [{ id: "circle", kind: "circle", radius: 3, x: -5, y: 1 }],
    variables: [{ name: "bore", expression: "gridPitch / 7" }],
    relations: [
      {
        id: "size",
        kind: "diameter",
        name: "HoleSize",
        a: { entity: "circle", curve: 0 },
        value: 6,
        expression: "bore",
      },
      { id: "x", kind: "xPosition", a: { entity: "circle", handle: "center" }, value: -5 },
      { id: "y", kind: "yPosition", a: { entity: "circle", handle: "center" }, value: 1 },
    ],
    referenceImage: {
      source: { name: "private", dataUrl: "private-reference", aspect: 1 },
      opacity: 0.5,
      width: 10,
      x: 0,
      y: 0,
    },
  };
  doc.parameters = {
    custom: [
      { name: "Units", expression: "3", target: { id: "base", label: "Height" } },
      { name: "Stock", expression: "1.5 mm" },
      { name: "DrillDepth", expression: "Stock*2", target: { id: "cut", label: "Depth" } },
    ],
  };
  doc.steps = [sketch, { id: "cut", kind: "cut", sketch: "s", depth: 3 }];
  return doc;
}

async function unpack(project: Project) {
  const { file, warnings } = await exportSolidCraft(project);
  const files = unzipSync(new Uint8Array(file));
  expect(JSON.parse(strFromU8(files["container.json"])).format).toBe("solidcraft-container/1");
  const source = strFromU8(files["document.json"]);
  expect(source).not.toContain("private-reference");
  return { doc: JSON.parse(source), warnings, files, file };
}

async function carryCaddy(): Promise<Project> {
  const sample = await Bun.file(new URL("../src/models/complex/03-caddy.json", import.meta.url)).json();
  return sample.project;
}

test("stackable walls export a flush taper and matching receiving lips", async () => {
  const project = initialProject();
  const wall = newGridFeature("wall");
  if (wall.kind !== "wall") throw Error();
  const p = project.presets.grid;
  p.offsets = { left: 3, right: 0, front: 0, back: 5 };
  p.gridFeatures = [{ ...wall, stackable: true, cornerLayerHolder: true, holderFit: "wall" }];
  const { doc, warnings, file } = await unpack(project);
  expect(warnings).toEqual([]);
  expect(doc.features.some((f) => f.name === "Stacking rail")).toBe(false);
  expect(doc.features.some((f) => f.name === "Wall taper")).toBe(true);
  expect(doc.features.some((f) => f.name === "Holder chamfers")).toBe(true);
  expect(doc.features.some((f) => f.name === "Receiving lip")).toBe(true);
  if (!cli) return;
  const reference = measureVolume(buildModel(project));
  expect(Math.abs(evaluate(file).volume_mm3 - reference) / reference).toBeLessThan(0.000005);
  Object.assign(p.gridFeatures[0], { thickness: 3, radius: 5.5, holderReach: 10 });
  const changed = measureVolume(buildModel(project));
  expect(Math.abs(evaluate(file, "WallThickness=3", "WallRadius=5.5", "CornerReach=10").volume_mm3 - changed) / changed).toBeLessThan(0.000005);
}, 90000);

test("native flush wall keeps a border around slim sockets and a chamfered floor", async () => {
  const project = initialProject();
  const wall = newGridFeature("wall");
  if (wall.kind !== "wall") throw Error();
  const p = project.presets.grid;
  p.cols = 2;
  p.rows = 1;
  p.offsets = { left: 6, right: 0, front: 0, back: 0 };
  p.gridFeatures = [
    { ...wall, stackable: true },
    newGridFeature("minimal-filament"),
    { id: "f", kind: "floor", thickness: 1.6, includeOffsets: false, chamfer: 0.6 },
  ];
  const { doc, warnings, file } = await unpack(project);
  expect(warnings).toEqual([]);
  expect(doc.features.some((f) => f.name === "Stacking border")).toBe(true);
  if (!cli) return;
  const reference = measureVolume(buildModel(project));
  expect(Math.abs(evaluate(file).volume_mm3 - reference) / reference).toBeLessThan(0.000005);
}, 90000);

test("flat grid holders export an editable straight recess above the ledge", async () => {
  const project = initialProject();
  const wall = newGridFeature("wall");
  if (wall.kind !== "wall") throw Error();
  project.presets.grid.gridFeatures = [{ ...wall, cornerLayerHolder: true, holderFit: "flat" }];
  const { doc, warnings, file } = await unpack(project);
  expect(warnings).toEqual([]);
  expect(doc.features.some((f) => f.name === "Flat grid seat")).toBe(true);
  expect(doc.features.some((f) => f.name === "Receiving lip")).toBe(false);
  if (!cli) return;
  const reference = measureVolume(buildModel(project));
  expect(Math.abs(evaluate(file).volume_mm3 - reference) / reference).toBeLessThan(0.000005);
}, 30000);

test("minimal filament exports editable socket and junction arrays", async () => {
  const project = initialProject();
  const p = project.presets.grid;
  p.gridFeatures = [newGridFeature("minimal-filament")];
  const { doc, warnings, file } = await unpack(project);
  expect(warnings).toEqual([]);
  expect(doc.features.some((f) => f.name === "Slim rails")).toBe(true);
  expect(doc.features.some((f) => f.name === "Junction diamonds")).toBe(true);
  if (!cli) return;
  const volume = evaluate(file).volume_mm3;
  expect(volume).toBeCloseTo(measureVolume(buildModel(project)), 1);
  p.cols = 2;
  p.gridFeatures = [{ kind: "minimal-filament", id: "light", thickness: 1.2 }];
  expect(evaluate(file, "Columns=2", "RailThickness=1.2").volume_mm3).toBeCloseTo(measureVolume(buildModel(project)), 1);
}, 60000);

test("minimal filament cuts through a chamfered floor and leaves offset attachments intact", async () => {
  const project = initialProject();
  const p = project.presets.grid;
  p.cols = 1;
  p.offsets.left = 9;
  p.gridFeatures = [
    { kind: "minimal-filament", id: "light", thickness: 0.4 },
    { id: "f", kind: "floor", thickness: 1.6, includeOffsets: true, chamfer: 0.6 },
  ];
  const { doc, warnings, file } = await unpack(project);
  expect(warnings).toEqual([]);
  expect(doc.features.some((f) => f.name === "Floor diamonds")).toBe(true);
  if (cli) expect(evaluate(file).volume_mm3).toBeCloseTo(measureVolume(buildModel(project)), 1);
}, 60000);

test("the 5×4 caddy exports a wall and two grips as editable profiles without STEP", async () => {
  const project = await carryCaddy();
  const [wall] = project.presets.grid.gridFeatures!;
  project.parameters = {
    grid: [{ name: "Rim", expression: "6", target: { id: wall.id, label: "Height" } }],
  };
  const { doc, warnings, files } = await unpack(project);
  expect(warnings).toEqual([]);
  expect(Object.keys(files).some((key) => key.endsWith(".step"))).toBe(false);
  expect(doc.features.some((f) => f.type === "import")).toBe(false);
  const sketches = doc.features.filter((f) => f.type === "sketch");
  expect(sketches).toHaveLength(7);
  for (const sketch of sketches.slice(-3)) {
    const extrusion = doc.features.find((f) => f.sketch === sketch.id);
    expect(extrusion.profiles.type).toBe("curves");
    expect(sketch.sketch.curves).toHaveLength(16);
  }
  const params = Object.fromEntries(doc.params.map((p) => [p.name, p.expr]));
  expect(params).toMatchObject({ WallHeight: "Rim", RightWidth: "30", LeftWidth: "30" });
  expect(params.BackWidth).toBeUndefined();
});

test("grid magnet arrays keep middle rows and columns centered in SolidCraft", async () => {
  const project = initialProject(), p = project.presets.grid;
  p.cols = 2;
  p.rows = 1;
  const magnets = newGridFeature("magnets");
  if (magnets.kind !== "magnets") throw Error();
  magnets.pattern = "nine";
  p.gridFeatures = [
    { id: "base-floor", kind: "floor", thickness: 3.2, includeOffsets: true, chamfer: 0 },
    magnets,
  ];
  const { doc, warnings, file } = await unpack(project);
  expect(warnings).toEqual([]);
  const { sketch } = doc.features.find(f => f.name === "Magnet pockets profile");
  expect(sketch.curves).toHaveLength(9);
  for (const axis of ["x", "y"])
    expect(sketch.points.filter(pt => pt.exprs && !pt.exprs[axis].includes("MagnetPitch"))).toHaveLength(3);
  if (!cli) return;
  magnets.pitch = 22;
  expect(evaluate(file, "MagnetPitch=22").volume_mm3).toBeCloseTo(measureVolume(buildModel(project)), 1);
}, 30000);

test("box magnet and bottom recess conflicts also block native export", async () => {
  const project = initialProject();
  project.mode = "custom";
  Object.assign(project.presets.custom, {
    magnets: true, magnetCount: 5, bottomRecess: { ...defaultBottomRecess, enabled: true },
  });
  await expect(exportSolidCraft(project)).rejects.toThrow("even pocket count");
});

test("box magnet dimensions stay editable in SolidCraft", async () => {
  const project = initialProject();
  project.mode = "box";
  const p = project.presets.box;
  Object.assign(p, { cols: 2, rows: 1, magnets: true, magnetCount: 7, magnetPitch: 23.5, magnetDiameter: 6.2, magnetDepth: 3.1 });
  const { doc, warnings, file } = await unpack(project);
  expect(warnings).toEqual([]);
  const { sketch } = doc.features.find((f) => f.name === "Magnet pockets profile");
  expect(sketch.curves).toHaveLength(7);
  expect(sketch.points.filter(pt => pt.exprs?.x.includes("MagnetPitch"))).toHaveLength(6);
  expect(sketch.points.filter(pt => pt.exprs?.y.includes("MagnetPitch"))).toHaveLength(4);
  const params = Object.fromEntries(doc.params.map((p) => [p.name, p.expr]));
  expect(params).toMatchObject({ MagnetPitch: "23.5", MagnetDiameter: "6.2", MagnetDepth: "3.1" });
  if (!cli) return;
  expect(evaluate(file).volume_mm3).toBeCloseTo(measureVolume(buildModel(project)), 1);
  Object.assign(p, { magnetPitch: 22, magnetDiameter: 7, magnetDepth: 5 });
  expect(evaluate(file, "MagnetPitch=22", "MagnetDiameter=7", "MagnetDepth=5").volume_mm3)
    .toBeCloseTo(measureVolume(buildModel(project)), 1);
}, 30000);

test("Cut-out screw dimensions stay editable and independent in SolidCraft", async () => {
  const project = initialProject();
  project.mode = "custom";
  const p = project.presets.custom;
  Object.assign(p, { cols: 2, rows: 1, screws: true, screwCount: 9, screwPitch: 22, screwDiameter: 3.6, screwDepth: 5.2 });
  const { doc, warnings, file } = await unpack(project);
  expect(warnings).toEqual([]);
  const params = Object.fromEntries(doc.params.map((p) => [p.name, p.expr]));
  expect(params).toMatchObject({ ScrewPitch: "22", ScrewDiameter: "3.6", ScrewDepth: "5.2" });
  const { sketch } = doc.features.find(f => f.name === "Screw holes profile");
  expect(sketch.curves).toHaveLength(9);
  for (const axis of ["x", "y"])
    expect(sketch.points.filter(pt => pt.exprs?.[axis].includes("ScrewPitch"))).toHaveLength(6);
  if (!cli) return;
  Object.assign(p, { screwPitch: 20, screwDiameter: 4, screwDepth: 4.5 });
  expect(evaluate(file, "ScrewPitch=20", "ScrewDiameter=4", "ScrewDepth=4.5").volume_mm3)
    .toBeCloseTo(measureVolume(buildModel(project)), 1);
}, 30000);

test("native features reference their own sketch and keep model and sketch formulas", async () => {
  const { doc, warnings } = await unpack(fixture());
  expect(warnings).toEqual([]);
  expect(doc.features.some((f) => f.type === "import")).toBe(false);
  const [pilot, cut] = doc.features.slice(-2);
  expect(pilot.name).toBe("Pilot");
  expect(cut).toMatchObject({ sketch: pilot.id, operation: "cut", extent: { distance: "DrillDepth" } });
  const params = Object.fromEntries(doc.params.map((p) => [p.name, p.expr]));
  expect(params.DrillDepth).toBe("Stock*2");
  expect(params[pilot.sketch.constraints[0].param]).toBe("HoleSize");
  expect(params.HoleSize).toBe("bore");
  expect(params.bore).toBe("gridPitch / 7");
}, 30000);

test("a flush insert keeps both wall cut-outs and subsequent user sketches native", async () => {
  const project = fixture();
  project.presets.custom.walls = {
    front: { kind: "cutout", width: 16, depth: 5, topRadius: 1, bottomRadius: 2 },
  };
  const { doc, warnings, files } = await unpack(project);
  expect(warnings).toEqual([]);
  expect(Object.keys(files)).toHaveLength(2);
  expect(doc.features.some((f) => f.type === "import")).toBe(false);
  expect(doc.features.some((f) => f.name === "Front cut-out")).toBe(true);
  expect(doc.features.at(-2).name).toBe("Pilot");
}, 30000);

test("SolidCraft export skips suppressed sketches and dependent cuts", async () => {
  const project = fixture();
  project.steps[0].suppressed = true;
  const { doc, warnings } = await unpack(project);
  expect(warnings.join(" ")).toContain("Suppressed");
  expect(doc.features.some((f) => f.name === "Pilot" || f.operation === "cut")).toBe(false);
  expect(doc.params.some((p) => p.name === "bore")).toBe(false);
});

// When the native reader is available, check the actual rebuilt B-rep, including
// parameter changes made after opening the file. The web app never runs the CLI.
const cli = Bun.which("solidcraft-cli");
function evaluate(file: ArrayBufferLike, ...overrides: string[]) {
  const dir = mkdtempSync(join(tmpdir(), "gridform-sc-"));
  try {
    const path = join(dir, "part.sc");
    writeFileSync(path, new Uint8Array(file));
    const result = Bun.spawnSync([cli!, "eval", path, ...overrides.flatMap((p) => ["--param", p])]);
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    const report = JSON.parse(result.stdout.toString());
    expect(report.bodies).toHaveLength(1);
    expect(report.bodies[0].closed).toBe(true);
    expect(report.params.filter((p) => p.error || p.warning)).toEqual([]);
    expect(report.timeline.filter((f) => f.error || f.warning)).toEqual([]);
    return report.bodies[0];
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Discover the same templates as the model library. A new template must
// retain its editable base as well as rebuild in the native reader.
const edits: Record<string, string> = {
  magnetic: "MagnetDiameter=6",
  scoop: "ScoopRadius=11",
  access: "FrontAngle=8",
  vented: "FrontCellRadius=4",
  stack: "SectionLength=12",
  bits: "PolygonRadius=3.5",
  split: "PartitionHeight=12",
};
const templates = [...new Bun.Glob("src/models/*/*.json").scanSync(".")];
for (const path of templates.sort()) {
  test(`native SolidCraft export of ${path}`, async () => {
    const { project } = parseModel(await Bun.file(path).text());
    const { file, files, doc, warnings } = await unpack(project);
    expect(warnings).toEqual([]);
    expect(doc.features.some((f) => f.type === "import")).toBe(false);
    expect(Object.keys(files).some((key) => key.endsWith(".step"))).toBe(false);
    expect(doc.features.some((f) => f.type === "sketch")).toBe(true);
    if (!cli) return;
    const original = evaluate(file).volume_mm3;
    const reference = measureVolume(buildModel(project));
    // Independent kernels integrate lofts and curved intersections slightly differently.
    expect(Math.abs(original - reference) / reference).toBeLessThan(0.000005);
    const edit = edits[path.split("-").pop()!.replace(".json", "")];
    if (edit) expect(evaluate(file, edit).volume_mm3).not.toBeCloseTo(original, 3);
  }, 180000);
}

test.skipIf(!cli)(
  "SolidCraft follows Carry caddy wall, socket array and grip edits",
  async () => {
    const project = await carryCaddy();
    const { file } = await exportSolidCraft(project);
    const grid = project.presets.grid;
    const [wall, right] = grid.gridFeatures!;
    Object.assign(grid, { cols: 4, rows: 3 });
    Object.assign(wall, { height: 12, thickness: 3 });
    Object.assign(right, { width: 40, height: 14, offset: 4 });
    const edited = evaluate(
      file,
      "Columns=4",
      "Rows=3",
      "WallHeight=12",
      "WallThickness=3",
      "RightWidth=40",
      "RightHeight=14",
      "RightOffset=4",
    );
    expect(edited.volume_mm3).toBeCloseTo(measureVolume(buildModel(project)), 3);
  },
  180000,
);

test.skipIf(!cli)(
  "a partial rim supports a grip linked to wall thickness and a finger opening",
  async () => {
    const project = await carryCaddy();
    const grid = project.presets.grid;
    const [wall, right, , left] = grid.gridFeatures!;
    Object.assign(grid, { cols: 2, rows: 2 });
    Object.assign(wall, { height: 24, sides: ["left", "front", "right"] });
    Object.assign(right, { matchWallThickness: true, baseThickness: 4 });
    Object.assign(left, { style: "cutout" });
    const { file, warnings } = await exportSolidCraft(project);
    expect(warnings).toEqual([]);
    Object.assign(wall, { thickness: 3 });
    expect(evaluate(file, "WallThickness=3").volume_mm3).toBeCloseTo(measureVolume(buildModel(project)), 3);
  },
  60000,
);

for (const mode of ["box", "grid", "custom"] as const) {
  test.skipIf(!cli)(
    `SolidCraft rebuilds and resizes the native ${mode} preset`,
    async () => {
      const doc = initialProject();
      doc.mode = mode;
      const { file } = await exportSolidCraft(doc);
      expect(evaluate(file).volume_mm3).toBeCloseTo(measureVolume(buildModel(doc)), 3);
      Object.assign(doc.presets[mode], { cols: 1, rows: 1 });
      expect(evaluate(file, "Columns=1", "Rows=1").volume_mm3).toBeCloseTo(
        measureVolume(buildModel(doc)),
        3,
      );
    },
    60000,
  );
}

test.skipIf(!cli)(
  "native sketch diameter, cut depth and body height drive the rebuilt solid",
  async () => {
    const doc = fixture();
    const { file } = await exportSolidCraft(doc);
    const original = measureVolume(buildModel(doc));
    expect(evaluate(file).volume_mm3).toBeCloseTo(original, 4);
    expect(evaluate(file, "bore=8", "Stock=2").volume_mm3).toBeCloseTo(
      original - (4 * 16 - 3 * 9) * Math.PI,
      4,
    );
    const resized = evaluate(file, "Units=4");
    expect(resized.bbox.max[2]).toBeCloseTo(28, 5);
    doc.presets.custom.units = 4;
    expect(resized.volume_mm3).toBeCloseTo(measureVolume(buildModel(doc)), 4);
  },
  60000,
);

test.skipIf(!cli)(
  "native grid offsets, floor and bevel match the Gridform model",
  async () => {
    const doc = initialProject();
    Object.assign(doc.presets.grid, { cols: 1, rows: 1 });
    doc.presets.grid.gridFeatures = [
      { kind: "offset", id: "margin", offsets: { left: 2, right: 3, front: 0, back: 4 }, fill: "solid" },
      { kind: "floor", id: "panel", includeOffsets: true, thickness: 2, chamfer: 0.5 },
    ];
    const { file, warnings } = await exportSolidCraft(doc);
    expect(warnings).toEqual([]);
    expect(evaluate(file).volume_mm3).toBeCloseTo(measureVolume(buildModel(doc)), 3);
    expect(evaluate(file, "FloorThickness=3").bbox.max[2]).toBeCloseTo(7.65, 5);
  },
  30000,
);

test.skipIf(!cli)(
  "a nested sketch follows the depth of its supporting pocket",
  async () => {
    const doc = fixture();
    doc.steps.push(
      {
        id: "nested",
        kind: "sketch",
        outline: [],
        face: { index: 0, origin: [-5, 1, 18], normal: [0, 0, 1] },
        entities: [{ kind: "circle", id: "pilot", x: 0, y: 0, radius: 1 }],
      },
      { id: "nestedCut", kind: "cut", sketch: "nested", depth: 1 },
    );
    const { file } = await exportSolidCraft(doc);
    const original = measureVolume(buildModel(doc));
    expect(evaluate(file, "Stock=2").volume_mm3).toBeCloseTo(original - 9 * Math.PI, 4);
  },
  30000,
);

async function verifyCustom(project: Project, edit?: string, compare = true) {
  const { doc, files, file } = await unpack(project);
  expect(Object.keys(files).sort()).toEqual(["container.json", "document.json"]);
  expect(doc.features.some((f) => f.type === "import")).toBe(false);
  if (cli) {
    const original = evaluate(file).volume_mm3;
    if (compare) {
      const reference = measureVolume(buildModel(project));
      expect(Math.abs(original - reference) / reference).toBeLessThan(0.00001);
    }
    if (edit) expect(evaluate(file, edit).volume_mm3).not.toBeCloseTo(original, 3);
  }
  return doc;
}

for (const style of ["grip", "cutout", "ring", "disc", "hooks", "pull", "tee", "vee"] as const) {
  test(
    "native grid handle with " + style + " profile",
    async () => {
      const p = initialProject();
      p.mode = "grid";
      const g = p.presets.grid;
      Object.assign(g, { cols: 2, rows: 1 });
      g.gridFeatures = [
        { ...newGridFeature("wall"), height: 22 },
        {
          ...newGridFeature("handle"),
          style,
          width: 32,
          height: 12,
          diameter: 24,
          stemWidth: 7,
          thickness: 4,
          matchWallThickness: false,
          radius: 4,
          curveOut: ["grip", "ring", "pull", "cutout"].includes(style),
          topTab: style === "grip",
        },
      ];
      const edit = {
        grip: "FrontBendAngle=65",
        cutout: "FrontWidth=31",
        ring: "FrontDiameter=28",
        disc: "FrontDiameter=26",
        tee: "FrontStemHeight=18",
        vee: "FrontStemHeight=18",
        hooks: "FrontArcAngle=155",
        pull: "FrontBendAngle=65",
      }[style];
      const doc = await verifyCustom(p, edit);
      if (style === "grip") expect(doc.features.some((f) => f.type === "revolve")).toBe(true);
    },
    90000,
  );
}
for (const style of ["raised", "engraved", "colored"] as const) {
  test(
    "editable " + style + " lettering on the label shelf",
    async () => {
      const p = initialProject();
      p.mode = "box";
      Object.assign(p.presets.box, {
        cols: 2,
        rows: 1,
        units: 4,
        label: true,
        centerRib: style === "raised",
        sideRibs: style === "raised",
        lettering: { ...defaultLettering, text: "Bolts 42", style },
      });
      const doc = await verifyCustom(
        p,
        style === "colored" ? undefined : style === "engraved" ? "Lettering=TOOLS" : "TextHeight=0.4",
        style === "colored",
      );
      expect(doc.text_params).toContainEqual({ name: "Lettering", text: "Bolts 42" });
      expect(doc.features.find((f) => f.name === "Label lettering").sketch.links[0].source.exprs.text).toBe(
        "Lettering",
      );
    },
    90000,
  );
}
test("native text inside a pocket sketch regenerates with font size", async () => {
  const p = fixture();
  p.parameters = {};
  (p.steps[0] as Sketch).relations = [];
  (p.steps[0] as Sketch).entities = [
    { id: "tx", kind: "text", text: "Box", x: 0, y: -1, align: "center", size: 5 },
  ];
  const doc = await verifyCustom(p, "FontSize=4", false);
  expect(doc.text_params[0].text).toBe("Box");
}, 60000);
for (const mode of ["custom", "box", "grid"] as const) {
  test(
    "signed Push/Pull projects the selected " + mode + " face",
    async () => {
      const p = initialProject();
      p.mode = mode;
      Object.assign(p.presets[mode], { cols: 1, rows: 1 });
      const face = Object.values(modelMesh(buildModel(p)).faces)
        .filter((f) => f.surface === "PLANE" && f.normal[2] > 0.999)
        .sort((a, b) => b.origin[2] - a.origin[2])[0];
      const cut = mode !== "box";
      const doc = await verifyCustom(
        withSteps(p, [{ kind: "push", id: "move", distance: cut ? -0.25 : 0.5, face }]),
        cut ? "PushPullDistance=-0.4" : "PushPullDistance=0.8",
      );
      expect(doc.features.at(-1).profiles.type).toBe("linked_faces");
    },
    60000,
  );
}
test("a tangent cut enters the wall of a circular pocket", async () => {
  const p = fixture();
  p.parameters = {};
  const first = p.steps[0] as Sketch;
  first.relations = [];
  first.entities = [{ kind: "circle", id: "bore", x: 0, y: 0, radius: 9 }];
  p.steps = [first, { id: "pocket", kind: "cut", sketch: first.id, depth: 8 }];
  const wall = Object.values(modelMesh(buildModel(p)).faces).find(
    (f) => f.surface === "CYLINDRE" && Math.abs(f.origin[2] - 17) < 0.01,
  )!;
  p.steps.push(
    {
      kind: "sketch",
      id: "side",
      outline: [],
      face: { ...wall, center: wall.origin, origin: [0, 9, 17], normal: [0, -1, 0] },
      entities: [{ kind: "circle", id: "hole", x: 0, y: 0, radius: 1.5 }],
    },
    { kind: "cut", id: "sideCut", depth: 2, sketch: "side" },
  );
  const doc = await verifyCustom(p);
  expect(Number(doc.features.at(-1).extent.distance2)).toBeGreaterThan(0);
}, 60000);

for (const kind of ["open", "window", "transparent", "recess"] as const) {
  test(
    "native box with " + kind,
    async () => {
      const p = initialProject();
      p.mode = "box";
      const box = p.presets.box;
      Object.assign(box, { cols: 2, rows: 1, units: 4 });
      if (kind === "recess") box.bottomRecess = { ...defaultBottomRecess, enabled: true, support: "cross" };
      else
        box.walls = {
          front: kind === "open" ? { kind, cornerRadius: 4 } : { kind, width: 35, thickness: 1 },
        };
      await verifyCustom(p);
    },
    60000,
  );
}
for (const kind of ["edge", "open cells", "mount tabs"]) {
  test(
    "native grid with " + kind,
    async () => {
      const p = initialProject();
      p.mode = "grid";
      const g = p.presets.grid;
      Object.assign(g, { cols: 2, rows: 1 });
      if (kind === "edge")
        Object.assign(g, { fill: "edge", offsets: { left: 8, right: 10, front: 9, back: 7 } });
      else {
        g.gridFeatures = [
          { ...newGridFeature("floor"), thickness: 4, openCells: kind === "open cells" ? [[0, 0]] : [] },
        ];
        if (kind === "mount tabs")
          g.gridFeatures.push({ ...newGridFeature("mounts"), layout: "tabs", seat: "counterbore" });
      }
      await verifyCustom(p);
    },
    60000,
  );
}

test("removable label exports a native rail and slot with no fused lettering", async () => {
  for (const mode of ["box", "custom"] as const) {
    const p = initialProject();
    p.mode = mode;
    Object.assign(p.presets[mode], {
      cols: 1, rows: 1, units: mode === "box" ? 3 : 2, label: true, labelStyle: "removable",
      labelAngle: 30, labelHeight: 14,
      tabWidth: mode === "box" ? "full" : "right", lettering: { ...defaultLettering, text: "M3" },
    });
    const doc = await verifyCustom(p, "Columns=2");
    expect(doc.features.some(f => f.name === "Label slot")).toBe(true);
    expect(doc.features.some(f => f.name === "Label lettering")).toBe(false);
  }
}, 30000);

test("native label holder keeps separate fixed and automatic slot widths", async () => {
  const p = initialProject();
  p.mode = "box";
  Object.assign(p.presets.box, { cols: 2, rows: 1, label: true, labelStyle: "removable", labelSlotWidth: 20,
    additionalLabels: [{ text: "" }, { text: "", slotWidth: 23 }] });
  const doc = await verifyCustom(p, "Columns=3");
  expect(doc.features.filter(f => f.name.startsWith("Label slot"))).toHaveLength(3);
}, 30000);

test("clip-in label exports editable hook openings and supports without the loose part", async () => {
  for (const mode of ["box", "custom"] as const) {
    const p = initialProject();
    p.mode = mode;
    Object.assign(p.presets[mode], { cols: 1, rows: 1, units: 4, label: true, labelStyle: "clip",
      labelHooks: "both", labelSupport: mode === "box" ? "center" : "full" });
    const doc = await verifyCustom(p, "Columns=2");
    expect(doc.features.filter(f => f.name.endsWith("hook opening"))).toHaveLength(2);
  }
}, 30000);
