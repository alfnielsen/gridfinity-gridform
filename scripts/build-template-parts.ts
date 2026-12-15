// Rebuild the Library's original accessory downloads from the editable bodies.
import init from "replicad-opencascadejs/src/replicad_with_exceptions.js";
import { iterTopo, loadFont, measureVolume, setOC } from "replicad";
import { strToU8, zipSync } from "fflate";
import { binarySTL } from "../src/export";
import { buildModel, meshOptions } from "../src/geometry";
import { parseModel } from "../src/importModel";
import { labelFonts } from "../src/model";
import { evaluateTable } from "../src/modelParameters";

const wasm = import.meta.resolve("replicad-opencascadejs/src/replicad_with_exceptions.wasm");
setOC(await init({ wasmBinary: await Bun.file(new URL(wasm)).arrayBuffer() }));
for (const name of labelFonts) {
  const family = name.startsWith("Barlow") ? "barlow" : "ibm-plex-mono";
  const weight = name.endsWith("Bold") ? 700 : 400;
  const url = import.meta.resolve(`@fontsource/${family}/files/${family}-latin-${weight}-normal.woff`);
  await loadFont(await Bun.file(new URL(url)).arrayBuffer(), name);
}

for (const path of new Bun.Glob("src/models/*/*.json").scanSync(".")) {
  const { name, project } = parseModel(await Bun.file(path).text());
  if (!project.parts?.length) continue;
  const files: Record<string, Uint8Array> = {
    "Readme.txt": strToU8([name, project.partNotes,
      "Print separately from the Gridform body. Dimensions are in mm and match the original template only. Check fit before printing duplicates.\n",
    ].filter(Boolean).join("\n\n")),
  };
  for (const { id, body } of project.parts) {
    if (!/^[\w-]+$/.test(id)) throw Error("Invalid accessory filename in " + path);
    const rows = body.parameters?.[body.mode];
    const solid = buildModel(rows?.length ? evaluateTable(body, rows).doc : body);
    if (measureVolume(solid) <= 0 || [...iterTopo(solid.wrapped, "solid")].length !== 1)
      throw Error("Invalid part " + id + " in " + path);
    files[id + ".stl"] = new Uint8Array(binarySTL(solid.mesh(meshOptions)));
  }
  await Bun.write(path.replace(/\.json$/, ".zip"), zipSync(files, { mtime: new Date(2026, 11, 15) }));
  console.log(name, project.parts.map(p => p.name).join(", "));
}
