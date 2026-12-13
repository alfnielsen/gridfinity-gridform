import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Euler, Quaternion, Vector3 } from "three";
import { FeatureMenu } from "../src/FeatureMenu";
import { timelineItems } from "../src/FeatureTimeline";
import {
  featureFrame,
  featureRegion,
  sketchPreviewLines,
} from "../src/featureView";
import { initialProject, type ModelMesh } from "../src/model";

function fixture() {
  const doc = initialProject();
  doc.mode = "custom";
  doc.steps = [
    {
      kind: "sketch",
      id: "profile",
      face: { index: 0, origin: [0, 0, 10], normal: [0, 0, 1] },
      outline: [],
      entities: [],
    },
    { kind: "cut", id: "pocket", depth: 2, sketch: "profile" },
  ];
  const mesh: ModelMesh = {
    vertices: [3, 7, 8, 7, 7, 8, 3, 14, 8],
    triangles: [0, 1, 2],
    normals: [],
    faceGroups: [{ faceId: 12, start: 0, count: 3 }],
    edgeGroups: [],
    features: {
      owners: { 12: "pocket" },
      profiles: {
        profile: [3, 7, 10, 7, 7, 10, 7, 7, 10, 3, 14, 10, 3, 14, 10, 3, 7, 10],
      },
      supports: {},
    },
    faces: {},
    edges: {},
    lines: [],
    volume: 100,
    bounds: [
      [-20, -20, 0],
      [20, 20, 10],
    ],
  };
  return { doc, mesh };
}

test("view regions contain only surviving operation faces or profile lines", () => {
  const { doc, mesh } = fixture();
  const saved = structuredClone({ doc, mesh });
  const pocket = featureRegion(doc, mesh, "pocket")!;
  expect(pocket.bounds.min.toArray()).toEqual([3, 7, 8]);
  expect(pocket.bounds.max.toArray()).toEqual([7, 14, 8]);
  expect(pocket.lines).toHaveLength(0);
  const sketch = featureRegion(doc, mesh, "profile")!;
  expect(sketch.positions).toHaveLength(0);
  expect(sketch.bounds.max.toArray()).toEqual([7, 14, 10]);
  expect(featureRegion(doc, mesh, "base")).toBeNull();
  expect(featureRegion(doc, mesh, "missing")).toBeNull();
  expect({ doc, mesh }).toEqual(saved);
  mesh.features!.owners = {};
  expect(featureRegion(doc, mesh, "pocket")).toBeNull();
});

test("the 3D sketch preview places open lines on the resolved face and preserves the profile", () => {
  const { doc, mesh } = fixture();
  const sketch = doc.steps[0];
  if (sketch.kind !== "sketch") throw Error("Expected a sketch");
  mesh.resolvedSketches = {
    profile: {
      ...sketch,
      face: { index: 1, origin: [10, 5, 2], normal: [1, 0, 0] },
      entities: [
        {
          id: "line",
          kind: "path",
          x: 2,
          y: 1,
          segments: [
            { kind: "line", angle: 0, length: 5, constraint: "horizontal" },
          ],
        },
      ],
    },
  };
  const line = [10, 7, 3, 10, 12, 3];
  const original = [...mesh.features!.profiles.profile];
  expect(sketchPreviewLines(mesh, sketch)).toEqual([...original, ...line]);
  expect(mesh.features!.profiles.profile).toEqual(original);
  delete mesh.features!.profiles.profile;
  expect(sketchPreviewLines(mesh, sketch)).toEqual(line);
  expect(sketchPreviewLines(mesh, { ...sketch, suppressed: true })).toBeNull();
});

test("camera framing centers projected vertices and fits both tall and wide viewports", () => {
  const { doc, mesh } = fixture();
  for (const id of ["profile", "pocket"]) {
    const region = featureRegion(doc, mesh, id)!;
    const points = [...region.positions, ...region.lines];
    const rotation = new Quaternion().setFromEuler(new Euler(0.45, 0.7, 1.3));
    const { center, heightFor } = featureFrame(region, rotation);
    const local = rotation.clone().invert();
    const x: number[] = [],
      y: number[] = [];
    for (let i = 0; i < points.length; i += 3) {
      const v = new Vector3()
        .fromArray(points, i)
        .sub(center)
        .applyQuaternion(local);
      x.push(v.x);
      y.push(v.y);
    }
    expect(Math.max(...x) + Math.min(...x)).toBeCloseTo(0, 8);
    expect(Math.max(...y) + Math.min(...y)).toBeCloseTo(0, 8);
    for (const aspect of [0.52, 1, 2.4]) {
      const height = heightFor(aspect);
      expect(Math.max(...x) * 2).toBeLessThan(aspect * height);
      expect(Math.max(...y) * 2).toBeLessThan(height);
    }
  }
});

test("the feature menu offers inspection without bypassing sketch dependency protection", () => {
  const items = timelineItems(fixture().doc);
  function menu(id: string, isolated = false) {
    return renderToStaticMarkup(
      <FeatureMenu
        items={items}
        anchor={{
          id,
          trigger: {} as HTMLElement,
          rename: false,
          point: { x: 200, y: 40 },
        }}
        close={() => {}}
        rename={() => {}}
        select={() => {}}
        act={() => {}}
        view={() => {}}
        viewing={isolated ? "isolated" : undefined}
      />,
    );
  }
  expect(menu("profile")).toContain("Focus feature");
  expect(menu("profile")).toContain("Edit sketch");
  expect(menu("profile")).toContain("Isolate feature");
  expect(menu("profile")).toContain('class="remove" disabled');
  expect(menu("pocket", true)).toContain("Show all");
  expect(menu("pocket", true)).not.toContain("Isolate feature");
  expect(menu("base")).not.toContain("Delete");
});
