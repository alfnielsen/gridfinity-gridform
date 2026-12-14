import { beforeAll, expect, test } from "bun:test";
import { strFromU8, unzipSync } from "fflate";
import init from "replicad-opencascadejs/src/replicad_with_exceptions.js";
import { setOC, measureVolume } from "replicad";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildModel } from "../src/geometry";
import { initialProject, type Project, type Sketch } from "../src/model";
import { exportSolidCraft } from "../src/solidcraft";

beforeAll(async () => {
  const wasm = import.meta.resolve("replicad-opencascadejs/src/replicad_with_exceptions.wasm");
  setOC(await init({ wasmBinary: await Bun.file(new URL(wasm)).arrayBuffer() }));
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

test("specialized base imports contain only the preset, with an editable cut above it", async () => {
  const project = fixture();
  project.presets.custom.walls = {
    front: { kind: "cutout", width: 16, depth: 5, topRadius: 1, bottomRadius: 2 },
  };
  const { doc, warnings, files } = await unpack(project);
  expect(warnings.join(" ")).toContain("fixed base");
  expect(doc.features.map((f) => f.type)).toEqual(["import", "sketch", "extrude"]);
  const blob = doc.features[0].step_blob;
  expect(blob).toMatch(/^blobs\/[a-f0-9]{64}\.step$/);
  expect(strFromU8(files[blob])).toStartWith("ISO-10303-21;");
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
    expect(report.params.every((p) => !p.error)).toBe(true);
    expect(report.timeline.every((f) => !f.error && !f.warning)).toBe(true);
    return report.bodies[0];
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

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
