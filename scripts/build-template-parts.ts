// Run with bun scripts/build-template-parts.ts after changing accessory fits.
// Gridform sketches produce one connected body. Keep removable parts separate.
import init, { type Manifold } from "manifold-3d";
import { strToU8, zipSync } from "fflate";
import { binarySTL } from "../src/export";

const api = await init();
api.setup();
const { Manifold: M, CrossSection } = api;

function plate(w: number, d: number, h: number, r = 0) {
  const section = CrossSection.square([w - 2*r, d - 2*r], true);
  return (r ? section.offset(r, "Round", 2, 48) : section).extrude(h);
}
function round(d: number, h: number) {
  return M.cylinder(h, d/2, d/2, 96);
}
function tray(w: number, d: number, h: number, r: number) {
  return plate(w,d,h,r).subtract(plate(w-4,d-4,h,r-2).translate(0,0,2));
}
function cup(d: number, h: number, thickness = 2) {
  return round(d,h).subtract(round(d-2*thickness,h).translate(0,0,thickness));
}
function collar(d: number, bore: number, h: number) {
  return round(d,h).subtract(round(bore,h+2).translate(0,0,-1));
}
function row(count: number, pitch: number, tool: Manifold, y = 0) {
  return M.union(Array.from({ length: count }, (_, i) =>
    tool.translate((i - (count-1)/2)*pitch,y,-1)));
}
function axle(length: number, width: number) {
  // A flat on the underside lets the axle print horizontally.
  const shaft = round(width,length).rotate(0,90,0).translate(-length/2,0,width/2-2);
  return shaft.intersect(plate(length+2,width+2,width));
}

async function pack(number: number, instructions: string, parts: Record<string, Manifold>) {
  const pattern = "src/models/*/" + String(number).padStart(3,"0") + "-*.json";
  const [path] = new Bun.Glob(pattern).scanSync(".");
  const { name } = await Bun.file(path).json();
  const files: Record<string,Uint8Array> = {
    "Readme.txt": strToU8(name + "\n\n" + instructions +
      "\n\nPrint separately from the Gridform body. Dimensions are in mm and match the original template only. Check fit before printing duplicates.\n"),
  };
  for (const [part, solid] of Object.entries(parts)) {
    if (solid.status() !== "NoError" || solid.volume() <= 0 || solid.decompose().length !== 1)
      throw Error("Invalid part " + part);
    const mesh = solid.getMesh();
    const stl = binarySTL({ vertices: Array.from(mesh.vertProperties), triangles: Array.from(mesh.triVerts) });
    files[part+".stl"] = new Uint8Array(stl);
  }
  await Bun.write(path.replace(/\.json$/, ".zip"), zipSync(files, { mtime: new Date(2026,11,15) }));
  console.log(number, name, Object.keys(parts).join(", "));
}

await pack(7, "Set the lid on the ledge above a travel tissue pack. Pull tissues through the slot.", {
  lid: plate(119,74,2.6,7).subtract(plate(81,22,6,10).translate(0,0,-1)),
});
await pack(8, "Drop the removable liner into the stand. Lift it by the exposed rim to empty it.", {
  liner: cup(92,106),
});
await pack(17, "Print two flags. Seat one in the center of each battery bank to separate charged and used cells.", {
  flag: plate(71,29,1.7,2),
});
await pack(25, "Stand the follower in the pair of left and right guides nearest the cards.", {
  follower: plate(161,66,3,3),
});
await pack(29, "Place the cup in the large socket. Empty it through the front cutout. Rest a handheld sharpener over the cup during use.", {
  cup: tray(47,70,43,6),
});
await pack(31, "Print up to eight dividers. Stand them on the long edge between matching pairs of ribs. The 246 mm length may need a diagonal orientation.", {
  divider: plate(246,36,3,2),
});
await pack(38, "Print up to six fins. Slide them vertically between matching pairs of ribs.", {
  fin: plate(204,93,3,3),
});
await pack(41, "Print up to six dividers. Place them upright between pairs of ribs to adjust packet capacity.", {
  divider: plate(78,56,3,2),
});
await pack(48, "Print two drip cups. Each takes a bottle up to 67 mm in diameter.", {
  liner: cup(71.6,37),
});
await pack(49, "Place the removable grounds tray to the left of the handle saddle.", {
  dish: tray(126,72,16,6),
});
await pack(51, "Insert the drip tray, then seat the brush plate on the upper ledge. Lift the plate to empty and clean the tray.", {
  tray: tray(108,64,16,8),
  plate: plate(118,74,3.5,9).subtract(row(4,27,plate(20,35,6,9))),
});
await pack(53, "Fit the shallow cover upside down over the top of the bin. Reach through the front to remove swabs.", {
  cover: tray(131,89,12,7),
});
await pack(58, "Place the perforated guide on the ledge with the large openings toward the back.", {
  guide: plate(119,74,2.5,7).subtract(row(4,28,round(23,5),17)).subtract(row(7,16,round(14,5),-17)),
});
await pack(61, "Lay the rack on the upper ledge. Use the finger cutouts to lift it and empty the drip basin.", {
  rack: plate(118,75,4.4,8).subtract(row(10,10,plate(5,55,7,2))),
});
await pack(64, "Thread the axle through the roll and lower it into the end slots. A 240 mm long, 12 mm diameter dowel also fits.", {
  axle: axle(240,12),
});
await pack(67, "Choose collars to fit the outside diameter of the nozzles. Print three in total.", {
  "32-mm": collar(48,33,44), "35-mm": collar(48,36,44), "40-mm": collar(48,41,44),
});
await pack(83, "Print six button cups. Lift each cup out at the side cutouts.", {
  cup: tray(36,36,32,6),
});
await pack(87, "Set the drip tray between the two combs.", {
  tray: tray(72,73,11,5),
});
await pack(89, "Thread the rolls onto the spindle and seat the ends in the slots. Line up the tape ends with the front openings.", {
  spindle: axle(155,11),
});
await pack(90, "Print three inserts in the desired sizes. The solid bottoms catch drips.", {
  "16-mm": cup(34,37,8.5), "20-mm": cup(34,37,6.5), "25-mm": cup(34,37,4),
});
await pack(92, "Print up to six lift-out token cups.", {
  cup: tray(50,55,29,8),
});
const sieve = tray(200,158,38,12);
await pack(96, "Seat the sieve on the ledge with its open side up. Shake gently to sort pieces through the 13 mm openings.", {
  sieve: sieve.subtract(M.union(Array.from({length: 8}, (_,j) =>
    row(10,18,plate(13,13,5,1.5), (j-3.5)*18)))),
});
let carousel = cup(116,65).add(round(17,34));
for (let i=0; i<3; i++)
  carousel = carousel.add(plate(114,2,i ? 61 : 64).rotate(0,0,i*60));
// Raise the floor of one sector for short crayons.
const shortSection = new CrossSection([[0,0],[80,0],[40,69.282]]).extrude(31);
carousel = carousel.add(shortSection.intersect(round(114,31)));
carousel = carousel.subtract(round(11,70).translate(0,0,-1));
await pack(98, "Lower the cup over the center pin. Check free rotation before filling the six sections.", {
  carousel,
});

for (const [id, width, height, thickness, quantity] of [
  [237, 90, 25, 1, 1],
  [238, 86, 32, 1.5, 1],
  [239, 52, 29, 1, 1],
  [240, 80, 24, 1, 2],
]) {
  const size = [width, height, thickness].join(" × ");
  await pack(id, `Print or cut ${quantity} panel(s) at ${size} mm. For a clear window use transparent sheet stock. Slide each panel into the wall guides from above.`, {
    panel: plate(width, height, thickness),
  });
}
await pack(247, "Print up to six dividers. Stand them on the 120 mm edge between matching guide ribs.", {
  divider: plate(120, 39, 3, 2),
});
