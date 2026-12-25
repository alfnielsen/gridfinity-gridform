import { meshStock, placedMesh } from "./importedMesh";
import { defaultInsertAngle, hasLabelText } from "./removableLabel";
import { getOC, makeCompound, type Shape3D } from "replicad";
import { buildInsert, buildInserts, buildModel, meshOptions, printBodies, type BodyOperation } from "./geometry";
import { cross, titles, type ModelMesh, type Project, type Vec } from "./model";
import { threeMF } from "./threeMF";

export type ExportFormat = "sc" | "step" | "stl" | "3mf";

// Print a flat face against the bed. Raised letters need the constant
// cross-section at the end of the insert as their build surface instead.
export function insertOnBed(solid: Shape3D, project: Project) {
  const { lettering: text, labelAngle = defaultInsertAngle, labelStyle } = project.presets[project.mode];
  const upright = text?.style === "raised" && hasLabelText(project.presets[project.mode]);
  const clip = labelStyle === "clip";
  const axis: Vec = upright && !clip ? [0, 1, 0] : [1, 0, 0];
  const degrees = upright ? 90 : clip ? 180 : 180 - labelAngle;
  const [lo, hi] = solid.clone().rotate(degrees, [0, 0, 0], axis).boundingBox.bounds;
  const shift: Vec = [-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]];
  return (shape: Shape3D) => shape.clone().rotate(degrees, [0, 0, 0], axis).translate(shift);
}

export function exportModel(project: Project, format: Exclude<ExportFormat, "sc">, insertOnly = false) {
  const stock = meshStock(project.stock);
  if (stock) {
    if (format === "step") throw Error("STEP export requires a CAD solid.");
    const mesh = placedMesh(stock);
    return format === "stl" ? binarySTL(mesh)
      : threeMF("Imported part", [{ name: "Imported part", color: stock.color, ...mesh }]).buffer;
  }
  const name = insertOnly ? "Label insert" : titles[project.mode];
  if (insertOnly && format !== "step") {
    const plates = buildInserts(project, format === "3mf");
    if (!plates.length) throw Error("No removable label is active.");
    // Place each insert on the bed separately, including upright raised
    // labels that would otherwise be stacked after rotating the assembly.
    let cursor = 0;
    const laidOut = plates.map(({ shape, parts }) => {
      const orient = insertOnBed(shape, project);
      const solid = orient(shape);
      const [lo, hi] = solid.boundingBox.bounds;
      const x = plates.length === 1 ? 0 : cursor - lo[0];
      cursor += hi[0] - lo[0] + 3;
      return { solid: solid.translate([x, 0, 0]), parts: parts.map(part => ({
        name: part.name, color: part.color, ...orient(part.shape).translate([x, 0, 0]).mesh(meshOptions),
      })) };
    });
    if (format === "3mf") return threeMF(name, laidOut.flatMap(item => item.parts)).buffer;
    const solids = laidOut.map(item => item.solid);
    return binarySTL((solids.length === 1 ? solids[0] : makeCompound(solids)).mesh(meshOptions));
  }
  const operations: BodyOperation[] = [];
  const solid = insertOnly ? buildInsert(project) : buildModel(project, undefined, format === "3mf" ? operations : undefined);
  if (!solid) throw Error("No removable label is active.");
  if (format === "step") return writeSTEP(solid, name);
  if (format === "stl") return binarySTL(solid.mesh(meshOptions));
  return threeMF(
    name,
    printBodies(solid, name, operations).map(part => ({
      name: part.name, color: part.color, ...part.shape.mesh(meshOptions),
    })),
  ).buffer;
}

// Replicad's blobSTEP fixes the schema to AP242, whose header SolidCraft
// warns about. Use OpenCascade directly to write a named AP214 solid.
function writeSTEP(solid: Shape3D, name: string) {
  const oc = getOC();
  const writer = new oc.STEPControl_Writer_1();
  const progress = new oc.Message_ProgressRange_1();
  const path = "/gridform.step";
  try {
    oc.Interface_Static.SetCVal("write.step.schema", "AP214IS");
    oc.Interface_Static.SetCVal("write.step.unit", "MM");
    oc.Interface_Static.SetCVal("write.step.product.name", "Gridform " + name);
    writer.Model(true).delete();
    const mode = oc.STEPControl_StepModelType.STEPControl_AsIs as Parameters<typeof writer.Transfer>[1];
    const done = oc.IFSelect_ReturnStatus.IFSelect_RetDone;
    if (writer.Transfer(solid.wrapped, mode, true, progress) !== done || writer.Write(path) !== done)
      throw Error("OpenCascade could not write the STEP file.");
    const file = oc.FS.readFile(path);
    oc.FS.unlink(path);
    return file.buffer;
  } finally {
    progress.delete();
    writer.delete();
  }
}

export function binarySTL(mesh: Pick<ModelMesh, "triangles" | "vertices">) {
  const count = mesh.triangles.length / 3,
    buffer = new ArrayBuffer(84 + count * 50),
    view = new DataView(buffer);
  new Uint8Array(buffer).set(
    new TextEncoder().encode("Gridform | Gridfinity | millimetres"),
  );
  view.setUint32(80, count, true);
  for (let i = 0; i < count; i++) {
    const points = mesh.triangles
      .slice(i * 3, i * 3 + 3)
      .map((n) => mesh.vertices.slice(n * 3, n * 3 + 3) as Vec);
    const [a, b, c] = points,
      normal = cross(
        b.map((v, j) => v - a[j]) as Vec,
        c.map((v, j) => v - a[j]) as Vec,
      );
    const length = Math.hypot(...normal) || 1;
    const values = [...normal.map((v) => v / length), ...a, ...b, ...c];
    values.forEach((v, j) => view.setFloat32(84 + i * 50 + j * 4, v, true));
  }
  return buffer;
}
