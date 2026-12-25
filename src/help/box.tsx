import { Figure, arrow, dot, guide, mark, mint, pair, plan, teal, text, type Guide } from "./diagram";

const bin = <path d="M10 10H24V62H120V10H134V78H10Z" />;
const scoop = <path d="M10 10H24V34Q24 62 52 62H120V10H134V78H10Z" />;
const windowPane = <rect x="37" y="24" width="70" height="36" rx="1" stroke={teal} fill="#dff4f1" />;
const wall = <rect x="10" y="8" width="124" height="70" rx="3" />;
const cutout = <path d="M10 12H30Q40 12 43 22L51 48Q54 58 64 58H80Q90 58 93 48L101 22Q104 12 114 12H134V78H10Z" />;
const tab = <rect x="12" y="12" width="120" height="64" rx="5" />;
const rib = <path d="M12 12H132V28H12Z M12 28H132V76H12Z" />;
const foot = <path d="M7 10H137V52L124 74H100V37H44V74H20L7 52Z" />;
const recess = <rect x="38" y="20" width="68" height="48" rx="4" fill="white" />;
const rimColor = (
  <Figure>
    {bin}
    {mark("M10 10H24V20H10Z M120 10H134V20H120Z", mint)}
  </Figure>
);
const tabColor = (
  <Figure>
    {rib}
    {mark("M12 12H132V28H12Z", mint)}
  </Figure>
);
const ink = (
  <Figure>
    {tab}
    {text(72, 54, "M3", 30)}
  </Figure>
);
const ceiling = (
  <Figure>
    {foot}
    {mark("M37 27H107V37H37Z", mint)}
  </Figure>
);
const roundedEnd = (
  <>
    <path d="M10 8H99A35 35 0 0 1 134 43V78H10Z" />
    {mark("M99 8A35 35 0 0 1 134 43")}
  </>
);
const paneGap = (
  <Figure>
    {scoop}
    {mark("M10 5H24V19H10Z", mint)}
    {arrow(32, 19, 15, 90)}
    {guide("M24 19H42M24 34H42")}
  </Figure>
);
const footHoles = (r: number) =>
  plan(
    <>
      {[35, 109].map((x) => (
        <g key={x}>
          {dot(x, 28, r)}
          {dot(x, 60, r)}
        </g>
      ))}
    </>,
  );
function tiles(step: number, diamond = false) {
  return (
    <>
      {wall}
      {Array.from({ length: Math.floor(108 / step) }, (_, i) => (
        <g
          key={i}
          transform={`translate(${72 + (i - (Math.floor(108 / step) - 1) / 2) * step} 43) scale(${step / 26})`}
        >
          {[-1, 0, 1].map((j) => (
            <path
              key={j}
              transform={`translate(0 ${j * 22})`}
              stroke={teal}
              fill="white"
              d={diamond ? "M0 -10L10 0L0 10L-10 0Z" : "M-11 0L-5 -9H5L11 0L5 9H-5Z"}
            />
          ))}
        </g>
      ))}
    </>
  );
}

export const boxHelp = {
  topEdge: [
    "Top edge",
    "Flat ends at the nominal height. The raised lip on a stackable rim locates the feet of the box above.",
    pair(
      "Flat",
      bin,
      "Stackable",
      <>
        <path d="M10 6H16V20L24 28V62H120V28L128 20V6H134V78H10Z" />
        {mark("M19 5H125V17L118 24H26L19 17Z", mint)}
      </>,
    ),
  ],
  rimColor: ["Top edge color", "Give the rim a separate color. The walls below keep the box color.", rimColor],
  surface: [
    "Surface offset",
    "Measure down from the nominal top to the inside surface. A larger offset lowers the floor and gives the walls more height.",
    <Figure>
      {bin}
      {guide("M24 10H120")}
      {arrow(72, 10, 52, 90)}
    </Figure>,
  ],
  wallThickness: [
    "Standard wall thickness",
    "Set the thickness of the walls and partitions. The label tab, supports and transparent bottom also use this value.",
    <Figure>
      {bin}
      {arrow(10, 35, 14)}
      {arrow(120, 35, 14)}
    </Figure>,
  ],
  scoop: [
    "Finger scoop",
    "Round the inside front corner so small parts can slide up the wall.",
    pair(
      "Square",
      bin,
      "Scoop",
      <>
        {scoop}
        {mark("M24 34Q24 62 52 62")}
      </>,
    ),
  ],
  magnets: [
    "Magnet pockets",
    "Choose a pattern for each foot. Odd counts include the center. Four pockets match the standard 26 mm square shown here.",
    footHoles(8),
  ],
  boxMagnetDepth: [
    "Pocket depth",
    "Measure up from the underside of the foot to the top of the magnet pocket.",
    <Figure>
      {foot}
      {guide("M44 74H100")}
      {arrow(72, 74, 37, -90)}
    </Figure>,
  ],
  screws: [
    "Screw holes",
    "Choose 1–9 screw holes per foot. Odd counts include the center. Match the magnet pattern and pitch to align the holes.",
    footHoles(4),
  ],
  screwDiameter: [
    "Hole diameter",
    "Measure across the round screw hole through its center. This setting applies to every screw hole.",
    <Figure>
      {foot}
      {arrow(44, 54, 56)}
    </Figure>,
  ],
  screwDepth: [
    "Hole depth",
    "Measure from the underside of the foot to the end of the screw hole. A 6 mm hole extends 3.6 mm past a 2.4 mm magnet pocket.",
    <Figure>
      <path d="M7 10H137V52L124 74H100V55H83V23H61V55H44V74H20L7 52Z" />
      {guide("M44 74H100")}
      {arrow(72, 74, 51, -90)}
    </Figure>,
  ],
  screwPitch: [
    "Center pitch",
    "Distance between the outer hole centers along each axis. At the default 26 mm pitch, a row of three holes has 13 mm between neighbors.",
    plan(<>
      {[35, 109].map(x => <g key={x}>{dot(x, 28, 4)}{dot(x, 60, 4)}</g>)}
      {arrow(35, 28, 74)}
    </>),
  ],
  partition: [
    "Partition direction",
    "Viewed from above, the front is at the bottom. Choose which pair of walls the divider connects.",
    pair(
      "Front to back",
      <>
        {tab}
        {mark("M68 12H76V76H68Z", mint)}
      </>,
      "Left to right",
      <>
        {tab}
        {mark("M12 40H132V48H12Z", mint)}
      </>,
    ),
  ],
  splitX: [
    "Position from left",
    "Place the divider as a percentage of the span from the left. At 50% the divider is centered.",
    plan(
      <>
        {mark("M69 12H75V76H69Z", mint)}
        {arrow(17, 44, 52)}
        {text(43, 37, "50%")}
      </>,
    ),
  ],
  splitY: [
    "Position from front",
    "Measure from the front toward the back. A larger percentage makes the front compartment deeper.",
    plan(
      <>
        {mark("M17 41H127V47H17Z", mint)}
        {arrow(72, 76, 29, -90)}
        {text(91, 65, "50%")}
      </>,
    ),
  ],
  wallHeight: [
    "Wall height",
    "Run the partition to full height, set a custom height or stop at the underside of the label tab.",
    pair(
      "Full height",
      <>
        {bin}
        {mark("M67 10H77V62H67Z", mint)}
      </>,
      "Custom",
      <>
        {bin}
        {mark("M67 32H77V62H67Z", mint)}
      </>,
    ),
  ],
  partitionHeight: [
    "Height from floor",
    "Measure up from the inside floor to the top of the divider.",
    <Figure>
      {bin}
      {mark("M67 25H77V62H67Z", mint)}
      {arrow(89, 62, 37, -90)}
    </Figure>,
  ],
  labelStyle: [
    "Label style",
    "Print the shelf with the box, slide an angled insert into a rear slot, or clip a full-width label into the side walls from above. Turn off Show insert to inspect the openings. Export ZIP for both STLs.",
    pair(
      "Fixed shelf",
      <><path d="M108 8H122V80H108Z" />{mark("M108 16H43V24L98 79H108Z", mint)}</>,
      "Removable",
      <>
        <path d="M108 8H122V80H100L78 58V44L86 36V57H108Z" />
        {mark("M96 8L52 52L59 59L91 27V53H101V13Z", mint)}
      </>,
    ),
  ],
  labelHooks: [
    "Hook sides",
    "Choose one hook for an L shape or two for a U shape. Each hook snaps into a matching side opening. Press the hooks inward through the openings to release the label.",
    pair(
      "Left only",
      <>{bin}{mark("M18 42H30V16H115V24H38V51H18Z", mint)}</>,
      "Both sides",
      <>{bin}{mark("M18 42H30V16H114V42H126V51H106V24H38V51H18Z", mint)}</>,
    ),
  ],
  labelSupport: [
    "Clip-in tab support",
    "Two end rests hold the label level. Leave the space between them open, add a center rib or support the entire span with a full tab. The hooks stay clear at both ends.",
    pair(
      "No center",
      <>{rib}{mark("M25 28H35V58H25Z M109 28H119V58H109Z", mint)}</>,
      "Center rib",
      <>{rib}{mark("M25 28H35V58H25Z M109 28H119V58H109Z M67 28H77V58H67Z", mint)}</>,
    ),
  ],
  labelSlots: [
    "Label and slot widths",
    "Each row makes a separate insert and opening. Edit either width in millimeters. The slot includes clearance on both ends. Clear a width to share the remaining space, or choose Auto widths to divide the holder evenly.",
    <Figure>
      <rect x="7" y="12" width="130" height="23" rx="3" />
      {mark("M12 18H83V29H12Z M89 18H132V29H89Z", mint)}
      {arrow(12, 43, 71)}{arrow(89, 43, 43)}
      {mark("M14 54H81V76H14Z M91 54H130V76H91Z", mint)}
      {text(47, 69, "M3×12", 12)}{text(110, 69, "M4", 12)}
    </Figure>,
  ],
  labelAngle: [
    "Face angle",
    "Measure up from horizontal. At 0° the label faces straight up. Increase the angle up to 75° to read it from the front. The tongue stays vertical.",
    <Figure>
      {guide("M14 16H111")}
      {mark("M101 16L48 69L55 76L96 35V61H107V22Z", mint)}
      {mark("M65 16A36 36 0 0 0 76 41")}
      {text(45, 37, "45°", 12)}
    </Figure>,
  ],
  labelHeight: [
    "Face height",
    "Measure along the sloped face from the top edge to the lower edge. Choose 4–18 mm. Gridform shortens the face if needed to keep it above the floor.",
    <Figure>
      {mark("M101 16L48 69L55 76L96 35V61H107V22Z", mint)}
      {arrow(38, 59, 75, -45)}
      {guide("M34 55L48 69M87 2L101 16")}
      {text(38, 25, "8 mm", 12)}
    </Figure>,
  ],
  labelClearance: [
    "Clearance per side",
    "Space around the removable tongue or clip-in hooks and their openings. Start at 0.2 mm. Increase the gap if the fit is tight, or reduce it if the insert rocks.",
    <Figure>
      <path d="M32 17H50V58H94V17H112V76H32Z" />
      {mark("M62 7H82V54H62Z", mint)}
      {arrow(50, 34, 12)}{arrow(82, 34, 12)}
    </Figure>,
  ],
  tabWidth: [
    "Tab width",
    "Run the shelf or holder along the full back wall or keep just the left or right half. The removable holder stays this size when you adjust its slots.",
    pair(
      "Full width",
      <>
        {tab}
        {mark("M12 12H132V30H12Z", mint)}
      </>,
      "Left half",
      <>
        {tab}
        {mark("M12 12H72V30H12Z", mint)}
      </>,
    ),
  ],
  tabSupport: [
    "Tab support",
    "Support the whole shelf underneath or use a narrow rib at its center.",
    pair(
      "Full width",
      <>
        {rib}
        {mark("M12 28H132V58H12Z", mint)}
      </>,
      "Center rib",
      <>
        {rib}
        {mark("M67 28H77V58H67Z", mint)}
      </>,
    ),
  ],
  sideRibs: [
    "Side wall ribs",
    "Add supports where the shelf meets the side walls to shorten the unsupported spans.",
    <Figure>
      {rib}
      <path d="M67 28H77V58H67Z" />
      {mark("M12 28H22V58H12Z M122 28H132V58H122Z", mint)}
    </Figure>,
  ],
  tabColor: [
    "Tab color",
    "Give the removable insert or the top of a fixed shelf its own material.",
    tabColor,
  ],
  tabMaterial: [
    "Tab material",
    "Choose a solid color or a transparent top surface. Assign the corresponding filament in your slicer after 3MF export.",
    pair(
      "Solid",
      <>
        {tab}
        {mark("M12 12H132V35H12Z", mint)}
      </>,
      "Transparent",
      <>
        {tab}
        {guide("M25 25H119")}
        <g opacity=".45">{mark("M12 12H132V35H12Z", mint)}</g>
      </>,
    ),
  ],
  supportColor: [
    "Support color",
    "Match the material under the shelf to the box, the tab surface or the top edge.",
    <Figure>
      {rib}
      {mark("M67 28H77V58H67Z", mint)}
    </Figure>,
  ],
  labelText: [
    "Label text",
    "Place lettering on the tab. Leave the text empty for a blank shelf.",
    pair(
      "Blank",
      tab,
      "Labeled",
      <>
        {tab}
        {text(72, 54, "M3", 30)}
      </>,
    ),
  ],
  textColor: ["Text color", "Choose the material for the lettering separately from the surface around it.", ink],
  lettering: [
    "Lettering",
    "Engraved letters cut into the tab. Raised letters sit above it. Colored letters fill a recess flush with the surface.",
    pair(
      "Engraved",
      <path d="M10 32H49V53H95V32H134V75H10Z" />,
      "Raised",
      <>
        <path d="M10 32H134V75H10Z" />
        {mark("M49 32V11H95V32Z", mint)}
      </>,
    ),
  ],
  inlay: [
    "Inlay depth",
    "Thickness of the contrasting letters below the surface. The top stays flush.",
    <Figure>
      <path d="M10 23H134V75H10Z" />
      {mark("M49 23V52H95V23Z", mint)}
      {arrow(72, 23, 29, 90)}
    </Figure>,
  ],
  textHeight: [
    "Text height",
    "This is the relief perpendicular to the tab, measured up for raised letters and down for engraving.",
    pair(
      "Raised",
      <>
        <path d="M10 40H49V12H95V40H134V75H10Z" />
        {arrow(72, 40, 28, -90)}
      </>,
      "Engraved",
      <>
        <path d="M10 20H49V48H95V20H134V75H10Z" />
        {arrow(72, 20, 28, 90)}
      </>,
    ),
  ],
  padding: [
    "Text padding",
    "Leave space between the lettering area and each edge of the tab. The dashed rectangle shows the space left for text.",
    <Figure>
      {tab}
      {guide("M33 26H111V62H33Z")}
      {text(72, 51, "M3", 22)}
      {arrow(12, 44, 21)}
      {arrow(111, 44, 21)}
      {arrow(72, 12, 14, 90)}
      {arrow(72, 62, 14, 90)}
    </Figure>,
  ],
  matchSides: [
    "Match side cuts",
    "Use a wall pane to size the recess. Front and back panes control width. Left and right panes control length.",
    plan(
      <>
        {recess}
        {mark("M38 71H106V76H38Z", mint)}
        {guide("M38 68V76M106 68V76")}
        {arrow(38, 44, 68)}
      </>,
    ),
  ],
  matchScoop: [
    "Match Finger Scoop",
    "Shorten front-row recesses to clear the scoop. The back edge stays in place.",
    plan(
      <>
        {recess}
        {mark("M38 55H106V68H38Z", mint)}
        {arrow(72, 55, 35, -90)}
      </>,
    ),
  ],
  recessWidth: [
    "Recess width",
    "Width of the opening across each foot, from left to right. When matching side cuts, choose a front or back pane or set it manually.",
    plan(
      <>
        {recess}
        {arrow(38, 44, 68)}
      </>,
    ),
  ],
  recessLength: [
    "Recess length",
    "Length of the opening from front to back. When matching side cuts, choose a left or right pane or set it manually.",
    plan(
      <>
        {recess}
        {arrow(72, 68, 48, -90)}
      </>,
    ),
  ],
  recessDepth: [
    "Cut depth",
    "Measure upward from the underside of the foot. A deeper recess leaves a thinner ceiling.",
    <Figure>
      {foot}
      {guide("M44 74H100")}
      {arrow(72, 74, 37, -90)}
    </Figure>,
  ],
  ceilingOverlap: [
    "Body overlap",
    "Set how far the transparent layer extends onto the body on each side of the opening. Zero removes the ledge. The opening and layer thickness stay the same.",
    <Figure>
      {foot}
      {mark("M24 27H120V37H24Z", mint)}
      {guide("M24 38V54M120 38V54")}
      {arrow(24, 49, 20)}
      {arrow(100, 49, 20)}
    </Figure>,
  ],
  bottomSupport: [
    "Bottom support",
    "Add ribs under the ceiling. Vertical runs front to back, horizontal runs left to right, and Cross combines both.",
    pair(
      "Vertical",
      <>
        {tab}
        {recess}
        {mark("M69 20H75V68H69Z", mint)}
      </>,
      "Cross",
      <>
        {tab}
        {recess}
        {mark("M69 20H75V41H106V47H75V68H69V47H38V41H69Z", mint)}
      </>,
    ),
  ],
  ceiling: [
    "Ceiling material",
    "The ceiling closes the top of the recess. Use the box material, a custom color or a transparent layer on a ledge.",
    ceiling,
  ],
  wallFeature: [
    "Wall feature",
    "Keep a plain wall, open the side, add a pattern or cut an opening. A window can hold glass or use a printed transparent pane.",
    pair(
      "Cut-out",
      cutout,
      "Window",
      <>
        {wall}
        {windowPane}
      </>,
    ),
  ],
  roundAdjacent: [
    "Round adjacent corners",
    "Soften the top ends of the neighboring walls exposed by the open side.",
    pair("Square", wall, "Rounded", roundedEnd),
  ],
  cornerRadius: [
    "Corner radius",
    "Increase the radius to round more of the exposed top corner.",
    <Figure>
      {roundedEnd}
      {arrow(99, 43, 35, -45, true)}
      {dot(99, 43)}
    </Figure>,
  ],
  wallPattern: [
    "Pattern",
    "Choose the repeating shape on the wall.",
    pair("Hexagons", tiles(24), "Diamonds", tiles(24, true)),
  ],
  tileSize: [
    "Pattern size",
    "Smaller shapes fit more repeats in the same wall area.",
    pair("Smaller", tiles(15), "Larger", tiles(25)),
  ],
  patternDepth: [
    "Pattern depth",
    "Engraving leaves a thin backing. Cutting through creates openings in the wall.",
    pair(
      "Engraved",
      <path d="M10 22H51V44H93V22H134V66H10Z" />,
      "Cut through",
      <path d="M10 22H51V66H10Z M93 22H134V66H93Z" />,
    ),
  ],
  cutSides: [
    "Cut-out sides",
    "Straight sides keep a constant width between the corner arcs. Angled sides narrow toward the bottom.",
    pair("Straight", <path d="M10 12H42V58H102V12H134V78H10Z" />, "Angled", cutout),
  ],
  rimWidth: [
    "Width at rim",
    "Measure the opening across the top of the wall, including both rounded shoulders.",
    <Figure>
      {cutout}
      {arrow(30, 8, 84)}
    </Figure>,
  ],
  horizontalOffset: [
    "Horizontal offset",
    "Facing the wall, a positive offset shifts the opening right. A negative offset shifts it left.",
    <Figure>
      {cutout}
      {guide("M72 12V78")}
      {arrow(72, 34, 25, 0, true)}
    </Figure>,
  ],
  verticalPosition: [
    "Vertical position",
    "Use full depth or locate the bottom of the opening by measuring down from the rim or up from the base.",
    pair(
      "From rim",
      <>
        {cutout}
        {arrow(72, 12, 46, 90)}
      </>,
      "From base",
      <>
        {cutout}
        {arrow(72, 78, 20, -90)}
      </>,
    ),
  ],
  bottomOffset: [
    "Bottom offset",
    "Leave this much wall below the cut-out, measured from the inside floor or the shoulder above the feet.",
    <Figure>
      {cutout}
      {arrow(72, 78, 20, -90)}
    </Figure>,
  ],
  cutDepth: [
    "Cut-out depth",
    "Measure down from the rim to the bottom of the opening.",
    <Figure>
      {cutout}
      {guide("M30 12H114")}
      {arrow(72, 12, 46, 90)}
    </Figure>,
  ],
  cutAngleVertical: [
    "Angle from vertical",
    "A larger angle brings the sides closer together at the bottom. The dashed line is vertical.",
    <Figure>
      {cutout}
      {guide("M43 22V68")}
      {mark("M43 22L51 48 M43 41Q46 41 49 40")}
    </Figure>,
  ],
  topArc: [
    "Top arc radius",
    "Round the two shoulders where the opening meets the rim. Zero leaves sharp corners.",
    <Figure>
      {cutout}
      {mark("M30 12Q40 12 43 22 M101 22Q104 12 114 12")}
    </Figure>,
  ],
  bottomArc: [
    "Bottom arc radius",
    "Round the lower corners. Larger radii shorten the flat part at the bottom.",
    <Figure>
      {cutout}
      {mark("M51 48Q54 58 64 58 M80 58Q90 58 93 48")}
    </Figure>,
  ],
  paneWidth: [
    "Pane width",
    "Width of the pane across the selected wall.",
    <Figure>
      {wall}
      {windowPane}
      {arrow(37, 42, 70)}
    </Figure>,
  ],
  paneHeight: [
    "Pane height",
    "Use the full available height or set the distance from the lower to the upper pane edge.",
    <Figure>
      {wall}
      {windowPane}
      {arrow(72, 60, 36, -90)}
    </Figure>,
  ],
  fixedEdge: [
    "Keep edge fixed",
    "Choose the edge that stays in place when you change pane height. The opposite edge moves.",
    pair(
      "Bottom",
      <>
        {wall}
        {windowPane}
        {mark("M37 60H107")}
        {arrow(72, 41, 17, -90, true)}
      </>,
      "Top",
      <>
        {wall}
        {windowPane}
        {mark("M37 24H107")}
        {arrow(72, 41, 19, 90, true)}
      </>,
    ),
  ],
  paneOffset: [
    "Vertical offset",
    "Measure up from the bottom or down from the top, depending on which edge is fixed.",
    <Figure>
      {wall}
      {windowPane}
      {arrow(72, 78, 18, -90)}
      {arrow(72, 8, 16, 90)}
    </Figure>,
  ],
  glass: [
    "Glass thickness",
    "Measure through the sheet. The guides around the pane allow extra clearance for sliding it in from above.",
    <Figure>
      <path d="M5 18H42V30H22V58H42V70H5Z M139 18H102V30H122V58H102V70H139Z" />
      {mark("M26 34H118V54H26Z", mint)}
      {arrow(72, 34, 20, 90)}
    </Figure>,
  ],
  scoopGap: [
    "Gap above scoop",
    "Raise the minimum pane position above the top of the front scoop. The arrow shows the extra gap.",
    paneGap,
  ],
} satisfies Record<string, Guide>;
