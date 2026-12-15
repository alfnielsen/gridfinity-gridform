import { handleFit, type GridFeature } from "../gridFeatures";
import { hookArcs, pullProfile, type HookProfile } from "../handleHook";
import { planeX, type Vec, type Pt } from "../model";
import { horizontal, plane, Profile, type Design } from "./design";
import { rounded } from "./rounded";

type Handle = Extract<GridFeature, { kind: "handle" }>;
type Fit = ReturnType<typeof handleFit>;
type Dimension = (label: string, value: number) => string;

function section(
  w: number,
  d: number,
  r: number,
  width: string,
  depth: string,
  radius: string,
  center: Pt,
  x: string,
  y: string,
) {
  if (r) return rounded(w, d, r, width, depth, radius, center, x, y);
  const s = new Profile();
  const corners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([i, j]) =>
    s.point([center[0] + (i * w) / 2, center[1] + (j * d) / 2], {
      x: `(${x}) + ${i}*(${width})/2`,
      y: `(${y}) + ${j}*(${depth})/2`,
    }),
  );
  corners.forEach((a, i) => s.curve("line", { a, b: corners[(i + 1) % 4] }));
  return s;
}

// Build the accessories on a common local butt plane. Z=0 is the wall
// joint, X follows the grid edge, and the handle extends towards -Y.
export function handleTools(
  design: Design,
  f: Handle,
  fit: Fit,
  param: Dimension,
  name: string,
  normal: Vec,
  x: string,
  distance: string,
  joint: string,
  foot: string,
  baseHeight: number,
  width: string,
  height: string,
  t: string,
  border: string,
) {
  const { bend, tab, fillet, depthOut } = fit;
  const along = planeX(normal);
  const sideAngle = { front: 0, right: 90, back: 180, left: -90 }[f.side];
  const part = (title: string) => name + " " + title;
  const dim = (key: string, expr: string | number) =>
    design.parameter(f.side[0].toUpperCase() + f.side.slice(1) + key, expr);
  const round = fillet > 0 ? param("Fillet", fillet) : "0";
  const headSize = f.style === "hooks" || f.style === "vee" ? param("V height", fit.headHeight) : "";
  const stem = fit.hasStem ? param("Stem width", fit.stemWidth) : "";
  const radius = bend || fit.pull ? param("Bend radius", fit.bendRadius) : "0";
  const angle = bend || fit.pull ? param("Bend angle", bend?.angle ?? fit.pull!.angle) : "0";
  const pivot = `(${t} + ${radius})`;
  const face = plane([0, 0, 0], [0, -1, 0]);
  const xyz = (depth: string, z: string) =>
    [0, 1].map((i) => `${along[i]}*(${x}) + ${normal[i]}*(${distance} + ${depth})`).concat(z);
  function move(
    body: string,
    axis: Vec,
    degrees: string,
    origin: (string | number)[],
    translate: string[],
  ) {
    design.feature("move", part("placement"), {
      bodies: [body],
      rotate_axis: axis,
      angle: degrees,
      origin,
      translate,
    });
  }
  function join(target: string, body: string) {
    design.feature("combine", "Join " + body, {
      target,
      operation: "join",
      tools: [body],
      keep_tools: false,
    });
  }
  function place(body: string, tilt = false) {
    if (bend && tilt) move(body, [1, 0, 0], angle, [0, "-" + pivot, 0], ["0", "0", "0"]);
    move(body, [0, 0, 1], String(sideAngle), [0, 0, 0], xyz("0", joint));
    join("Base grid", body);
  }
  function sketch(body: string, s: Profile, base: object) {
    return design.feature("sketch", body + " profile", { sketch: s, plane: base });
  }
  function extrude(body: string, s: Profile, base: object, length: string, outline?: string[]) {
    return design.extrude(body, sketch(body, s, base), "new_body", length, false, 0, { body, outline });
  }
  // Select the edges by their generating curves as well as coordinates.
  // A size or angle edit can move a fillet far away from its original pick.
  function smooth(body: string, id: number, curves: string[], edges: Vec[], r = round) {
    const edge_names = ["start", "top"].flatMap((end) =>
      curves.map((c) => "F" + id + ":side:" + c + "|F" + id + ":" + end),
    );
    if (r !== "0")
      design.feature("fillet", body + " rounds", { body, radius: r, turn: "auto", edges, edge_names });
  }
  function trim(body: string, corner: string[], length: string, depth: string, h: string) {
    design.feature("box", body + " trim", {
      operation: "cut",
      participants: [body],
      corner,
      length,
      width: depth,
      height: h,
    });
  }
  const footDrop = "(" + joint + " - (" + foot + "))";
  const band = fit.hasStem ? stem : f.style === "cutout" ? width + " + 8" : width + " + 2*" + border;
  function root() {
    if (!bend) return;
    const blank = () =>
      section(bend!.width, depthOut, fillet, band, t, round, [0, -depthOut / 2], "0", "-" + t + "/2");
    if (!fit.attached) {
      const root = part("foot");
      extrude(root, blank(), horizontal("-" + footDrop), footDrop);
      place(root);
    }
    const body = part("bend");
    design.feature("revolve", body, {
      operation: "new_body",
      body_names: [body],
      requested_body_names: [body],
      sketch: sketch(body, blank(), horizontal("0")),
      axis: { type: "line", origin: [0, "-" + pivot, 0], dir: [1, 0, 0] },
      angle,
      convention: "sketch_normal",
      join_profile_arcs: true,
      profiles: { type: "all" },
    });
    place(body);
  }
  function tiltGrip(body: string) {
    if (bend) move(body, along, angle, xyz(pivot, joint), ["0", "0", "0"]);
    join("Base grid", body);
  }
  function lip(high: string) {
    if (!tab) return;
    const length = param("Tab length", tab.length);
    const thickness = tab.matched
      ? f.style === "disc" || f.style === "cutout"
        ? t
        : border
      : param("Tab thickness", tab.thickness);
    let inner = String(tab.inner),
      depth = length + " + " + (tab.outer - tab.length - tab.inner);
    if (bend) {
      const seat = f.style === "cutout" ? "0" : `min(min(${border}/2,${thickness}*0.4),1.5)`;
      const out = `${pivot} - (${pivot} - ${t}/2)*cos(${angle}) + ((${high}) - ${seat})*sin(${angle})`;
      inner = dim("TabStart", out + " - " + t + "/2");
      depth = length + " + " + t;
      const r = f.style === "cutout" ? "0" : round;
      high = `(${pivot} - ${r})*sin(${angle}) + ((${high}) - ${r})*cos(${angle}) + ${r}`;
    }
    const level = dim("TabTop", high);
    const size = dim("TabWidth", tab.width);
    const edge = tab.edge ? dim("TabFillet", tab.edge) : "0";
    const corner = tab.edge ? Math.min(tab.width / 2 - 0.05, tab.edge + 0.5) : 0;
    for (const [i, center] of tab.centers.entries()) {
      const body = part("tab " + (i + 1));
      const s = section(
        tab.width,
        tab.outer - tab.inner,
        corner,
        size,
        depth,
        String(corner),
        [center, -(tab.outer + tab.inner) / 2],
        String(center),
        `-(${inner}) - (${depth})/2`,
      );
      const id = extrude(body, s, horizontal(level + " - " + thickness), thickness);
      smooth(
        body,
        id,
        ["l3"],
        [tab.low, tab.high].map((v) => [center, -tab.inner, v - (fit.attached?.height ?? 0)] as Vec),
        edge,
      );
      place(body);
    }
  }
  return { root, tiltGrip, lip, round, head };
  function head() {
    const drop = bend || fit.attached ? "0" : footDrop;
    const extra = bend || fit.attached ? 0 : baseHeight;
    if (fit.pull) {
      const body = part("pull");
      const path = pullProfile(fit.height + fit.border + extra, fit.border, fit.bendRadius, fit.pull.angle);
      const s = arm(path, fit.border / 2, -extra - fit.border, {
        x: border + "/2",
        y: "-" + drop + " - " + border,
        half: border + "/2",
        cx: radius + " + " + border,
        cy: height,
        r: radius,
        tangent: "180",
        angle,
      });
      // Plane X points outward (-Y), plane Y up. Extrude along -X.
      const id = extrude(
        body,
        s,
        { type: "offset", base: plane([0, 0, 0], [-1, 0, 0]), distance: "-" + width + "/2" },
        width,
      );
      smooth(
        body,
        id,
        ["l2"],
        [1, -1].map((i) => [(i * fit.width) / 2, 0, (fit.height - extra - fit.border) / 2] as Vec),
      );
      trim(
        body,
        ["-(" + width + ")", "-" + border + " - 1", "-" + drop + " - 2*" + border],
        "2*" + width,
        border + " + 2",
        "2*" + border,
      );
      place(body);
      lip(height + " + (" + radius + " + " + border + "/2)*sin(min(90," + angle + ")) + " + border + "/2");
      return;
    }
    const main = part("stem");
    const length =
      f.style === "disc"
        ? width + "/2"
        : f.style === "hooks"
          ? "0"
          : f.style === "vee"
            ? headSize + " - " + border + "/2"
            : border + "/2";
    const post = section(
      fit.stemWidth,
      depthOut,
      fillet,
      stem,
      t,
      round,
      [0, -depthOut / 2],
      "0",
      "-" + t + "/2",
    );
    extrude(main, post, horizontal("-" + drop), height + " + " + length + " + " + drop);
    const cap = part("head");
    let high = height + " + " + border;
    if (fit.circular) {
      const s = new Profile(),
        center = s.point([0, fit.height + fit.width / 2], { x: "0", y: height + " + " + width + "/2" });
      function circle(size: number, expr: string) {
        const c = s.curve("circle", { c: center, r: size / 2 });
        s.constrain("diameter", { c, value: size, param: design.dimensionParam(expr) });
      }
      circle(fit.width, width);
      if (f.style === "ring") circle(fit.width - 2 * fit.border, width + " - 2*" + border);
      const id = extrude(cap, s, face, t, ["c1"]);
      const edges: Vec[] = [];
      for (const y of [0, -depthOut]) {
        edges.push([0, y, fit.height + fit.width]);
        if (f.style === "ring") edges.push([0, y, fit.height + fit.width - fit.border]);
      }
      smooth(cap, id, f.style === "ring" ? ["c1", "c2"] : ["c1"], edges);
      high = height + " + " + width;
    } else if (f.style === "tee") {
      const r = param("Radius", fit.radius);
      const s = section(
        fit.width,
        fit.border,
        fit.radius,
        width,
        border,
        r,
        [0, fit.height + fit.border / 2],
        "0",
        height + " + " + border + "/2",
      );
      const id = extrude(cap, s, face, t);
      const edges: Vec[] = [];
      for (const y of [0, -depthOut]) {
        if (fit.radius) edges.push([0, y, fit.height + fit.border]);
        else
          edges.push(
            [0, y, fit.height],
            [fit.width / 2, y, fit.height + fit.border / 2],
            [0, y, fit.height + fit.border],
            [-fit.width / 2, y, fit.height + fit.border / 2],
          );
      }
      smooth(cap, id, fit.radius ? ["l3"] : ["l1", "l2", "l3", "l4"], edges);
    } else {
      high = height + " + " + headSize;
      const curl = fit.hook ? param("Curl radius", fit.curlRadius) : "";
      const turn = fit.hook ? param("Arc angle", fit.hook.angle) : "";
      const cx = fit.hook ? dim("HookX", width + "/2 - " + border + " - " + curl) : "";
      const cy = fit.hook ? dim("HookY", headSize + " - " + border + " - " + curl) : "";
      const tangent = fit.hook
        ? dim(
            "HookTangent",
            `90 + (atan2(${cy}, ${cx}) + asin((${curl} + ${border}/2)/sqrt(${cx}*${cx} + ${cy}*${cy})))/(1 deg)`,
          )
        : "";
      if (fit.hook && tab) {
        const crown = "max(90, " + tangent + " - " + turn + ")";
        high =
          height +
          " + " +
          cy +
          " + (" +
          curl +
          " + " +
          border +
          "/2)*sin(" +
          crown +
          ") + " +
          border +
          "/2";
      }
      const run = "(" + width + " - " + border + ")/2",
        rise = "(" + headSize + " - " + border + ")",
        start = height + " + " + border + "/2";
      const slope = fit.hook ? "" : dim("ArmAngle", "atan2(" + rise + "," + run + ")/(1 deg)");
      const dy = fit.headHeight - fit.border;
      const dx = (fit.width - fit.border) / 2;
      const base = fit.height + (fit.hook ? 0 : fit.border / 2);
      const arms = [];
      for (const sign of [-1, 1]) {
        const body = sign === 1 ? cap : part("left arm");
        const s = fit.hook
          ? arm(fit.hook, 0, base, {
              x: "0",
              y: height,
              cx,
              cy: height + " + " + cy,
              half: border + "/2",
              r: curl,
              tangent,
              angle: turn,
            })
          : capsule(
              [0, base],
              [dx, base + dy],
              fit.border / 2,
              ["0", start],
              [run, start + " + " + rise],
              border + "/2",
              slope,
            );
        const id = extrude(body, s, face, t);
        const line = s.curves.find((e) => e.type === "line")!;
        const [a, b] = [line.a, line.b].map((i) => s.points[Number(i)].pos);
        smooth(
          body,
          id,
          ["l1"],
          [0, -depthOut].map((y) => [(a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2] as Vec),
        );
        trim(body, ["-(" + width + ")", "-" + t + " - 1", "-1"], width, t + " + 2", high + " + 2");
        if (sign < 0) move(body, [0, 0, 1], "180", [0, 0, 0], ["0", "-" + t, "0"]);
        arms.push(body);
      }
      join(cap, arms[0]);
      if (!fit.hook) {
        const bridge = part("crossbar");
        const bridgeId = extrude(
          bridge,
          capsule(
            [-dx, base + dy],
            [dx, base + dy],
            fit.border / 2,
            ["-" + run, start + " + " + rise],
            [run, start + " + " + rise],
            border + "/2",
            "0",
          ),
          face,
          t,
        );
        smooth(
          bridge,
          bridgeId,
          ["l2"],
          [0, -depthOut].map((y) => [0, y, fit.height + fit.headHeight] as Vec),
        );
        join(cap, bridge);
        const notch = part("V opening");
        const s = new Profile();
        const points = [
          [0, base],
          [2 * dx, base + 2 * dy],
          [-2 * dx, base + 2 * dy],
        ].map((v, i) =>
          s.point(v as Pt, {
            x: i === 0 ? "0" : (i === 1 ? "2*" : "-2*") + run,
            y: i === 0 ? start : start + " + 2*" + rise,
          }),
        );
        points.forEach((a, i) => s.curve("line", { a, b: points[(i + 1) % 3] }));
        design.feature("extrude", notch, {
          sketch: sketch(notch, s, face),
          operation: "cut",
          targets: [main],
          profiles: { type: "all" },
          extent: { distance: t, direction: "positive", convention: "total_distance" },
        });
      }
    }
    join(main, cap);
    place(main, true);
    lip(high);
  }
}

type Pair = [string, string];
function capsule(start: Pt, end: Pt, r: number, aExpr: Pair, bExpr: Pair, half: string, slope: string) {
  const s = new Profile(),
    a = s.point(start, { x: aExpr[0], y: aExpr[1] }),
    b = s.point(end, { x: bExpr[0], y: bExpr[1] });
  const angle = Math.atan2(end[1] - start[1], end[0] - start[0]);
  function side(p: Pt, k: number) {
    const [x, y] = p === start ? aExpr : bExpr;
    return s.point([p[0] - k * r * Math.sin(angle), p[1] + k * r * Math.cos(angle)], {
      x: `${x} - (${k})*${half}*sin(${slope})`,
      y: `${y} + (${k})*${half}*cos(${slope})`,
    });
  }
  const i = side(start, 1),
    j = side(start, -1),
    k = side(end, -1),
    l = side(end, 1);
  s.curve("arc", { a: i, b: j, c: a });
  s.curve("line", { a: j, b: k });
  s.curve("arc", { a: k, b: l, c: b });
  s.curve("line", { a: l, b: i });
  return s;
}

// Circular strokes share tangencies across the straight leg, curl and tip.
// Use the original hook profile for initial coordinates, then regenerate
// from the editable radius and angles in SolidCraft.
function arm(
  profile: HookProfile,
  x: number,
  y: number,
  d: {
    x: string;
    y: string;
    cx: string;
    cy: string;
    half: string;
    r: string;
    tangent: string;
    angle: string;
  },
) {
  const s = new Profile();
  const { root, inside, end, outside } = hookArcs(profile);
  const point = ([a, b]: Pt, [u, v]: Pair) => s.point([a + x, b + y], { x: u, y: v });
  const radial = ([a, b]: Pair, r: string, angle: string): Pair => [
    `${a} + (${r})*cos(${angle})`,
    `${b} + (${r})*sin(${angle})`,
  ];
  const start: Pair = [d.x, d.y],
    center: Pair = [d.cx, d.cy];
  const turn = d.tangent + " - " + d.angle;
  const tip = radial(center, d.r + " + " + d.half, turn);
  const first = point(root(0), radial(start, d.half, d.tangent));
  let last = first;
  function arc(c: number, to: Pt, expr: Pair, reverse = false) {
    const b = point(to, expr);
    s.curve("arc", reverse ? { a: b, b: last, c } : { a: last, b, c });
    last = b;
  }
  arc(point([0, 0], start), root(1), radial(start, "-" + d.half, d.tangent));
  const line = point(inside(0), radial(center, d.r, d.tangent));
  s.curve("line", { a: last, b: line });
  last = line;
  const axis = profile.angle ? point(profile.center, center) : 0;
  if (profile.angle) arc(axis, inside(1), radial(center, d.r, turn), true);
  const outer = d.r + " + 2*" + d.half;
  arc(point(profile.tipAt(profile.angle), tip), end(1), radial(center, outer, turn));
  if (profile.angle) arc(axis, outside(1), radial(center, outer, d.tangent));
  s.curve("line", { a: last, b: first });
  return s;
}
