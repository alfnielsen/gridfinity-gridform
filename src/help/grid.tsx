import { Figure, arrow, dot, guide, mark, mint, pair, plan, roundPart, teal, text, type Guide } from "./diagram";

function cells(selected: number[]) {
  return Array.from({ length: 6 }, (_, i) => (
    <rect
      key={i}
      x={21 + (i % 3) * 35}
      y={10 + Math.floor(i / 3) * 35}
      width="32"
      height="32"
      rx="4"
      fill={selected.includes(i) ? mint : "white"}
      stroke={selected.includes(i) ? teal : "#953e18"}
    />
  ));
}
const floor = <path d="M10 15H27L35 48H109L117 15H134V75H10Z" />;
const slab = mark("M10 48H134V75H10Z", mint);
const floorColor = (
  <Figure>
    {floor}
    {slab}
  </Figure>
);
const rail = <rect x="10" y="12" width="124" height="64" rx="4" />;
const corner = mark("M10 42V12H52V22H20V42Z", mint);
const border = <path d="M8 10H24V58H120V10H136V78H8Z" />;
const magnets = (
  <>
    {[47, 97].map((x) => (
      <g key={x}>
        <circle cx={x} cy="20" r="7" stroke={teal} fill="white" />
        <circle cx={x} cy="68" r="7" stroke={teal} fill="white" />
      </g>
    ))}
  </>
);
const socket = <rect x="32" y="4" width="80" height="80" rx="8" />;
const bore = <path d="M9 15H36V42H59V75H9Z M135 15H108V42H85V75H135Z" />;
const sink = <path d="M9 15H32L59 42V75H9Z M135 15H112L85 42V75H135Z" />;
const pad = <path d="M10 12H134V76H104V43H40V76H10Z" />;
const printed = (
  <>
    <path d="M10 12H134V43H10Z" />
    {mark("M40 43H104V76H40Z", mint)}
  </>
);
const grip = (
  <path fillRule="evenodd" d="M12 78V31Q12 8 35 8H109Q132 8 132 31V78Z M28 59V35Q28 24 39 24H105Q116 24 116 35V59Z" />
);
const tee = <path d="M25 10H119A11 11 0 0 1 119 32H83V78H61V32H25A11 11 0 0 1 25 10Z" />;
const vee = <path fillRule="evenodd" d="M10 8H134L80 62V80H64V62Z M42 21H102L72 50Z" />;
const ring = (
  <>
    <circle cx="72" cy="38" r="32" />
    <circle cx="72" cy="38" r="17" fill="white" />
  </>
);
const bend = <path d="M33 78V51A40 40 0 0 1 73 11H116V26H73A25 25 0 0 0 48 51V78Z" />;
const tab = (
  <>
    <path d="M37 78V11H53V78Z" />
    {mark("M53 11H115V27H53Z", mint)}
  </>
);
const hooks = (
  <path
    fill="none"
    strokeWidth="10"
    strokeLinecap="round"
    d="M72 80V64L28 36A15 15 0 1 1 51 24 M72 64L116 36A15 15 0 1 0 93 24"
  />
);
const windowRadius = (
  <Figure>
    {grip}
    {mark("M28 35Q28 24 39 24")}
    {arrow(39, 35, 11, -135, true)}
  </Figure>
);
const corners = (
  <>
    {rail}
    {corner}
    {guide("M20 22H125V66H20Z")}
  </>
);
const upperHolder = (
  <>
    {rail}
    {guide("M17 19H127V69H17Z")}
    {mark("M10 54V12H52V23L39 36H37Q34 36 34 39V41L21 54Z", mint)}
    {mark("M10 54V12H52V20H25Q18 20 18 27V54Z", "white")}
  </>
);
const offsetSide = (vertical: boolean) => (
  <Figure>
    {socket}
    {guide("M32 44H112M72 4V84")}
    {dot(vertical ? 72 : 94, vertical ? 22 : 44, 6)}
    {arrow(72, 44, 22, vertical ? -90 : 0, true)}
  </Figure>
);

export const gridHelp = {
  minimalFilament: [
    "Minimal filament",
    "The curved diamonds follow the socket corners at each layer and continue through any floor. Outer offsets switch to edge-only fill until you turn this off.",
    <Figure>
      <rect x="32" y="4" width="80" height="80" rx="5" />
      {[34, 74].map(x => [6, 46].map(y => (
        <rect key={x + "-" + y} x={x} y={y} width="36" height="36" rx="10" fill="white" />
      )))}
      <path d="M72 32Q72 44 84 44Q72 44 72 56Q72 44 60 44Q72 44 72 32Z" fill="white" stroke={teal} />
      {arrow(8, 44, 21, 0, true)}
      {arrow(136, 44, 21, 180, true)}
    </Figure>,
  ],
  railThickness: [
    "Wall thickness",
    "Set the thickness per cell side from 0.4 to 1.6 mm. The default is 0.8 mm. Two cells share a straight rail, so that rail is twice as thick.",
    <Figure>
      <rect x="8" y="12" width="128" height="64" rx="8" />
      {[16, 80].map(x => <rect key={x} x={x} y="20" width="48" height="48" rx="10" fill="white" />)}
      {mark("M64 28H72V60H64Z", mint)}
      {guide("M72 4V84")}
      {arrow(36, 44, 28, 0, true)}
      {arrow(100, 44, 28, 180, true)}
    </Figure>,
  ],
  columns: [
    "Columns",
    "Count cells across the grid from left to right. Each column adds 42 mm of pitch.",
    <Figure>
      {cells([0, 3])}
      {arrow(21, 26, 32)}
    </Figure>,
  ],
  rows: [
    "Rows",
    "Count cells from front to back. Each row adds 42 mm of pitch.",
    <Figure>
      {cells([3, 4, 5])}
      {arrow(72, 45, 32, 90)}
    </Figure>,
  ],
  openingColumns: ["Columns", "Number of openings across each row.", <Figure>{cells([0, 1, 2])}</Figure>],
  openingRows: ["Rows", "Number of parallel rows of openings.", <Figure>{cells([0, 3])}</Figure>],
  units: [
    "Height units",
    "Each unit adds 7 mm to the nominal box height. The stackable lip can extend above it.",
    <Figure>
      {border}
      {guide("M8 27H136 M8 44H136 M8 61H136")}
      {arrow(72, 10, 17, 90)}
      {text(96, 21, "7 mm")}
    </Figure>,
  ],
  offsets: [
    "Side offsets",
    "Extend the outside border without moving the sockets. Link the sides to use one offset on all four edges.",
    <Figure>
      {rail}
      {guide("M30 22H114V66H30Z")}
      {arrow(10, 44, 20)}
      {arrow(114, 44, 20)}
      {arrow(72, 12, 10, 90)}
      {arrow(72, 66, 10, 90)}
    </Figure>,
  ],
  fill: [
    "Offset fill",
    "Fill the extra space with material or leave an opening between the sockets and the outer edge.",
    pair(
      "Solid",
      <>
        {rail}
        {mark("M34 22H110V66H34Z", mint)}
      </>,
      "Edge only",
      <>
        {rail}
        <rect x="17" y="19" width="110" height="50" fill="white" />
        {mark("M34 22H110V66H34Z", mint)}
      </>,
    ),
  ],
  floorThickness: [
    "Thickness",
    "The floor adds material below the sockets. Increase it to make room for deeper hardware pockets.",
    <Figure>
      {floor}
      {slab}
      {arrow(72, 48, 27, 90)}
    </Figure>,
  ],
  floorChamfer: [
    "Chamfer",
    "Bevel the lower outside edge of the floor. Zero keeps a square edge.",
    <Figure>
      <path d="M10 15H27L35 48H109L117 15H134V55L114 75H30L10 55Z" />
      {guide("M114 75H134V55")}
      {mark("M114 75L134 55")}
      {arrow(114, 81, 20)}
    </Figure>,
  ],
  includeOffsets: [
    "Include outer offsets",
    "Extend the floor under the extra border, or stop it at the outside of the socket array.",
    pair(
      "Off",
      <>
        {rail}
        {mark("M34 43H110V76H34Z", mint)}
      </>,
      "On",
      <>
        {rail}
        {mark("M10 43H134V76H10Z", mint)}
      </>,
    ),
  ],
  floorColor: [
    "Floor color",
    "Give the slab below the sockets a separate color for multi-material printing.",
    floorColor,
  ],
  coverage: [
    "Cell coverage",
    "Choose which sockets have a floor. A white cell is open underneath and cannot support floor hardware.",
    <Figure>{cells([0, 2, 3, 4, 5])}</Figure>,
  ],
  rails: [
    "Rail layout",
    "Continuous rails rest on one large box. Corner feet support the outside corners. Short sections leave room for seams between boxes.",
    pair(
      "Full edges",
      <>
        {rail}
        {mark("M17 19H127V69H17Z")}
      </>,
      "Box-fitting",
      <>
        {corners}
        {mark(
          "M60 12H84V22H60Z M92 12H134V42H124V22H92Z M10 46V76H52V66H20V46Z M60 66H84V76H60Z M92 76H134V46H124V66H92Z",
          mint,
        )}
      </>,
    ),
  ],
  railLength: [
    "Section length",
    "Length of each rail section centered under a cell. Longer sections reduce the gap at each box seam.",
    <Figure>
      {rail}
      {guide("M51 12V76M93 12V76")}
      {mark("M58 12H86V24H58Z", mint)}
      {arrow(58, 34, 28)}
    </Figure>,
  ],
  sides: [
    "Wall sides",
    "Choose one or more sides to enclose. The front is at the bottom of this top view.",
    plan(
      <>
        {mark("M17 12H27V66H127V76H17Z", mint)}
        {text(72, 60, "Front")}
      </>,
    ),
  ],
  gridHeight: [
    "Height",
    "Measure upward from the socket rim to the top of the wall.",
    <Figure>
      {border}
      {guide("M24 58H120")}
      {arrow(35, 58, 48, -90)}
    </Figure>,
  ],
  gridThickness: [
    "Thickness",
    "Each wall grows outward from the grid by the selected thickness.",
    <Figure>
      {border}
      {arrow(8, 38, 16)}
      {arrow(120, 38, 16)}
    </Figure>,
  ],
  outerRadius: [
    "Outer radius",
    "Round the outside of the wall where two sides meet.",
    <Figure>
      <path d="M16 74V42A32 32 0 0 1 48 10H128V26H48A16 16 0 0 0 32 42V74Z" />
      {dot(48, 42)}
      {arrow(48, 42, 32, -135, true)}
    </Figure>,
  ],
  stackableWall: [
    "Stackable wall",
    "Taper the bottom 4.75 mm of all four walls so the grid sits flush on the print bed. Matching corner holders turn on automatically. Turn them off for the top grid.",
    <Figure>
      <path d="M12 6H29V41H12Z M115 6H132V41H115Z" />
      <path d="M29 41L41 53V64L35 70H60L54 64V53L66 41Z M78 41L90 53V64L84 70H109L103 64V53L115 41Z" />
      {mark("M12 41H29L41 53V64L35 70H29L24 65V53Z M132 41H115L103 53V64L109 70H115L120 65V53Z", mint)}
      {guide("M6 71H138")}
    </Figure>,
  ],
  holder: [
    "Corner layer holder",
    "Support the next grid where two walls meet. The inner ends of each ledge are cut back diagonally to leave more room for boxes.",
    <Figure>{upperHolder}</Figure>,
  ],
  holderFit: [
    "Holder fit",
    "Choose Stackable wall for a tapered outer wall, Stackable bottom for rails under the cells, or Flat base grid for a plain grid with straight edges.",
    pair(
      "Stackable bottom",
      <>
        <path d="M12 80V29H34L49 44V55H78L34 80Z" />
        {mark("M43 29V11H132V29H71V52H53V40Z", mint)}
      </>,
      "Flat base grid",
      <>
        <path d="M12 80V29H34V55H78L34 80Z" />
        {mark("M40 11H132V52H40Z", mint)}
      </>,
    ),
  ],
  holderHeight: [
    "Holder height",
    "Measure from the top of the wall to the top of the holder. The inner ledge sits 3.8 mm below the top.",
    <Figure>
      <path d="M28 78V43H48V78Z" />
      {mark("M28 43V8H38V23H60V43Z", mint)}
      {guide("M38 8H100M60 43H100")}
      {arrow(80, 43, 35, -90)}
    </Figure>,
  ],
  reach: [
    "Corner reach",
    "Measure along the inside wall from the corner to the end of the support. Link the values to use the same reach on all sides.",
    <Figure>
      {upperHolder}
      {arrow(17, 61, 35)}
    </Figure>,
  ],
  magnetPattern: [
    "Pockets per cell",
    "Choose the same count as the box feet. Odd counts include the center. For two pockets, the ↗ diagonal matches Box and Cut-out.",
    pair(
      "Four corners",
      <>
        {socket}
        {magnets}
      </>,
      "Diagonal",
      <>
        {socket}
        {dot(47, 68, 7)}
        {dot(97, 20, 7)}
      </>,
    ),
  ],
  magnetDiameter: [
    "Diameter",
    "Width of one round magnet pocket, measured through its center.",
    roundPart(arrow(38, 44, 68)),
  ],
  magnetDepth: [
    "Pocket depth",
    "Measure down from the socket floor. Leave enough material beneath each magnet.",
    <Figure>
      <path d="M10 15H42V50H102V15H134V75H10Z" />
      {guide("M42 15H102")}
      {arrow(72, 15, 35, 90)}
    </Figure>,
  ],
  pitch: [
    "Center pitch",
    "Distance between the outer pocket centers along either axis. Middle pockets sit halfway between them. Match the pitch on the grid and the box feet. Both default to 26 mm.",
    <Figure>
      {socket}
      {magnets}
      {arrow(47, 20, 50)}
      {arrow(47, 20, 48, 90)}
    </Figure>,
  ],
  holeLayout: [
    "Hole layout",
    "Place a single hole in the floor or open the center and leave four corner tabs for screws.",
    pair(
      "Single hole",
      <>
        {socket}
        {dot(72, 44, 9)}
      </>,
      "Corner tabs",
      <>
        {socket}
        <path d="M60 4H84V32H112V56H84V84H60V56H32V32H60Z" fill="white" />
        {magnets}
      </>,
    ),
  ],
  presets: [
    "Screw presets",
    "Set the hole and head dimensions together for a screw size. You can adjust them individually afterward.",
    <Figure>
      {bore}
      {arrow(36, 9, 72)}
      {arrow(59, 60, 26)}
    </Figure>,
  ],
  hole: [
    "Hole diameter",
    "Width of the through hole. A wider head seat can surround the opening.",
    <Figure>
      {bore}
      {arrow(59, 60, 26)}
    </Figure>,
  ],
  seat: [
    "Head seat",
    "Through leaves a straight hole. Countersink makes a cone for a tapered head. Counterbore makes a flat-bottomed step.",
    pair("Countersink", sink, "Counterbore", bore),
  ],
  head: [
    "Head diameter",
    "Width across the top of the screw head recess.",
    <Figure>
      {bore}
      {arrow(36, 14, 72)}
    </Figure>,
  ],
  seatDepth: [
    "Seat depth",
    "Measure from the top surface down to the flat shoulder supporting the screw head.",
    <Figure>
      {bore}
      {guide("M36 15H108")}
      {arrow(48, 15, 27, 90)}
    </Figure>,
  ],
  footStyle: [
    "Foot style",
    "Cut into the underside for a separate pad or print a foot that projects below the grid.",
    pair("Pad recess", pad, "Printed foot", printed),
  ],
  pad: [
    "Pad diameter",
    "Width of the circular pad recess or printed foot viewed from below.",
    roundPart(arrow(38, 44, 68)),
  ],
  footHeight: [
    "Foot height",
    "Distance the printed foot projects below the floor.",
    <Figure>
      {printed}
      {arrow(72, 43, 33, 90)}
    </Figure>,
  ],
  padDepth: [
    "Recess depth",
    "Depth of the pad seat measured upward from the underside.",
    <Figure>
      {pad}
      {arrow(72, 76, 33, -90)}
    </Figure>,
  ],
  inset: [
    "Edge inset",
    "Distance from the outside edge of the socket array to each corner foot center.",
    <Figure>
      {rail}
      {dot(36, 38, 12)}
      {arrow(10, 38, 26)}
      {arrow(36, 12, 26, 90)}
    </Figure>,
  ],
  offsetX: [
    "X offset",
    "Move the feature horizontally from each selected cell center. Positive X moves right.",
    offsetSide(false),
  ],
  offsetY: [
    "Y offset",
    "Move the feature along Y from each selected cell center. Positive Y moves toward the back.",
    offsetSide(true),
  ],
  placement: [
    "Placement",
    "Apply the feature to every supported cell, just the corners or a custom selection. Open cells are skipped.",
    pair("Corners", cells([0, 2, 3, 5]), "Pick cells", cells([0, 4])),
  ],
  handleSide: [
    "Handle side",
    "Choose the edge that carries the handle. Each side can have one active handle.",
    plan(mark("M49 76H95V85H49Z", mint)),
  ],
  handleStyle: [
    "Handle style",
    "Choose the profile to grip. Some styles rise on a stem, while a cut-out opens directly through a wall.",
    pair("Grip", grip, "T-bar", tee),
  ],
  curve: [
    "Curve out",
    "Bend the handle outward from its upright position. The side view shows the change in direction.",
    pair("Upright", <rect x="33" y="10" width="15" height="68" />, "Bent", bend),
  ],
  bendAngle: [
    "Bend angle",
    "Turn the handle away from vertical. At 90° it points horizontally outward.",
    <Figure>
      {bend}
      {guide("M40 51V5")}
      {mark("M40 41Q50 41 50 51")}
      {text(68, 45, "90°")}
    </Figure>,
  ],
  bendRadius: [
    "Bend radius",
    "Larger radii spread the same turn over a longer curve.",
    <Figure>
      {bend}
      {dot(73, 51)}
      {arrow(73, 51, 32, -135, true)}
    </Figure>,
  ],
  topTab: [
    "Top tab",
    "Add a horizontal lip extending outward from the highest part of the handle.",
    <Figure>{tab}</Figure>,
  ],
  tabLength: [
    "Tab length",
    "Distance the lip extends outward from the handle.",
    <Figure>
      {tab}
      {arrow(53, 37, 62)}
    </Figure>,
  ],
  tabThickness: [
    "Tab thickness",
    "Thickness grows downward from the handle top. Match the handle to keep the two thicknesses linked.",
    <Figure>
      {tab}
      {arrow(90, 11, 16, 90)}
      {arrow(37, 54, 16)}
    </Figure>,
  ],
  openingWidth: [
    "Opening width",
    "Clear distance between the inside edges of the finger opening.",
    <Figure>
      {grip}
      {arrow(28, 42, 88)}
    </Figure>,
  ],
  openingHeight: [
    "Opening height",
    "Clear vertical space inside the finger opening.",
    <Figure>
      {grip}
      {arrow(72, 24, 35, 90)}
    </Figure>,
  ],
  handleDiameter: [
    "Diameter",
    "Full outside diameter of the ring or disc.",
    <Figure>
      {ring}
      {arrow(40, 38, 64)}
    </Figure>,
  ],
  vWidth: [
    "V width",
    "Overall span of the V. Short hooks may stop before the full span.",
    <Figure>
      {vee}
      {arrow(10, 4, 124)}
    </Figure>,
  ],
  vHeight: [
    "V height",
    "Height of the V above the straight stem.",
    <Figure>
      {vee}
      {arrow(72, 8, 54, 90)}
    </Figure>,
  ],
  barWidth: [
    "Bar width",
    "Total width of the crossbar, including both ends.",
    <Figure>
      {tee}
      {arrow(14, 43, 116)}
    </Figure>,
  ],
  handleWidth: ["Handle width", "Width across the pull when facing its mounting side.", plan(arrow(17, 44, 110))],
  arcAngle: [
    "Arc angle",
    "Set how far each tip curls around. A half turn is 180°.",
    <Figure>
      {hooks}
      {mark("M89 25A19 19 0 0 1 127 25")}
    </Figure>,
  ],
  curlRadius: [
    "Curl radius",
    "Radius of the open space inside each hook.",
    <Figure>
      {hooks}
      {dot(108, 24)}
      {arrow(108, 24, 10, -90, true)}
    </Figure>,
  ],
  stemHeight: [
    "Stem height",
    "Distance from the mount or end of the bend up to the underside of the grip profile.",
    <Figure>
      {tee}
      {arrow(72, 78, 46, -90)}
    </Figure>,
  ],
  stemWidth: [
    "Stem width",
    "Width across the upright support below the grip.",
    <Figure>
      {tee}
      {arrow(61, 56, 22)}
    </Figure>,
  ],
  straightHeight: [
    "Straight height",
    "Length of the upright section before the pull starts to bend.",
    <Figure>
      {bend}
      {arrow(24, 78, 27, -90)}
    </Figure>,
  ],
  matchWall: [
    "Match wall thickness",
    "Use the thickness of the wall on this side for the handle, within the profile limits.",
    <Figure>
      {bend}
      {arrow(33, 63, 15)}
      {arrow(92, 11, 15, 90)}
    </Figure>,
  ],
  gripThickness: [
    "Handle thickness",
    "Thickness of the material above and beside the opening.",
    <Figure>
      {grip}
      {arrow(12, 40, 16)}
      {arrow(72, 8, 16, 90)}
    </Figure>,
  ],
  pullThickness: [
    "Handle thickness",
    "Thickness of the pull along both the straight section and the bend.",
    <Figure>
      {bend}
      {arrow(33, 63, 15)}
    </Figure>,
  ],
  ringThickness: [
    "Ring thickness",
    "Distance from the inside of the ring to its outside edge.",
    <Figure>
      {ring}
      {arrow(89, 38, 15)}
    </Figure>,
  ],
  barThickness: [
    "Bar thickness",
    "Vertical thickness of the crossbar.",
    <Figure>
      {tee}
      {arrow(46, 10, 22, 90)}
    </Figure>,
  ],
  armThickness: [
    "Arm thickness",
    "Width of the material that forms the two hooked arms.",
    <Figure>
      {hooks}
      {arrow(47, 42, 10, 123)}
    </Figure>,
  ],
  vThickness: [
    "V thickness",
    "Material thickness along all three sides of the triangle.",
    <Figure>
      {vee}
      {arrow(72, 8, 13, 90)}
    </Figure>,
  ],
  baseThickness: [
    "Base thickness",
    "Height of the solid strip below the opening, measured from the mounting surface or the end of the bend.",
    <Figure>
      {grip}
      {arrow(72, 59, 19, 90)}
    </Figure>,
  ],
  gripRadius: [
    "Radius",
    "Round the corners of the finger opening. A larger radius makes the opening more oval.",
    windowRadius,
  ],
  barRadius: [
    "Bar radius",
    "Round the ends of the crossbar. Set zero for square ends.",
    <Figure>
      {tee}
      {dot(119, 21)}
      {arrow(119, 21, 11, -45, true)}
    </Figure>,
  ],
  centerOffset: [
    "Center offset",
    "Facing the selected side, move the handle right with a positive value or left with a negative value.",
    <Figure>
      {grip}
      {guide("M72 5V83")}
      {arrow(72, 42, 32, 0, true)}
    </Figure>,
  ],
} satisfies Record<string, Guide>;
