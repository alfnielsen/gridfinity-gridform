import { hasLabelText } from "./removableLabel";
import init from "replicad-opencascadejs/src/replicad_with_exceptions.js";
import wasmUrl from "replicad-opencascadejs/src/replicad_with_exceptions.wasm?url";
import { setOC, loadFont, DistanceTool, type Shape3D } from "replicad";
import {
  buildModel, withInsert,
  finishShape,
  meshOptions,
  modelMesh,
  printBodies,
  type BodyOperation, type InsertPart,
} from "./geometry";
import { exportModel, type ExportFormat } from "./export";
import { partsOverview, exportParts } from "./partsExport";
import { allBodies } from "./modelParts";
import { exportSolidCraft } from "./solidcraft";
import { fontUrls } from "./fontUrls";
import {
  stepsFor,
  withSteps,
  type Step,
  type Finish,
  type DisplayMesh,
  boxSettings,
  bodyColor, defaultFont,
  titles,
  type LabelFont,
  type Project,
  type Sketch,
  type ModelMesh,
} from "./model";

self.onmessage = async ({
  data,
}: MessageEvent<{ project: Project; insertOnly?: boolean; afterFinish?: Step[]; action: "inspect" | "measure" | "overview" | "zip" | ExportFormat; pair?: {kind:"face"|"edge";index:number}[] }>) => {
  const { project, action } = data;
  try {
    const initialize = init as (options: {
      locateFile: () => string;
    }) => ReturnType<typeof init>;
    setOC(await initialize({ locateFile: () => wasmUrl }));
    const preset = project.presets[project.mode];
    const neededFonts = new Set<LabelFont>();
    const steps = stepsFor(project);
    const bodies = action === "overview" || action === "zip" ? allBodies(project).map(p => p.body) : [project];
    for (const body of bodies) {
      const params = body.presets[body.mode];
      if (body.mode !== "grid" && params.label && hasLabelText(params))
        neededFonts.add(params.lettering?.font ?? defaultFont);
      for (const step of [...stepsFor(body), ...(data.afterFinish ?? [])]) {
        if (step.kind !== "sketch" || step.suppressed) continue;
        for (const entity of step.entities)
          if (entity.kind === "text") neededFonts.add(entity.font ?? defaultFont);
      }
    }
    await Promise.all(
      Array.from(neededFonts, (name) => loadFont(fontUrls[name], name)),
    );
    if (action === "overview") {
      self.postMessage({ mesh: partsOverview(project) });
      return;
    }
    if (action === "zip") {
      const file = exportParts(project);
      self.postMessage({ file }, { transfer: [file] });
      return;
    }
    if (action !== "inspect" && action !== "measure") {
      const result = action === "sc" ? await exportSolidCraft(project) : { file: exportModel(project, action, data.insertOnly) };
      self.postMessage(result, { transfer: [result.file] });
      return;
    }
    const resolved: Record<string, Sketch> = {};
    const operations: BodyOperation[] = [];
    const features = action === "inspect" && steps.length
      ? { owners: {}, profiles: {}, supports: {} } : undefined;
    const box = buildModel(
      project,
      action === "inspect" ? resolved : undefined,
      operations,
      false,
      features,
    );
    const insert: InsertPart[] = [];
    const solid = withInsert(project, box, insert);
    const name = titles[project.mode];
    if (action==="measure" && data.pair) {
      const [a,b]=data.pair.map(ref=>ref.kind==="face"?solid.faces[ref.index]:solid.edges[ref.index]);
      if(!a || !b) throw Error("Select the geometry again.");
      const distance=new DistanceTool().distanceBetween(a,b);
      self.postMessage({distance});
    } else if (action === "inspect") {
      const surfaceZ = project.mode === "grid" ? undefined : boxSettings(preset, project.mode).surfaceZ;
      const mesh: ModelMesh = modelMesh(solid, surfaceZ);
      addMaterials(mesh, box, name, operations, insert);
      self.postMessage({ mesh: { ...mesh, features, resolvedSketches: resolved } });

      // The picker keeps this worker until Apply or Cancel. Each request
      // starts from the original solid, never the previous rounded result.
      const after = data.afterFinish;
      if (after) self.onmessage = ({ data: finish }: MessageEvent<Finish>) => {
        try {
          let result: Shape3D;
          const parts: BodyOperation[] = [];
          if (after.length && !finish.suppressed) {
            // Validate downstream operations too when editing an earlier finish.
            const next = withSteps(project, [...steps, finish, ...after]);
            result = buildModel(next, {}, parts, false);
          } else {
            result = finishShape(box, finish, surfaceZ ?? 0);
            if (operations.length) parts.push(...operations, { kind: "intersect", tool: result });
          }
          // Picking uses the input mesh, so skip topology indexing here.
          const preview: DisplayMesh = { ...result.mesh(meshOptions), lines: result.meshEdges(meshOptions).lines };
          addMaterials(preview, result, name, parts, insert);
          self.postMessage({ preview });
        } catch (e) {
          self.postMessage({ error: e instanceof Error ? e.message : "Try a smaller size or change the selected edges." });
        }
      };
    }
  } catch (e) {
    self.postMessage({
      error:
        e instanceof Error
          ? e.message
          : "The solid could not be generated. Check the dimensions.",
    });
  }
};


function addMaterials(mesh: DisplayMesh, solid: Shape3D, name: string, operations: BodyOperation[], insert: InsertPart[]) {
  if (operations.some((op) => op.kind === "material" || op.kind === "region" || (op.kind === "add" && op.color))) {
    const parts = printBodies(solid, name, operations);
    const colored = parts.filter(part => part.color);
    const uncolored = parts.filter(part => !part.color);
    const frame = uncolored.length === 1 ? uncolored[0].shape
      : colored.reduce((remaining, part) => remaining.cut(part.shape), solid);
    mesh.frame = frame.mesh(meshOptions);
    mesh.panes = colored.filter(part => part.pane).map(part => part.shape.mesh(meshOptions));
    mesh.coloredParts = colored.flatMap(part => part.color && !part.pane
      ? [{ ...part.shape.mesh(meshOptions), name: part.name, color: part.color }]
      : []);
  }
  if (insert.length) {
    mesh.frame ??= solid.mesh(meshOptions);
    mesh.coloredParts ??= [];
    for (const { shape, name, color } of insert)
      mesh.coloredParts.push({ ...shape.mesh(meshOptions), name, color: color ?? bodyColor });
  }
}
