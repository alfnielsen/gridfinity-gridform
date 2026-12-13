import { beforeAll, expect, test } from "bun:test";
import init from "manifold-3d";
import { initialProject, type Params } from "../src/model";
import {
  hardwareDefaults,
  hardwareLayout,
  activeFloor,
} from "../src/gridHardware";
import { previewBuilder } from "../src/preview";
import {
  addGridFeature,
  gridFeatureList,
  noOffset,
  newGridFeature,
  copyGridFeature,
  setGridFeature,
  handleFit,
  gridSides,
  type GridFeature,
} from "../src/gridFeatures";

let preview: ReturnType<typeof previewBuilder>;
beforeAll(async () => {
  const api = await init();
  api.setup();
  preview = previewBuilder(api);
});

function grid(features: GridFeature[] = []): Params {
  return { ...initialProject().presets.grid, gridFeatures: features };
}

test("feature copies keep distinct identities and only enable one version per location", () => {
  for (const kind of ["wall", "floor"] as const) {
    const original = newGridFeature(kind);
    const copy = copyGridFeature([original], original);
    expect(copy.id).not.toBe(original.id);
    expect(copy.suppressed).toBe(true);
    const features = setGridFeature([original], copy);
    const switched = setGridFeature(features, { ...copy, suppressed: false });
    expect(switched.map((f) => !!f.suppressed)).toEqual([true, false]);
    expect(features.map((f) => !!f.suppressed)).toEqual([false, true]);
  }
  const front = newGridFeature("handle");
  const rear = copyGridFeature([front], front);
  expect(rear).toMatchObject({
    kind: "handle",
    side: "back",
    suppressed: false,
  });
  const all = [front, rear];
  for (let i = 0; i < 2; i++) all.push(copyGridFeature(all, front));
  expect(copyGridFeature(all, front).suppressed).toBe(true);
});

test("old grids, suppressed features and empty lists produce the same open sockets", () => {
  const base = preview(initialProject().presets.grid, "grid");
  const p = grid();
  expect(preview(p, "grid").volume).toBeCloseTo(base.volume, 5);
  p.gridFeatures = [
    newGridFeature("floor"),
    newGridFeature("wall"),
    newGridFeature("handle"),
  ].map((f) => ({ ...f, suppressed: true }));
  expect(preview(p, "grid").volume).toBeCloseTo(base.volume, 5);
});

test("a floor follows asymmetric offsets, color, thickness and edge-only fill", () => {
  const p = grid();
  p.offsets = { front: 11, back: 5, left: 6, right: 2 };
  p.fill = "edge";
  const floor = {
    id: "f",
    kind: "floor",
    includeOffsets: false,
    thickness: 2,
    color: "#345678",
    chamfer: 0,
  } as const;
  const open = preview(p, "grid");
  p.gridFeatures = [floor];
  const inner = preview(p, "grid");
  expect(inner.bounds[0][2]).toBe(0);
  expect(inner.bounds[1][2]).toBeCloseTo(6.65, 5);
  expect(inner.coloredParts?.[0].color).toBe(floor.color);
  expect(inner.volume).toBeGreaterThan(open.volume);
  p.gridFeatures = [{ ...floor, includeOffsets: true }];
  const full = preview(p, "grid");
  expect(full.volume - inner.volume).toBeCloseTo(2 * (134 * 100 - 126 * 84), 4);
  p.gridFeatures = [{ ...floor, includeOffsets: true, chamfer: 1 }];
  expect(preview(p, "grid").volume).toBeLessThan(full.volume);
});

test("walls add clearance outside the grid on each selected side", () => {
  const p = grid();
  p.offsets = { front: 11, back: 5, left: 6, right: 2 };
  const base = preview(p, "grid");
  for (let mask = 1; mask < 16; mask++) {
    const sides = gridSides.filter((_, i) => mask & (1 << i));
    p.gridFeatures = [
      { id: "w", kind: "wall", height: 20, thickness: 2, radius: 5, sides },
    ];
    const tray = preview(p, "grid");
    expect(tray.volume).toBeGreaterThan(base.volume);
    expect(tray.bounds).toEqual([
      [
        -69 - (sides.includes("left") ? 2 : 0),
        -53 - (sides.includes("front") ? 2 : 0),
        0,
      ],
      [
        65 + (sides.includes("right") ? 2 : 0),
        47 + (sides.includes("back") ? 2 : 0),
        24.65,
      ],
    ]);
  }
});

test("grips adapt to smaller grids, and finger openings follow their supporting wall", () => {
  const wall = {
    id: "w",
    kind: "wall" as const,
    sides: gridSides,
    height: 24,
    thickness: 2.4,
    radius: 5,
  };
  const p = grid([wall]);
  const plain = preview(p, "grid");
  for (const side of gridSides) {
    const grip = {
      id: "g",
      kind: "handle",
      side,
      width: 58,
      height: 18,
      style: "grip",
      radius: 7,
      offset: 8,
    } as const;
    p.gridFeatures = [grip, wall];
    expect(preview(p, "grid").volume).toBeGreaterThan(plain.volume);
    const opening = { ...grip, style: "cutout" } as const;
    p.gridFeatures = [opening, wall];
    expect(preview(p, "grid").volume).toBeLessThan(plain.volume);
    expect(handleFit(p, opening).height).toBe(16);
    const small = { ...p, cols: 1, rows: 1 };
    expect(handleFit(small, grip)).toMatchObject({ width: 25.4, offset: 0 });
    expect(handleFit(p, grip).width).toBe(58);
    p.gridFeatures = [opening, { ...wall, suppressed: true }];
    expect(handleFit(p, opening).issue).toContain("12 mm");
    expect(preview(p, "grid").volume).toBeCloseTo(
      preview(grid(), "grid").volume,
      5,
    );
  }
});

test("floor openings follow front-left cell coordinates across grid resizes", () => {
  const p = grid();
  const floor = {
    id: "f",
    kind: "floor",
    thickness: 1.6,
    includeOffsets: false,
    chamfer: 0.6,
    color: "#397a78",
  } as const;
  const volume = (features: GridFeature[]) =>
    preview({ ...p, gridFeatures: features }, "grid").volume;
  const delta = () =>
    volume([floor]) -
    volume([
      {
        ...floor,
        openCells: [
          [1, 0],
          [2, 1],
        ],
      },
    ]);
  const both = delta();
  expect(both).toBeGreaterThan(0);
  p.cols = 2;
  expect(delta()).toBeCloseTo(both / 2, 4);
  p.cols = 1;
  expect(delta()).toBeCloseTo(0, 4);
  p.cols = 3;
  expect(delta()).toBeCloseTo(both, 4);
});

test("adding hardware supplies one editable floor and preserves thicker or partially open floors", () => {
  const p = grid();
  p.gridFeatures = addGridFeature(p, newGridFeature("mounts"));
  expect(activeFloor(p)?.thickness).toBe(3.2);
  const original = activeFloor(p)!;
  p.gridFeatures = [
    { ...original, openCells: [[1, 0]], thickness: 1, color: "#203440" },
  ];
  p.gridFeatures = addGridFeature(p, newGridFeature("magnets"));
  expect(activeFloor(p)).toMatchObject({
    id: original.id,
    openCells: [[1, 0]],
    thickness: 3.2,
    color: "#203440",
  });
  expect(hardwareLayout(p)[0].points.length).toBe(20);
  p.gridFeatures = addGridFeature(p, newGridFeature("feet"));
  expect(p.gridFeatures.filter((f) => f.kind === "floor")).toHaveLength(1);
  p.gridFeatures = setGridFeature(p.gridFeatures, { ...original, suppressed: true });
  expect(hardwareLayout(p).every((item) => item.points.length === 0)).toBe(
    true,
  );
  expect(preview(p, "grid").volume).toBeCloseTo(
    preview(grid(), "grid").volume,
    5,
  );
});

test("selected magnet locations follow the socket centers through resizes and asymmetric offsets", () => {
  const p = grid([
    newGridFeature("floor"),
    {
      id: "p",
      ...hardwareDefaults.magnets,
      depth: 0.6,
      placement: "custom",
      pattern: "diagonal",
      cells: [
        [0, 0],
        [2, 1],
      ],
    },
  ]);
  p.offsets = { left: 20, right: 3, front: 1, back: 13 };
  expect(hardwareLayout(p)[0].points).toEqual([
    [-55, -34],
    [-29, -8],
    [29, 8],
    [55, 34],
  ]);
  p.cols = 1;
  p.rows = 1;
  expect(hardwareLayout(p)[0].points).toEqual([
    [-13, -13],
    [13, 13],
  ]);
  p.cols = 3;
  p.rows = 2;
  expect(hardwareLayout(p)[0].points).toHaveLength(4);
});

test("default hardware fits one cell, a single row and a full grid in any order", () => {
  for (const [cols, rows] of [
    [1, 1],
    [1, 3],
    [2, 1],
    [3, 2],
  ]) {
    const p = { ...grid(), cols, rows };
    for (const kind of ["feet", "mounts", "magnets"] as const)
      p.gridFeatures = addGridFeature(p, newGridFeature(kind));
    const plans = hardwareLayout(p);
    expect(plans.map((plan) => plan.points.length)).toEqual([
      4,
      Math.min(2, cols) * Math.min(2, rows),
      cols * rows * 4,
    ]);
    expect(plans.some((plan) => plan.error)).toBe(false);
    const volume = preview(p, "grid").volume;
    p.gridFeatures!.reverse();
    expect(preview(p, "grid").volume).toBeCloseTo(volume, 4);
  }
});

test("printed feet use a separate material, and invalid cuts cannot enter the socket wall or collide", () => {
  const floor = {
    id: "f",
    kind: "floor",
    includeOffsets: true,
    thickness: 3.2,
    chamfer: 0,
  } as const;
  const print = {
    id: "p",
    ...hardwareDefaults.feet,
    style: "printed",
  } as const;
  const p = grid([floor, print]);
  const raised = preview(p, "grid");
  expect(raised.bounds[0][2]).toBe(0);
  expect(raised.bounds[1][2]).toBeCloseTo(9.85, 4);
  expect(raised.coloredParts?.[0].name).toBe("Printed feet");
  p.gridFeatures = [floor, { id: "s", ...hardwareDefaults.mounts, x: 16 }];
  expect(() => preview(p, "grid")).toThrow("socket center");
  p.gridFeatures = [floor, { id: "m", ...hardwareDefaults.magnets, depth: 3 }];
  expect(() => preview(p, "grid")).toThrow("3.8 mm");
  p.gridFeatures = [
    floor,
    { id: "s", ...hardwareDefaults.mounts },
    { ...print, placement: "all" },
  ];
  expect(() => preview(p, "grid")).toThrow("0.5 mm");
  p.gridFeatures = [
    floor,
    { id: "m", ...hardwareDefaults.magnets },
    { ...print, placement: "all", x: 13, y: 13 },
  ];
  expect(hardwareLayout(p).some((plan) => plan.error)).toBe(false);
  p.gridFeatures[2] = {
    ...print,
    style: "recess",
    placement: "all",
    x: 13,
    y: 13,
  };
  expect(() => preview(p, "grid")).toThrow("0.5 mm");
});

test("an added offset matches legacy geometry and can be suppressed or removed", () => {
 const p=grid([newGridFeature("wall"),newGridFeature("floor")]);
 const bare=preview(p,"grid");
 p.offsets={left:8,right:1,front:4,back:9};
 p.fill="edge";
 const legacy=preview(p,"grid");
 const features=gridFeatureList(p);
 expect(features[0].kind).toBe("offset");
 const migrated={...p,...noOffset,gridFeatures:features};
 const added=preview(migrated,"grid");
 expect(added.volume).toBeCloseTo(legacy.volume,5);
 expect(added.bounds).toEqual(legacy.bounds);
 expect(added.volume).toBeGreaterThan(bare.volume);
 migrated.gridFeatures=setGridFeature(features,{...features[0],suppressed:true});
 expect(preview(migrated,"grid").volume).toBeCloseTo(bare.volume,5);
 migrated.gridFeatures=features.slice(1);
 expect(gridFeatureList(migrated).map(f=>f.kind)).toEqual(["wall","floor"]);
 expect(preview(migrated,"grid").bounds).toEqual(bare.bounds);
});
