import { Figure, arrow, dot, guide, mark, mint, pair, plan, roundPart, teal, text, type Guide } from "./diagram";

function extrusion(height: number) {
  return (
    <>
      <path d="M5 51H139V81H5Z" />
      {mark(`M40 51v-${height}h64v${height}Z`, mint)}
      {guide("M25 51H119")}
      {arrow(72, 51, height, -90)}
    </>
  );
}

const fillet = (
  <>
    <path d="M18 10H94A30 30 0 0 1 124 40V78H18Z" />
    {guide("M94 10H124V40")}
    {mark("M94 10A30 30 0 0 1 124 40")}
    {dot(94, 40)}
    {arrow(94, 40, 30, -45, true)}
  </>
);
const chamfer = (
  <>
    <path d="M18 10H94L124 40V78H18Z" />
    {guide("M94 10H124V40")}
    {mark("M94 10L124 40")}
    {arrow(94, 5, 30)}
  </>
);

const row = (
  <>
    {[18, 54, 90, 126].map((x) => (
      <circle key={x} cx={x} cy="43" r="13" fill={x === 18 ? "#ffe1c9" : mint} stroke={x === 18 ? "#953e18" : teal} />
    ))}
  </>
);
const circle = (
  <>
    {guide("M29 43H115 M72 6V80")}
    {dot(72, 43)}
    {[0, 60, 120, 180, 240, 300].map((a) => (
      <circle
        key={a}
        transform={`rotate(${a} 72 43)`}
        cx="103"
        cy="43"
        r="9"
        fill={a ? mint : "#ffe1c9"}
        stroke={a ? teal : "#953e18"}
      />
    ))}
  </>
);
const mirror = (
  <>
    <path d="M17 65V20H32V50H55V65Z" />
    {guide("M72 4V84")}
    {mark("M127 65V20H112V50H89V65Z", mint)}
  </>
);
const spacing = (
  <Figure>
    {row}
    {guide("M18 43V12M54 43V12")}
    {arrow(18, 16, 36)}
  </Figure>
);
const tray = <path d="M12 12H28V60H116V12H132V76H12Z" />;
const hub = <path d="M12 8H20V70H49V27H65V78H79V27H95V70H124V8H132V78H12Z" />;

export const solidHelp = {
  operation: [
    "Operation",
    "Pocket cut removes material. Extrude adds it. When drawing a new sketch, Sketch only saves the outline for later.",
    pair(
      "Pocket cut",
      <>
        <path d="M5 28H40V60H104V28H139V81H5Z" />
        {guide("M40 28H104")}
        {arrow(72, 28, 32, 90, true)}
      </>,
      "Extrude",
      extrusion(32),
    ),
  ],
  startingShape: [
    "Starting shape",
    "Choose the base for a new part. A plate starts solid, while a tray has walls and a floor. Edit the new part’s dimensions in its timeline.",
    pair("Plate", <path d="M12 60H132V76H12Z" />, "Tray", tray),
  ],
  sourceSketch: [
    "Source sketch",
    "Choose an earlier closed profile. Its outline sets the shape of the feature, and editing that sketch updates the result.",
    pair(
      "Sketch",
      <>
        {guide("M6 44H138M72 5V83")}
        {mark("M28 15H76V43H116V73H28Z", mint)}
      </>,
      "Extrusion",
      <>
        <path d="M28 54L93 65L117 50V65L93 80L28 69Z M67 39L84 29V44L67 54Z" />
        {mark("M28 54L56 24L84 29L67 43L117 50L93 65Z", mint)}
      </>,
    ),
  ],
  extrude: [
    "Depth",
    "Depth measures how far the shape extends outward from the sketch plane.",
    pair("3 mm", extrusion(15), "8 mm", extrusion(40)),
  ],
  finish: [
    "Edge finish",
    "A fillet rounds the selected edge. A chamfer replaces it with a flat bevel.",
    pair("Fillet", fillet, "Chamfer", chamfer),
  ],
  fillet: [
    "Radius",
    "The radius runs from the center of the round to its surface. A larger radius blends farther into both faces.",
    <Figure>{fillet}</Figure>,
  ],
  chamfer: [
    "Distance",
    "Measure back from the original corner along each face. Increasing the distance widens the bevel.",
    <Figure>{chamfer}</Figure>,
  ],
  chain: [
    "Chain",
    "Off selects one edge. Tangent follows smooth joins until a sharp corner. Loop follows a boundary of the picked face.",
    pair(
      "Tangent",
      <>
        <path d="M12 72V17H108Q132 17 132 41V72Z" />
        {mark("M12 17H108Q132 17 132 41V72")}
      </>,
      "Loop",
      mark("M12 72V17H108Q132 17 132 41V72Z", "#ffe1c9"),
    ),
  ],
  distance: [
    "Signed distance",
    "A positive distance pulls the face outward. A negative distance pushes it into the part.",
    pair(
      "−5 mm",
      <>
        <path d="M12 50H132V77H12Z" />
        {guide("M12 20H132")}
        {arrow(72, 20, 30, 90, true)}
      </>,
      "+5 mm",
      <>
        <path d="M12 20H132V77H12Z" />
        {guide("M12 50H132")}
        {arrow(72, 50, 30, -90, true)}
      </>,
    ),
  ],
  increment: [
    "Drag increment",
    "Free lets the face move continuously. Choose a step to snap the distance to multiples of that value as you drag.",
    <Figure>
      {guide("M12 50H132")}
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i}>
          {dot(12 + i * 30, 50)}
          {text(12 + i * 30, 65, String(i * 7))}
        </g>
      ))}
      {arrow(42, 34, 30)}
      {text(57, 24, "7 mm")}
    </Figure>,
  ],
  snapFaces: [
    "Snap to parallel faces",
    "While dragging, align the moving face with another parallel face. Hold Shift to bypass snapping.",
    <Figure>
      <path d="M12 78V20H54V65H82V48H132V78Z" />
      {guide("M54 20H139")}
      {mark("M82 20H132V48H82Z", mint)}
      {arrow(107, 48, 28, -90, true)}
    </Figure>,
  ],
  sourceFeature: [
    "Source feature",
    "Choose the earlier operation shown in orange. Its linked copies in green follow later edits to the source.",
    <Figure>{row}</Figure>,
  ],
  layout: [
    "Pattern type",
    "Linear repeats in a straight line. Circular rotates around an axis. Mirror reflects across a plane.",
    pair("Linear", row, "Circular", circle),
  ],
  normal: [
    "Plane normal",
    "Choose the axis perpendicular to the mirror plane. An X normal reflects left to right across a plane parallel to YZ.",
    <Figure>
      {mirror}
      {arrow(72, 12, 30, 0, true)}
      {text(112, 15, "X")}
    </Figure>,
  ],
  plane: [
    "Mirror plane",
    "Set the coordinate of the dashed mirror plane along its normal. Each copy sits as far from the plane as its source.",
    <Figure>
      {mirror}
      {arrow(55, 43, 17)}
      {arrow(72, 43, 17)}
    </Figure>,
  ],
  axis: [
    "Direction",
    "Choose the axis along which the copies repeat. Negative spacing reverses the direction.",
    <Figure>
      {row}
      {arrow(18, 18, 108, 0, true)}
    </Figure>,
  ],
  rotationAxis: [
    "Rotation axis",
    "Look along the chosen axis to see the copies arranged around the green center point. Z gives a circle in the XY plane.",
    <Figure>
      {circle}
      {text(72, 38, "Z")}
    </Figure>,
  ],
  center: [
    "Rotation center",
    "Move the center of the pattern along this axis. Moving it farther from the source increases the radius.",
    <Figure>
      {circle}
      {arrow(72, 43, 31)}
    </Figure>,
  ],
  count: [
    "Count",
    "Count includes the original. A count of four makes three linked copies.",
    <Figure>
      {row}
      {[1, 2, 3, 4].map((i) => (
        <g key={i}>{text(36 * i - 18, 69, String(i))}</g>
      ))}
    </Figure>,
  ],
  spacing: [
    "Spacing",
    "Set the distance between corresponding points on neighboring copies. The arrow shows one step.",
    spacing,
  ],
  sweep: [
    "Sweep",
    "Set the total angle from the first instance to the last. A full turn spaces the copies evenly around the circle. Negative values reverse the sweep.",
    pair(
      "180°",
      <>
        {guide("M29 50H115")}
        {mark("M32 50A40 40 0 0 1 112 50")}
        {dot(32, 50, 6)}
        {dot(72, 10, 6)}
        {dot(112, 50, 6)}
      </>,
      "360°",
      circle,
    ),
  ],
  probes: [
    "Measure",
    "Select two faces or edges. The markers show the picked points, and the shortest gap can be smaller than the distance between them.",
    <Figure>
      <path d="M17 16H51V72H17Z M93 16H127V72H93Z" />
      {dot(51, 26)}
      {dot(93, 56)}
      {guide("M51 26L93 56")}
      {arrow(51, 66, 42)}
    </Figure>,
  ],
  sectionAxis: [
    "Section axis",
    "Choose the direction the slice travels. Z cuts horizontally. X and Y make vertical slices.",
    pair(
      "Z",
      <>
        {tray}
        {mark("M5 38H139")}
      </>,
      "X",
      <>
        {tray}
        {mark("M72 4V84")}
      </>,
    ),
  ],
  section: [
    "Section plane",
    "Choose an axis and move the slice along it to inspect the interior. The exported part stays whole.",
    <Figure>
      {tray}
      {mark("M5 37H139")}
      {arrow(72, 76, 39, -90)}
    </Figure>,
  ],
  parameters: [
    "Parameters",
    "Name a value, then reference it in a formula. Link the result to a dimension to update it whenever the value changes.",
    <Figure>
      {text(72, 14, "gap = 2 mm")}
      {text(72, 30, "pitch = 42 − gap")}
      {dot(32, 51, 4)}
      {dot(112, 51, 4)}
      {arrow(32, 51, 80)}
      {text(72, 69, "40 mm")}
    </Figure>,
  ],
  width: ["Width", "Overall width from left to right, seen from above.", plan(arrow(17, 44, 110))],
  stockDepth: ["Depth", "Overall depth from front to back, seen from above.", plan(arrow(72, 76, 64, -90))],
  height: [
    "Height",
    "Overall height measured up from the base.",
    <Figure>
      {tray}
      {arrow(72, 76, 64, -90)}
    </Figure>,
  ],
  radius: [
    "Corner radius",
    "Round the outside corners in plan view. Zero keeps them square.",
    <Figure>{fillet}</Figure>,
  ],
  diameter: [
    "Diameter",
    "Measure across the outside of the circular profile through its center.",
    roundPart(
      <>
        {dot(72, 44)}
        {arrow(38, 44, 68)}
      </>,
    ),
  ],
  length: [
    "Length",
    "The distance from one end of the shaft to the other.",
    <Figure>
      <rect x="10" y="28" width="124" height="32" />
      {arrow(10, 18, 124)}
    </Figure>,
  ],
  wall: [
    "Wall & floor",
    "The same thickness sets the side walls and the base below the cavity.",
    <Figure>
      {tray}
      {arrow(12, 35, 16)}
      {arrow(72, 60, 16, 90)}
    </Figure>,
  ],
  flat: [
    "Flat depth",
    "Remove material from the underside of the shaft. Zero leaves a round shaft.",
    <Figure>
      <path d="M48 68A34 34 0 1 1 96 68Z" />
      {guide("M48 68Q72 88 96 68")}
      {arrow(72, 68, 10, 90)}
    </Figure>,
  ],
  bore: [
    "Bore diameter",
    "Width of the central through hole, measured through its center.",
    roundPart(
      <>
        <circle cx="72" cy="44" r="17" fill="white" />
        {arrow(55, 44, 34)}
      </>,
    ),
  ],
  hub: [
    "Hub diameter",
    "Outside width of the raised sleeve around the center hole.",
    <Figure>
      {hub}
      {arrow(49, 17, 46)}
    </Figure>,
  ],
  hubHeight: [
    "Hub height",
    "Height of the center sleeve from the base.",
    <Figure>
      {hub}
      {arrow(105, 78, 51, -90)}
    </Figure>,
  ],
  shelf: [
    "Shelf height",
    "Height of the raised section of the carousel, measured from the base.",
    <Figure>
      {hub}
      {mark("M20 70V45H49V70Z", mint)}
      {arrow(34, 78, 33, -90)}
    </Figure>,
  ],
  openingDiameter: [
    "Hole diameter",
    "Width of one circular opening, measured through the center.",
    plan(
      <>
        <circle cx="72" cy="44" r="23" fill="white" />
        {arrow(49, 44, 46)}
      </>,
    ),
  ],
  slotWidth: [
    "Slot width",
    "Width of one opening from left to right.",
    plan(
      <>
        <rect x="39" y="28" width="66" height="32" fill="white" rx="8" />
        {arrow(39, 44, 66)}
      </>,
    ),
  ],
  slotDepth: [
    "Slot depth",
    "Size of one opening from front to back.",
    plan(
      <>
        <rect x="39" y="28" width="66" height="32" fill="white" rx="8" />
        {arrow(72, 28, 32, 90)}
      </>,
    ),
  ],
  slotRadius: [
    "Slot radius",
    "Round the inside corners of each opening.",
    plan(
      <>
        <rect x="39" y="26" width="66" height="36" fill="white" rx="15" />
        {arrow(90, 41, 15, -45, true)}
        {dot(90, 41)}
      </>,
    ),
  ],
  columnPitch: ["Column pitch", "Distance between the centers of neighboring columns.", spacing],
  rowPitch: [
    "Row pitch",
    "Distance between the centers of neighboring rows.",
    plan(
      <>
        {[30, 58].map((y) => (
          <g key={y}>
            {[39, 72, 105].map((x) => (
              <circle key={x} cx={x} cy={y} r="9" fill="white" />
            ))}
          </g>
        ))}
        {arrow(72, 30, 28, 90)}
      </>,
    ),
  ],
  openingY: [
    "Y offset",
    "Move the whole group of openings along Y from the center of the part.",
    plan(
      <>
        {guide("M17 44H127")}
        {arrow(72, 44, 18, -90, true)}
        {dot(39, 26, 7)}
        {dot(105, 26, 7)}
      </>,
    ),
  ],
} satisfies Record<string, Guide>;
