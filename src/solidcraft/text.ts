import { getFont } from "replicad";
import { defaultFont, type LabelFont, type Pt, type TextAlignment } from "../model";
import type { Design, Profile } from "./design";

// SolidCraft regenerates the linked outlines from a text parameter. Its
// portable typeface uses capital height, whereas Gridform uses em size.
export function textLink(
  design: Design,
  profile: Profile,
  text: string,
  at: Pt,
  size: number,
  font: LabelFont | undefined,
  align: TextAlignment = "left",
  exprs?: { x: string; y: string; size: string },
) {
  const cap = getFont(font ?? defaultFont)
    .getPath("H", 0, 0, 1)
    .getBoundingBox();
  const scale = cap.y2 - cap.y1;
  const x = exprs?.x ?? design.parameter("TextX", at[0]);
  const y = exprs?.y ?? design.parameter("TextY", at[1]);
  const em = exprs?.size ?? design.parameter("FontSize", size);
  profile.links.push({
    id: profile.next("j"),
    kind: "text",
    source: {
      type: "text",
      at,
      angle: 0,
      height: size * scale,
      text,
      style: { align },
      exprs: { text: design.textParameter("Lettering", text), x, y, height: em + " * " + scale },
    },
  });
}
