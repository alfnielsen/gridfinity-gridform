import init from "replicad-opencascadejs/src/replicad_with_exceptions.js";
import wasmUrl from "replicad-opencascadejs/src/replicad_with_exceptions.wasm?url";
import { setOC, loadFont, DistanceTool } from "replicad";
import {
  buildModel,
  meshOptions,
  modelMesh,
  printBodies,
  type BodyOperation,
} from "./geometry";
import { binarySTL } from "./export";
import { threeMF } from "./threeMF";
import { fontUrls } from "./fontUrls";
import {
  stepsFor,
  boxSettings,
  defaultFont,
  titles,
  type LabelFont,
  type Project,
  type Sketch,
  type ModelMesh,
} from "./model";

self.onmessage = async ({
  data,
}: MessageEvent<{ project: Project; action: "inspect" | "stl" | "3mf" | "measure"; pair?: {kind:"face"|"edge";index:number}[] }>) => {
  const { project, action } = data;
  try {
    const initialize = init as (options: {
      locateFile: () => string;
    }) => ReturnType<typeof init>;
    setOC(await initialize({ locateFile: () => wasmUrl }));
    const preset = project.presets[project.mode];
    const neededFonts = new Set<LabelFont>();
    if (
      project.mode !== "grid" &&
      preset.label &&
      preset.lettering?.text.trim()
    )
      neededFonts.add(preset.lettering.font ?? defaultFont);
    if (project.mode === "custom") {
      for (const step of project.steps) {
        if (step.kind !== "sketch" || step.suppressed) continue;
        for (const entity of step.entities)
          if (entity.kind === "text")
            neededFonts.add(entity.font ?? defaultFont);
      }
    }
    await Promise.all(
      Array.from(neededFonts, (name) => loadFont(fontUrls[name], name)),
    );
    const resolved: Record<string, Sketch> = {};
    const operations: BodyOperation[] = [];
    const features = action === "inspect" && stepsFor(project).length
      ? { owners: {}, profiles: {}, supports: {} } : undefined;
    const solid = buildModel(
      project,
      project.mode === "custom" ? resolved : undefined,
      action === "stl" ? undefined : operations,
      action === "3mf",
      features,
    );
    const name = titles[project.mode];
    if (action==="measure" && data.pair) {
      const [a,b]=data.pair.map(ref=>ref.kind==="face"?solid.faces[ref.index]:solid.edges[ref.index]);
      if(!a || !b) throw Error("Select the geometry again.");
      const distance=new DistanceTool().distanceBetween(a,b);
      self.postMessage({distance});
    } else if (action === "inspect") {
      const mesh: ModelMesh = modelMesh(
        solid,
        project.mode==="grid"?undefined:boxSettings(preset, project.mode).surfaceZ,
      );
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
      self.postMessage({ mesh: { ...mesh, features, resolvedSketches: resolved } });
    } else {
      const file =
        action === "stl"
          ? binarySTL(solid.mesh(meshOptions))
          : threeMF(
              name,
              printBodies(solid, name, operations).map((part) => ({
                name: part.name,
                color: part.color,
                ...part.shape.mesh(meshOptions),
              })),
            ).buffer;
      self.postMessage({ file }, { transfer: [file] });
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
