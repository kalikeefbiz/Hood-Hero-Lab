import { arcWeights } from "./bends.mjs";
import { neckline } from "./neck.mjs";
import {
  v,
  axisZ,
  tau,
  PI,
  sin,
  cos,
  abs,
  spow,
  max,
  min,
  mix,
  arc,
  bell,
  ease,
  color,
  shade,
  weights,
  profile,
  frame,
  spline,
  stitch,
} from "./surface.mjs";

// Off the hip, in fractions of the shoulder-to-hem measurement.
// Half breadth, depth, sagittal offset. The back rides over the shoulder blades.
const cut = profile([
  [0, 0.195, 0.146, 0.021],
  [0.012, 0.199, 0.148, 0.021],
  [0.083, 0.2, 0.147, 0.021],
  [0.096, 0.208, 0.151, 0.021],
  [0.144, 0.216, 0.15, 0.021],
  [0.24, 0.206, 0.144, 0.023],
  [0.38, 0.195, 0.139, 0.021],
  [0.5, 0.2, 0.14, 0.017],
  [0.62, 0.217, 0.146, 0.013],
  [0.75, 0.231, 0.152, 0.01],
  [0.833, 0.235, 0.148, 0.011],
  [0.9, 0.22, 0.136, 0.012],
  [0.95, 0.187, 0.118, 0.012],
  [1, 0.105, 0.088, 0.022],
]);
const sleeveCut = profile([
  [0, 0.017],
  [0.023, 0.061],
  [0.068, 0.083],
  [0.135, 0.086],
  [0.25, 0.085],
  [0.385, 0.076],
  [0.45, 0.074],
  [0.51, 0.074],
  [0.565, 0.075],
  [0.65, 0.073],
  [0.79, 0.069],
  [0.848, 0.071],
  [0.889, 0.068],
  [0.901, 0.06],
  [0.913, 0.05],
  [0.99, 0.045],
  [1, 0.042],
]);
function torsoSkin(p, t) {
  const side = p.x > 0 ? "_l" : "_r";
  let w = weights("pelvis", "spine_01", ease(0.04, 0.31, t));
  w = weights(w, "spine_02", ease(0.255, 0.406, t));
  w = weights(w, "spine_03", ease(0.36, 0.66, t));
  const arm = ease(0.08, 0.231, abs(p.x)) * ease(0.59, 0.88, t);
  w = weights(
    w,
    "clavicle" + side,
    ease(0.033, 0.172, abs(p.x)) * ease(0.66, 0.94, t) * 0.61 + arm * 0.2,
  );
  w = weights(w, "deltoid1" + side, arm * 0.49);
  return w;
}
const fold = (d, r) => bell(d + r * 0.9, r * 1.1) - 0.86 * bell(d, r * 0.63);
export function jacket(a) {
  const { height, waist, build, outer, rib, fleece: f, silver } = a;
  const backHem = waist - (a.player ? 0.036 : a.mookie ? 0.063 : 0.041);
  const top = height + 0.049;
  const ySpan = top - backHem;
  const opening = (t) =>
    a.mookie
      ? 0
      : 0.285 +
        0.039 * sin(t * 6 + 0.8) +
        0.34 * ease(0.63, 1, t) +
        0.065 * ease(0.23, 0, t);
  // Shared panel sampler. Pocket bags, zipper, piping and the tee follow the
  // same cut, including the diagonal drape cast from each armhole.
  function cloth(angle, t, inset = 0) {
    const x = sin(angle),
      z = cos(angle);
    const [w, d, centre] = cut(t);
    const front = ease(0, 0.74, z),
      back = ease(-0.1, -0.82, z);
    const side = abs(x);
    const belt = ease(0.082, 0.114, t),
      selvage = belt * ease(0.98, 0.82, t);
    const yShift =
      0.009 * sin(angle * 2 + 0.3) + 0.004 * x + 0.012 * front - 0.008 * back;
    const long =
      0.005 * sin(9 * angle + 0.89 * sin(6 * t)) +
      0.003 * cos(14 * angle + t * 6) +
      0.0015 * sin(25 * angle + 11 * t);
    const tuck =
      0.009 * fold(t - 0.14 - 0.043 * x + 0.025 * cos(2 * angle), 0.025) +
      0.007 * fold(t - 0.216 - 0.032 * sin(3 * angle + 6 * t), 0.026) +
      0.008 *
        fold(t - 0.324 + 0.112 * x + 0.013 * cos(6 * angle), 0.03) *
        (0.23 + side) +
      0.006 *
        fold(t - 0.493 - 0.147 * x - 0.021 * cos(4 * angle), 0.029) *
        (0.12 + side) +
      0.009 *
        fold(t - 0.621 + 0.093 * side + 0.012 * sin(4 * angle), 0.027) *
        side +
      0.0075 *
        fold(t - 0.74 - 0.11 * (side - 0.5), 0.032) *
        (0.18 + side * side) +
      0.004 * fold(t - 0.82 - 0.095 * x, 0.03) * back;
    const displacement =
      0.012 * ease(0.28, 0.12, t) +
      selvage * (long + tuck + 0.0022 * sin(23 * t + 3 * x) * x) +
      0.0027 * bell(t - 0.095, 0.009) +
      inset;
    const p = v(
      spow(x, 0.91) * (w * build + displacement),
      backHem +
        ySpan * t +
        yShift * (1 - ease(0.51, 0.94, t)) -
        0.016 * side * ease(0.78, 1, t) -
        (a.mookie ? 0.028 : 0.043) * front * ease(0.875, 1, t),
      centre +
        spow(z, 0.91) * (d * build + displacement) +
        0.009 * front * bell(t - 0.75, 0.095) * side -
        0.011 * back * bell(t - 0.79, 0.17) * bell(side - 0.52, 0.24),
    );
    const fade =
      0.93 +
      0.105 * side +
      0.06 * sin(9 * angle + t * 9) +
      0.045 * cos(5 * angle - t * 16) -
      0.08 * bell(t - 0.095, 0.011) -
      0.12 * bell(t - 0.662, 0.115) * side ** 6;
    const c = shade(t < 0.092 ? rib : outer, fade + selvage * tuck * 6);
    return stitch(p, torsoSkin(p, t), c, [angle * 0.19, t * 0.596]);
  }

  function cotton(angle, t) {
    const u = 0.01 + t * 0.87;
    const s = cloth(angle, u, -0.027 + 0.019 * ease(0.057, 0, t));
    s.p.y -= 0.025 * (1 - t);
    s.p.z +=
      cos(angle) *
      (0.0035 * sin(12 * t + 2.1 * angle) +
        0.0045 * fold(t - 0.295 - 0.151 * sin(angle), 0.03));
    s.p.y += 0.007 * cos(angle * 3 - t * 2.7) * ease(0.01, 0.18, t);
    s.c = shade(
      a.tee,
      0.965 +
        sin(angle * 17 + 3 * t) * 0.055 +
        0.09 * fold(t - 0.33 - 0.21 * sin(angle), 0.035),
    );
    return s;
  }
  // Centre panel runs the full height, the wraparound tail is only needed
  // below the jacket. Its bottom is turned under instead of a paper cut.
  f.grid(16, 28, (u, t) => {
    const s = cotton((u - 0.5) * (1 + 0.5 * ease(0.53, 0.91, t)), t);
    if (t < 0.15) s.p.z += 0.011 * bell(t - 0.069, 0.053) * bell(u - 0.5, 0.26);
    return s;
  });
  f.grid(
    36,
    5,
    (u, t) => {
      const tail = cotton(u * tau, 0);
      const hem = cloth(u * tau, 0.022, -0.022);
      tail.p.lerp(hem.p, t);
      tail.w = weights(tail.w, hem.w, t);
      return tail;
    },
    { closed: true },
  );
  f.cord((u) => cotton(u * tau, 0.014), 0.0022, 36, 4);
  const rows = [
    0,
    0.009,
    0.061,
    0.082,
    0.091,
    0.1,
    ...Array.from({ length: 37 }, (_, j) => 0.114 + (j * 0.886) / 36),
  ];
  f.grid(
    42,
    rows.length - 1,
    (u, _, i, j) => {
      const t = rows[j],
        edge = opening(t);
      return cloth(edge + (tau - 2 * edge) * u, t);
    },
    { closed: a.mookie },
  );
  if (!a.mookie) {
    // Inside facings stay dark at glancing angles.
    for (const side of [1, -1]) {
      f.grid(
        3,
        30,
        (u, t) => {
          const s = cloth(
            side * (opening(t) + 0.012 * u),
            t,
            -0.027 * u * ease(1, 0.86, t),
          );
          s.c = shade(outer, 0.54);
          return s;
        },
        { flip: side === -1 },
      );
      f.cord((t) => cloth(side * (opening(t) + 0.036), t, 0.001), 0.003, 32, 5);
      silver.cord(
        (t) => {
          const s = cloth(side * opening(t), t, 0.002);
          s.c = color(0x9f968b, t < 0.98 ? 0.63 : 0.92);
          return s;
        },
        0.0023,
        44,
        5,
      );
    }
    const tab = cloth(-opening(0.026), 0.026, 0.005);
    silver.ovum(tab.p, [0.006, 0.013, 0.004], tab.w, color(0xc2bcb7), 6, 4);
  }
  for (const side of [1, -1]) {
    // Dart in the front pocket; each seam tracks the top and bottom easing.
    const pocket = (u, v) => {
      const t = 0.104 + 0.282 * v;
      const edge = opening(t) + 0.031;
      const angle = mix(edge, 1.206 - 0.524 * v + 0.046 * sin(PI * v), u);
      const s = cloth(
        side * angle,
        t,
        0.005 + 0.006 * sin(u * PI) * sin(v * PI) + 0.004 * u ** 6,
      );
      s.c = shade(outer, 0.84 + 0.13 * v + 0.14 * sin((u - v) * 5));
      return s;
    };
    f.grid(9, 10, pocket, { flip: side < 0 });
    f.cord((t) => pocket(1, t), 0.004, 12, 5);
    f.cord((t) => pocket(t, 1), 0.0023, 12, 4);
    f.cord(
      (t) => cloth(side * (PI * 0.505 + 0.035 * sin(t * 3)), t * 0.62, 0.0001),
      0.0026,
      18,
      4,
    );
    sleeve(a, side);
  }
  collar(a, cloth, cotton, opening);
  if (a.mookie) a.printPanel = cloth;
}

function sleeve(a, side) {
  const suffix = side > 0 ? "_l" : "_r";
  const shoulder = a.p("upperarm" + suffix),
    elbow = a.p("lowerarm" + suffix),
    wrist = a.p("hand" + suffix);
  // Transport the sleeve section along the actual, bent rest arm. The bias
  // in the two intermediates leaves the back of the elbow full.
  const path = spline([
    shoulder.clone().add(v(-0.053 * side, 0.054, -0.006)),
    shoulder.clone().add(v(0.039 * side, -0.041, -0.005)),
    shoulder
      .clone()
      .lerp(elbow, 0.64)
      .add(v(0.004 * side, 0, -0.007)),
    elbow.clone().add(v(0.002 * side, -0.005, 0.004)),
    elbow.clone().lerp(wrist, 0.335),
    elbow.clone().lerp(wrist, 0.736),
    wrist.clone().lerp(elbow, 0.015),
  ]);
  const armAxis = elbow.clone().sub(shoulder).normalize();
  const forearmAxis = wrist.clone().sub(elbow).normalize();
  const section = (u, t) => {
    const center = path(t);
    const tangent = armAxis
      .clone()
      .lerp(forearmAxis, ease(0.365, 0.645, t))
      .normalize();
    const [x, z] = frame(tangent, axisZ);
    const angle = u * tau;
    const along = sin(angle) * side,
      front = cos(angle);
    const s = sin(PI * t);
    const core = ease(0.02, 0.19, t) * ease(0.92, 0.872, t);
    // Compression bunches on the inside bend. Long shallow tension folds
    // continue down from the sleeve head and separate the two materials.
    const crease =
      core *
      (0.006 * fold(t - 0.276 - 0.064 * along, 0.023) +
        0.005 * fold(t - 0.345 + 0.053 * along, 0.025) +
        0.006 * fold(t - 0.421 - 0.045 * along, 0.031) * (0.85 + 0.48 * front) +
        0.006 * fold(t - 0.501 + 0.057 * along, 0.032) * (0.8 + 0.56 * front) +
        0.0049 * fold(t - 0.562 - 0.034 * along, 0.023) +
        0.004 * fold(t - 0.663 - 0.067 * along, 0.03) +
        0.005 * fold(t - 0.775 + 0.047 * along + 0.016 * front, 0.021) +
        0.0085 * fold(t - 0.857 - 0.016 * along, 0.016) +
        0.0032 * sin(4 * angle + 6 * t) +
        0.0018 * sin(6 * angle - 10 * t) +
        0.0015 * cos(11 * angle + 14 * t));
    const r = sleeveCut(t)[0] * (a.mookie ? 1.09 : a.deuce ? 1.04 : 1) + crease;
    const p = center
      .addScaledVector(x, r * sin(angle) * (1 + 0.029 * s))
      .addScaledVector(z, r * front * (1 + 0.1 * bell(t - 0.19, 0.213)));
    const outside = ease(0.12, 0.29, abs(p.x));
    const cap = ease(0.008, 0.267, t + 0.048 * (outside - 0.5));
    let w = arcWeights("deltoid", suffix, 0.083 + 0.917 * cap);
    w = weights(w, "upperarm_twist" + suffix, ease(0.24, 0.365, t));
    if (t >= 0.365) w = arcWeights("elbow", suffix, ease(0.365, 0.645, t));
    w = weights(w, "lowerarm_twist" + suffix, ease(0.65, 0.917, t));
    w = weights(w, "hand" + suffix, ease(0.93, 1, t) * 0.33);
    const c = shade(
      t > 0.911 ? a.rib : a.outer,
      0.99 +
        crease * 10 +
        0.065 * sin(t * 13 + angle * 4) -
        0.16 * bell(t - 0.902, 0.013),
    );
    const sample = stitch(p, w, c, [u * 0.533, t * 0.686]);
    const pinch = bell(t - 0.498, 0.103);
    // Deep flexion gathers the inside and draws taut over the elbow.
    const foldIn =
      (0.0075 * sin((t - 0.5) * 108 + along * 2.7) - 0.007) *
      ease(-0.17, 0.82, front);
    sample.flex = {
      side,
      delta: x
        .clone()
        .multiplyScalar(0.006 * sin(angle) * pinch)
        .addScaledVector(z, pinch * (foldIn - 0.004)),
    };
    return sample;
  };
  const rows = [
    0,
    0.026,
    0.052,
    ...Array.from({ length: 35 }, (_, i) => 0.071 + (i * 0.804) / 34),
    0.89,
    0.903,
    0.913,
    0.923,
    0.982,
    0.997,
    1,
  ];
  a.fleece.grid(18, rows.length - 1, (u, _, i, j) => section(u, rows[j]), {
    closed: true,
  });
  a.fleece.cord((u) => section(u, 0.132), 0.0023, 22, 4);
  a.fleece.cord((u) => section(u, 0.91), 0.0023, 20, 4);
  a.fleece.cord((u) => section(u, 0.996), 0.0021, 18, 4);
  a.fleece.grid(
    18,
    2,
    (u, t) => {
      const s = section(u, 1);
      s.p.lerp(wrist, t * 0.61);
      s.c = shade(a.rib, 0.45);
      return s;
    },
    { closed: true },
  );
}

function collar(a, cloth, cotton, opening) {
  const h = a.height,
    b = a.build,
    hood = a.fleece;
  const hoodPivot = v(0, h + 0.04, -0.092);
  a.bone("hoodFold", "spine_03", hoodPivot);
  // A single fabric cross section continues out of the jacket's actual
  // neckline. Both folds and the turned-under ends share its weights. The
  // outer pouch responds to acceleration while the front stays on the yoke.
  const start = a.mookie ? 0.38 : opening(1);
  const cowl = (u, t) => {
    const angle = mix(start, tau - start, u),
      x = sin(angle),
      z = cos(angle);
    const side = abs(x),
      rear = ease(0.53, -0.99, z),
      end = ease(0.16, 0, Math.min(u, 1 - u));
    const base = cloth(angle, 1);
    const lift = 0.034 + 0.038 * rear + 0.005 * x - 0.022 * end;
    const edge = v(
      x * (0.143 + 0.024 * rear) * b,
      h + lift + 0.022 * side,
      0.016 + z * (0.145 + 0.024 * rear) * b,
    );
    const bottom = v(
      x * (0.171 - 0.027 * rear) * b,
      h - 0.06 - 0.121 * rear + 0.031 * side + 0.01 * x,
      0.013 + z * (0.144 + 0.026 * rear) * b,
    );
    const f = ease(0.0, 0.38, t);
    const p = base.p
      .clone()
      .lerp(edge, f)
      .lerp(bottom, ease(0.36, 0.994, t));
    const volume = sin(t * PI);
    const roll =
      (0.009 * bell(t - 0.46, 0.071) +
        0.016 * bell(t - 0.69 + 0.031 * x, 0.107) -
        0.008 * bell(t - 0.565, 0.072) +
        0.013 * bell(t - 0.899, 0.075)) *
      (1 - 0.62 * end);
    const rumple =
      (0.011 * sin(5 * angle + 3 * t) + 0.004 * cos(9 * angle + t * 6)) *
      volume;
    p.x += x * (roll + rumple + 0.012 * volume);
    p.y +=
      volume * (0.012 * cos(angle * 4 + 3 * t) + 0.008 * sin(angle * 2 + 1.2)) +
      0.005 * bell(t - 0.36, 0.072);
    p.z += z * (roll + rumple + 0.012 * volume) - 0.012 * rear * volume;
    // Pull the rim back into each zipper stop. This removes the sharp
    // cut across the throat when one shoulder travels across the chest.
    const gather = ease(0.087, 0, Math.min(u, 1 - u));
    const stop = cloth((u > 0.5 ? -1 : 1) * opening(0.943), 0.943, 0.003);
    if (a.mookie)
      stop.p.set((u > 0.5 ? -1 : 1) * 0.024 * b, h - 0.008, 0.145 * b);
    p.lerp(stop.p, gather * (0.76 + 0.22 * t));
    let w = weights(
      base.w,
      "clavicle" + (x > 0 ? "_l" : "_r"),
      0.25 * side * volume,
    );
    w = weights(w, "hoodFold", rear * ease(0.2, 0.82, t) * 0.9);
    w = weights(w, stop.w, gather);
    const c = shade(
      a.outer,
      0.38 +
        0.62 * ease(0.24, 0.4, t) +
        roll * 7 +
        0.04 * cos(7 * angle + 4 * t),
    );
    return stitch(p, w, c, [u * 0.94, t * 0.436]);
  };
  hood.grid(42, 22, cowl, { flip: true });
  for (const endpoint of [0, 1]) {
    hood.grid(
      3,
      22,
      (u, t) => {
        const s = cowl(endpoint, t);
        const a = cowl(endpoint, 0),
          b = cowl(endpoint, 1);
        s.p.lerp(a.p.lerp(b.p, t), u);
        s.c.multiplyScalar(0.77);
        return s;
      },
      { flip: endpoint === 1 },
    );
  }
  hood.cord((u) => cowl(u, 0.36), 0.0041, 42, 6);
  hood.cord((t) => cowl(0.5, t), 0.0027, 23, 4);
  // Connect the facing to the undershirt. The left and right bones must
  // have zero influence at the sternum, including during an arm reach.
  hood.grid(
    42,
    6,
    (u, t) => {
      const theta = mix(opening(1), tau - opening(1), u);
      const o = cloth(theta, 1),
        i = cloth(theta, 0.95, -0.015);
      const lining = o.p.clone().lerp(i.p, t);
      lining.z -= 0.014 * ease(0, 0.53, cos(theta)) * sin(PI * t);
      return stitch(lining, weights(o.w, i.w, t), shade(a.outer, 0.37));
    },
    { flip: true },
  );
  function crew(u, t) {
    const angle = u * tau;
    const outer = cotton(angle, 1),
      inner = neckline(a, u);
    outer.p.lerp(inner.p, t * 0.986);
    outer.w = weights(outer.w, inner.w, t);
    outer.c = shade(a.tee, 0.93 + 0.027 * sin(7 * angle));
    return outer;
  }
  hood.grid(30, 7, crew, { closed: true });
  hood.cord((u) => crew(u, 0.86), 0.0056, 32, 6);
  // Cord roots, tips and pendant are independently articulated.
  for (const side of [-1, 1]) {
    const anchor = cowl(side > 0 ? 0.02 : 0.98, 0.395);
    const root = anchor.p;
    root.z += 0.007;
    const name = "drawstring" + (side > 0 ? "_l" : "_r");
    a.bone(name, "spine_03", root);
    const length = (side > 0 ? 0.216 : 0.177) + (a.deuce ? 0.024 : 0);
    const c = (t) => {
      const p = root
        .clone()
        .add(
          v(
            side * (0.002 + 0.012 * sin(t * 3) + 0.009 * t),
            -length * t,
            0.018 * ease(0, 0.38, t) + 0.005 * sin(6 * t),
          ),
        );
      return stitch(
        p,
        weights(anchor.w, name, ease(0, 0.33, t)),
        shade(a.outer, 1.22),
      );
    };
    hood.cord(c, 0.00365, 14, 5);
    const tip = c(1);
    a.silver.ovum(root, [0.009, 0.009, 0.004], anchor.w, color(0x9d968a), 9, 4);
    a.silver.ovum(tip.p, [0.0036, 0.013, 0.0036], name, color(0xe5ded0), 7, 4);
  }
  const jewelry = a.silver;
  a.bone("pendant", "spine_03", v(0, h, 0.141));
  // Drape over the actual neckline. Once outside the front panel the
  // cord inherits the cloth at that point, including its shoulder motion.
  const chain = (t) => {
    const k = 2 * t - 1,
      s = abs(k),
      side = Math.sign(k);
    let panel;
    if (a.mookie) {
      panel = cloth(
        k * (0.43 + 0.28 * s * s),
        0.752 + 0.235 * s ** 1.45,
        0.007,
      );
    } else if (s < 0.48) {
      panel = cotton(
        k * 0.605,
        mix(a.player ? 0.831 : 0.792, 1, (s / 0.48) ** 1.45),
      );
      panel.p.z += 0.012;
    } else {
      const tt = (s - 0.48) / 0.52;
      panel = crew((side * (0.2904 + 0.66 * tt + 0.53 * tt * tt)) / tau, tt);
      panel.p.z += 0.012 * (1 - tt) + 0.008 * sin(PI * tt);
      panel.p.y += 0.011 * tt;
      panel.p.x += side * 0.002 * tt;
    }
    panel.w = weights(panel.w, "pendant", 1 - ease(0.13, 0.63, s));
    panel.c = color(a.deuce ? 0xdaae6b : 0xd5d5d8);
    return panel;
  };
  for (const side of [-1, 1]) {
    const end = chain(side === 1 ? 1 : 0);
    const buried = spline([
      end.p,
      v(side * 0.068 * b, h + 0.018, 0.008),
      v(side * 0.055 * b, h + 0.024, -0.046),
      v(0, h + 0.035, -0.054),
    ]);
    jewelry.cord((t) => stitch(buried(t), end.w, end.c), 0.0037, 14, 5);
  }
  jewelry.cord(chain, 0.0037, 36, 5);
  for (let j = 0; j <= 38; j++) {
    const s = chain(j / 38);
    jewelry.ovum(
      s.p,
      [0.0048, 0.0044, 0.0048],
      s.w,
      shade(s.c, j % 2 ? 1 : 0.6),
      5,
      3,
    );
  }
  if (!a.player) {
    const centre = chain(0.5);
    centre.p.y -= 0.018;
    jewelry.ovum(centre.p, [0.021, 0.023, 0.006], "pendant", centre.c, 8, 4);
  }
}
