import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PocketFields } from "../src/PocketFields";
import { numberField } from "../src/numberField";
import type { PocketSettings } from "../src/model";

function fields(value: PocketSettings, operation: "cut" | "extrude" = "cut") {
  return renderToStaticMarkup(
    <PocketFields operation={operation} value={value} onChange={() => {}}>
      {numberField("Depth (mm)", 8, () => {})}
    </PocketFields>,
  );
}

test("Pocket help follows the visible settings", () => {
  const help = (pocket: PocketSettings) =>
    [...fields(pocket).matchAll(/aria-label="([^"]+) help"/g)].map(match => match[1]);
  expect(help({})).toEqual(["Depth", "Floor angle", "Cut angle"]);
  expect(help({ floorAngle: -15, cutAngle: 55 })).toEqual([
    "Depth", "Floor angle", "Floor direction", "Cut angle", "Cut direction", "Clear above floor",
  ]);
});

test("Switching to Extrude keeps depth without pocket help", () => {
  const markup = fields({ floorAngle: 20, cutAngle: 60 }, "extrude");
  expect(markup).toContain("Depth (mm)");
  expect(markup).not.toContain("<button");
  expect(markup).not.toContain("Cut angle");
});
