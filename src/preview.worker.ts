import { hasLabelText } from "./removableLabel";
import init from "manifold-3d";
import wasmUrl from "manifold-3d/manifold.wasm?url";
import { parse, type Font } from "opentype.js";
import { fontUrls } from "./fontUrls";
import { defaultFont, type LabelFont, type Project } from "./model";
import { previewBuilder } from "./preview";

const builder = init({ locateFile: () => wasmUrl }).then((api) => {
  api.setup();
  return previewBuilder(api);
});
const fonts = new Map<LabelFont, Font>();
let latest = 0;

self.onmessage = async ({
  data,
}: MessageEvent<{ id: number; project: Project }>) => {
  const { project, id } = data;
  latest = id;
  try {
    const build = await builder;
    const params = project.presets[project.mode];
    let font: Font | undefined;
    if (
      project.mode !== "grid" &&
      params.label &&
      hasLabelText(params)
    ) {
      const name = params.lettering?.font ?? defaultFont;
      font = fonts.get(name);
      if (!font) {
        const response = await fetch(fontUrls[name]);
        if (!response.ok) throw Error("The label font could not be loaded.");
        font = parse(await response.arrayBuffer());
        fonts.set(name, font);
      }
    }
    if (id === latest)
      self.postMessage({ id, mesh: build(params, project.mode, font) });
  } catch (e) {
    self.postMessage({
      id,
      error: e instanceof Error ? e.message : "The preview could not be built.",
    });
  }
};
