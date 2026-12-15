import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PocketFields } from "../src/PocketFields";
import type { PocketSettings } from "../src/model";

function fields(value: PocketSettings, operation: "cut" | "extrude" = "cut") {
  return renderToStaticMarkup(
    <PocketFields operation={operation} value={value} onChange={() => {}}
      depth={8} maxDepth={500} onDepth={() => {}} />,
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

test("Extrude shows only its outward depth guide", () => {
  const markup = fields({ floorAngle: 20, cutAngle: 60 }, "extrude");
  expect(markup).toContain("Depth (mm)");
  expect(markup).toContain('aria-label="Depth help"');
  expect(markup.match(/<button/g)).toHaveLength(1);
  expect(markup).not.toContain("Cut angle");
});
