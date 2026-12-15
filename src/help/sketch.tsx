import { Figure, arrow, dot, guide, mark, mint, pair, plan, roundPart, text, type Guide } from "./diagram";

const axes = guide("M12 44H132M72 6V82");
const line = (
  <>
    {guide("M25 67H123")}
    {mark("M25 67L105 17")}
    {dot(25, 67)}
    {dot(105, 17)}
  </>
);
const angle = (
  <Figure>
    {line}
    {mark("M57 67A32 32 0 0 0 52 50")}
    {text(73, 57, "32°")}
  </Figure>
);
const arc = (
  <>
    {guide("M24 64H120 M24 64L66 22")}
    {dot(24, 64)}
    {mark("M84 64A60 60 0 0 0 66 22")}
    {dot(84, 64)}
    {dot(66, 22)}
  </>
);
const picture = (
  <>
    <rect x="34" y="18" width="76" height="52" rx="4" />
    <path d="M37 67L60 38L76 54L89 41L107 67Z" />
    <circle cx="87" cy="31" r="6" />
  </>
);
const horizontal = (
  <Figure>
    {axes}
    {dot(110, 24)}
    {guide("M110 24V44")}
    {arrow(72, 24, 38)}
  </Figure>
);
const vertical = (
  <Figure>
    {axes}
    {dot(110, 24)}
    {guide("M72 24H110")}
    {arrow(110, 44, 20, -90)}
  </Figure>
);
const measure = pair(
  "Direct",
  line,
  "Horizontal",
  <>
    {line}
    {guide("M105 17V67")}
    {arrow(25, 67, 80)}
  </>,
);
const snap = (
  <Figure>
    {[24, 48, 72, 96, 120].map((x) => (
      <g key={x}>
        {[20, 44, 68].map((y) => (
          <g key={y}>{dot(x, y, 1.3)}</g>
        ))}
      </g>
    ))}
    {mark("M48 44L96 20")}
    {dot(48, 44, 3)}
    {dot(96, 20, 3)}
    {arrow(48, 58, 24)}
    {text(60, 79, "1 mm")}
  </Figure>
);

export const sketchHelp = {
  font: [
    "Font",
    "Choose the outline of each letter. A heavier font makes the strokes wider at the same size.",
    pair(
      "Regular",
      <text x="72" y="58" textAnchor="middle" stroke="none" fill="#953e18" fontSize="42">
        Aa
      </text>,
      "Bold",
      <text x="72" y="58" textAnchor="middle" stroke="none" fill="#126d63" fontSize="42" fontWeight="700">
        Aa
      </text>,
    ),
  ],
  fontSize: [
    "Font size",
    "Scale the letter outlines in the sketch or on the label. Actual letter height varies with the font.",
    pair("Smaller", text(72, 56, "Aa", 26), "Larger", text(72, 56, "Aa", 46)),
  ],
  text: [
    "Text",
    "Type the characters to form the sketch profile. Closed letter outlines can be cut or extruded.",
    <Figure>
      {axes}
      {text(72, 59, "Aa", 48)}
    </Figure>,
  ],
  align: [
    "Text alignment",
    "Align the start, center or end of the lettering with the chosen reference.",
    pair(
      "Left",
      <>
        {guide("M72 8V80")}
        {text(93, 52, "ABC", 20)}
      </>,
      "Center",
      <>
        {guide("M72 8V80")}
        {text(72, 52, "ABC", 20)}
      </>,
    ),
  ],
  mirror: [
    "Mirror sketch",
    "Reflect the profile across the vertical or horizontal centerline. The reflected geometry follows your edits.",
    pair(
      "Vertical",
      <>
        {guide("M72 5V83")}
        <path d="M24 62V20H52Z" />
        {mark("M120 62V20H92Z", mint)}
      </>,
      "Horizontal",
      <>
        {guide("M12 44H132")}
        <path d="M52 32V7H96Z" />
        {mark("M52 56V81H96Z", mint)}
      </>,
    ),
  ],
  xPosition: [
    "X position",
    "Horizontal distance from the module center to the selected point. Positive X is right.",
    horizontal,
  ],
  yPosition: [
    "Y position",
    "Vertical distance from the module center to the selected point. Positive Y is up.",
    vertical,
  ],
  shapeHeight: ["Height", "Overall height of the shape in the sketch plane.", plan(arrow(72, 12, 64, 90))],
  shapeRadius: [
    "Radius",
    "Measure from the center to the curve or to a vertex of a regular polygon.",
    roundPart(
      <>
        {dot(72, 44)}
        {arrow(72, 44, 34, -35, true)}
      </>,
    ),
  ],
  polygon: [
    "Sides",
    "Number of equal edges around the polygon. More sides make the profile closer to a circle.",
    pair("3 sides", <path d="M72 9L111 76H33Z" />, "6 sides", <path d="M32 44L52 9H92L112 44L92 79H52Z" />),
  ],
  rotation: [
    "Rotation",
    "Rotate the polygon about its center. Positive angles turn counterclockwise.",
    pair("0°", <path d="M112 44L52 9V79Z" />, "90°", <path d="M72 4L37 64H107Z" />),
  ],
  lineLength: [
    "Length",
    "Distance from the start to the end of the segment along the line.",
    <Figure>
      {line}
      {arrow(21, 59, 94, -32)}
    </Figure>,
  ],
  direction: [
    "Direction",
    "Lock a line horizontally or vertically, or choose By angle to set its direction in degrees.",
    pair("Horizontal", mark("M20 44H124"), "By angle", line),
  ],
  lineAngle: [
    "Angle",
    "Direction measured from the positive horizontal axis. Positive angles turn counterclockwise.",
    angle,
  ],
  angle: [
    "Angle between lines",
    "Set the angle between the two selected lines.",
    <Figure>
      {line}
      {mark("M25 67H123 M57 67A32 32 0 0 0 52 50")}
    </Figure>,
  ],
  startAngle: [
    "Start angle",
    "Angle from the horizontal axis to the radius at the start of the arc.",
    <Figure>
      {arc}
      {mark("M24 64L66 22 M46 64A22 22 0 0 0 40 48")}
      {text(73, 14, "Start")}
    </Figure>,
  ],
  arcSweep: [
    "Sweep",
    "How far the arc turns from its starting radius. A negative sweep runs clockwise.",
    <Figure>
      {arc}
      {text(62, 53, "45°")}
    </Figure>,
  ],
  measure: [
    "Measure",
    "Direct measures along the line between points. Horizontal and vertical measure only the span along one axis.",
    measure,
  ],
  gap: [
    "Gap",
    "Set the separation between the two selected references.",
    <Figure>
      <path d="M17 16H51V72H17Z M93 16H127V72H93Z" />
      {arrow(51, 44, 42)}
    </Figure>,
  ],
  circleGap: [
    "Gap to edge",
    "Measure clearance from the curve to the referenced edge.",
    <Figure>
      <circle cx="55" cy="44" r="26" />
      {mark("M115 10V78")}
      {arrow(81, 44, 34)}
    </Figure>,
  ],
  icons: [
    "Constraint icons",
    "Show the rules attached to sketch geometry. Hiding the symbols keeps the rules active.",
    pair(
      "Hidden",
      <path d="M24 15V70H120" fill="none" />,
      "Shown",
      <>
        <path d="M24 15V70H120" fill="none" />
        {mark("M24 58H36V70 M69 58H85")}
      </>,
    ),
  ],
  auto: [
    "Auto constraints",
    "Infer rules such as horizontal alignment as you draw. Hold Alt to skip a suggestion.",
    pair(
      "Free",
      mark("M20 49L124 39"),
      "Horizontal",
      <>
        {mark("M20 44H124")}
        {dot(20, 44)}
        {dot(124, 44)}
      </>,
    ),
  ],
  snap: ["Snap 1 mm", "Place sketch points at whole millimeter intervals on the drawing grid.", snap],
  offset: [
    "Distance",
    "A positive offset expands a closed shape or moves a directed line to its left. A negative offset reverses the direction.",
    <Figure>
      {mark("M15 7H129V81H15Z")}
      <rect x="34" y="26" width="76" height="36" />
      {arrow(110, 44, 19)}
    </Figure>,
  ],
  construction: [
    "Construction only",
    "Use the offset as a dashed guide. Turning this off makes the offset the active profile for a cut or extrusion.",
    <Figure>
      {guide("M15 7H129V81H15Z")}
      <rect x="34" y="26" width="76" height="36" />
    </Figure>,
  ],
  patternRows: [
    "Rows",
    "Repeat the row perpendicular to the pattern direction. One row keeps just the original line of shapes.",
    pair(
      "1 row",
      <>
        {dot(27, 44, 9)}
        {dot(72, 44, 9)}
        {dot(117, 44, 9)}
      </>,
      "2 rows",
      <>
        {[26, 62].map((y) => (
          <g key={y}>
            {dot(27, y, 9)}
            {dot(72, y, 9)}
            {dot(117, y, 9)}
          </g>
        ))}
      </>,
    ),
  ],
  patternDirection: [
    "Direction",
    "Set the angle of the first row from the positive X axis. Additional rows run perpendicular to it.",
    <Figure>
      {line}
      {dot(25, 67, 8)}
      {dot(65, 42, 8)}
      {dot(105, 17, 8)}
    </Figure>,
  ],
  rotateShapes: [
    "Rotate shapes",
    "Turn each copy around the pattern center or preserve the original orientation.",
    pair(
      "Fixed",
      <>
        {axes}
        {text(72, 21, "F", 19)}
        {text(104, 50, "F", 19)}
      </>,
      "Rotated",
      <>
        {axes}
        {text(104, 50, "F", 19)}
        <g transform="rotate(-90 72 44)">{text(104, 50, "F", 19)}</g>
      </>,
    ),
  ],
  centerX: ["Center X", "Horizontal offset of the pattern center from the module center.", horizontal],
  centerY: ["Center Y", "Vertical offset of the pattern center from the module center.", vertical],
  imageX: ["Center X", "Move the center of the image left or right relative to the module center.", horizontal],
  imageY: ["Center Y", "Move the center of the image up or down relative to the module center.", vertical],
  imageWidth: [
    "Width",
    "Set the image width in millimeters. The height scales in proportion.",
    <Figure>
      {picture}
      {arrow(34, 10, 76)}
    </Figure>,
  ],
  imageRotate: [
    "Image rotation",
    "Turn the image about its center. A positive angle rotates left. Flip reflects the image across an axis.",
    pair("Original", picture, "30°", <g transform="rotate(-30 72 44)">{picture}</g>),
  ],
  opacity: [
    "Opacity",
    "Fade the reference image to see the sketch lines more clearly.",
    pair(
      "100%",
      <>
        {picture}
        {mark("M24 68L118 18")}
      </>,
      "30%",
      <>
        <g opacity=".3">{picture}</g>
        {mark("M24 68L118 18")}
      </>,
    ),
  ],
  calibration: [
    "Known length",
    "Mark two points on the image and enter their real distance to set the image scale.",
    <Figure>
      {picture}
      {dot(34, 18)}
      {dot(110, 18)}
      {arrow(34, 18, 76)}
      {text(72, 11, "50 mm")}
    </Figure>,
  ],
} satisfies Record<string, Guide>;
