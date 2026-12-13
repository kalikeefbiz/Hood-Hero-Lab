import { arcWeights } from "./bends.mjs";
import {
  v,
  tau,
  PI,
  sin,
  cos,
  abs,
  max,
  min,
  mix,
  bell,
  ease,
  color,
  shade,
  weights,
  profile,
  stitch,
} from "./surface.mjs";

const straight = profile([
  [0, 0.073, 0.09],
  [0.019, 0.073, 0.09],
  [0.05, 0.07, 0.079],
  [0.093, 0.073, 0.081],
  [0.137, 0.067, 0.074],
  [0.22, 0.067, 0.074],
  [0.304, 0.072, 0.08],
  [0.408, 0.069, 0.072],
  [0.47, 0.071, 0.081],
  [0.501, 0.071, 0.082],
  [0.532, 0.073, 0.08],
  [0.655, 0.086, 0.098],
  [0.757, 0.098, 0.112],
  [0.82, 0.102, 0.126],
  [0.91, 0.101, 0.131],
  [1, 0.092, 0.118],
]);
const relaxed = profile([
  [0, 0.098, 0.109],
  [0.019, 0.097, 0.104],
  [0.05, 0.092, 0.102],
  [0.091, 0.097, 0.109],
  [0.137, 0.097, 0.105],
  [0.231, 0.093, 0.107],
  [0.36, 0.091, 0.102],
  [0.47, 0.088, 0.101],
  [0.52, 0.092, 0.103],
  [0.65, 0.099, 0.104],
  [0.715, 0.11, 0.118],
  [0.83, 0.113, 0.13],
  [0.923, 0.109, 0.147],
  [1, 0.094, 0.13],
]);
const ridge = (d, w) => bell(d + w, w) - 1.05 * bell(d, w * 0.68);
function bind(t, pivot, side) {
  let w = weights("foot" + side, "calf_twist" + side, ease(-0.03, 0.091, t));
  w = weights(w, "calf" + side, ease(0.132, pivot - 0.126, t));
  if (t > pivot - 0.126)
    w = arcWeights("knee", side, ease(pivot + 0.126, pivot - 0.126, t));
  w = weights(w, "thigh" + side, ease(pivot + 0.126, 0.7, t));
  if (t > 0.7) w = arcWeights("seat", side, ease(0.994, 0.7, t));
  return w;
}

export function denim(a) {
  const s = a.trousers,
    legs = [];
  const rows = [
    0,
    0.008,
    0.02,
    ...Array.from({ length: 48 }, (_, i) => 0.032 + (i * 0.943) / 47),
    0.99,
    1,
  ];
  for (const side of [1, -1]) {
    const suffix = side === 1 ? "_l" : "_r";
    const foot = a.p("foot" + suffix),
      knee = a.p("calf" + suffix),
      hip = a.p("thigh" + suffix);
    const length = hip.y + 0.056 - foot.y;
    const pivot = (knee.y - foot.y) / length;
    const fork = a.player ? 0.773 : 0.731;
    // Open each leg ring along its inseam above the saddle. Both half yokes
    // share their centre vertices and pelvis blend, even at full stride.
    const panel = (u, t, raised = 0) => {
      const y = foot.y + t * length;
      const top = ease(fork, 1, t);
      const angle = (u - 0.25) * tau;
      const x = sin(angle),
        z = cos(angle),
        front = max(0, z),
        back = max(0, -z);
      let [w, d] = (a.player ? straight : relaxed)(t);
      const kneeY = t - pivot;
      const hem = ease(0.026, 0.134, t);
      const gather = ease(0.012, 0.05, t) * ease(0.29, 0.129, t);
      const fold =
        (0.012 * ridge(t - 0.059 - 0.018 * x - 0.01 * z, 0.016) +
          0.01 * ridge(t - 0.11 + 0.022 * x - 0.013 * z, 0.02) +
          0.013 * ridge(t - 0.171 + 0.043 * x + 0.017 * z, 0.02) +
          0.006 * ridge(t - 0.207 - 0.027 * x, 0.026)) *
          gather +
        (0.006 * ridge(kneeY - 0.078 + 0.045 * x, 0.026) +
          0.011 * ridge(kneeY - 0.022 - 0.04 * x, 0.019) +
          0.01 * ridge(kneeY + 0.032 + 0.044 * x, 0.022) +
          0.006 * ridge(kneeY + 0.081 - 0.048 * x, 0.034)) *
          (0.54 + 0.68 * back) +
        (0.007 * ridge(t - 0.747 + 0.046 * x, 0.022) +
          0.005 * ridge(t - 0.685 + 0.054 * x, 0.028) +
          0.004 * ridge(t - 0.619 - 0.022 * x, 0.018)) *
          (0.5 + front) +
        0.004 * ridge(t - 0.349 - 0.086 * x, 0.027) * front;
      const rumple =
        0.0025 * sin(angle * 5 + t * 12 + side) +
        0.002 * sin(angle * 8 - t * 7 + side) +
        0.0015 * cos(13 * angle) +
        fold;
      const swell =
        -0.011 * ease(0.808, 0.934, t) +
        (rumple * ease(0.91, 0.735, t) + raised) *
          mix(0.54, 1, ease(-1, -0.3, x));
      const center =
        t < pivot
          ? foot.clone().lerp(knee, t / pivot)
          : knee.clone().lerp(hip, (t - pivot) / (1 - pivot));
      const crotch = ease(fork - 0.094, fork, t);
      const xCenter = mix(abs(center.x), w, crotch);
      const bottom = ease(0.15, 0.018, t);
      d += 0.015 * bottom;
      w += 0.006 * bottom;
      const p = v(
        side *
          mix(
            xCenter + x * (w + swell),
            sin(PI * u) * ((a.mookie ? 0.204 : 0.187) + raised),
            top,
          ),
        y +
          bottom * (0.037 * front ** 2 - 0.008 * back) +
          0.003 * sin(angle * 5 + side) * gather,
        mix(
          center.z + z * (d + swell) - 0.002 * bottom,
          0.016 + cos(PI * u) * (0.127 * a.build + raised),
          top,
        ),
      );
      // At the fork, meet the other leg exactly and blend through the hip
      // rather than pulling the centre seam apart as the knees separate.
      p.x *= 1 - crotch * bell(x + 1, 0.042) * (1 - top);
      p.y += 0.007 * bell(t - 0.798, 0.14) * front;
      const bridge = crotch * ease(0.091, 0.006, abs(p.x));
      p.z = mix(p.z, mix(0.014, 0.016 + cos(PI * u) * 0.138, top), bridge);
      let wgt = bind(t, pivot, suffix);

      wgt = weights(wgt, "pelvis", bridge);
      // Worn warp: whiskers follow the cloth tension rather than world height.
      const fading =
        (0.33 * front * bell(t - 0.68, 0.133) +
          0.24 * bell(kneeY, 0.065) +
          0.16 * back * bell(t - 0.78, 0.12)) *
        (a.mookie ? 0.32 : 1);
      const wear =
        1 +
        fold * 14 +
        0.067 * sin(8 * angle + 7 * t) +
        0.04 * sin(14 * angle - 3 * t) +
        0.056 * cos(10 * t + 4 * angle + side) -
        0.14 * bell(t - 0.014, 0.009) +
        0.07 * bell(x - 1, 0.036);
      const c = shade(a.denim, wear).lerp(
        color(a.deuce ? 0x9bacb7 : 0x79777e),
        fading,
      );
      const sample = stitch(p, wgt, c, [u * 0.57, t * length]);
      const pressure = bell(kneeY, 0.091);
      sample.flex = {
        side,
        delta: v(
          0.006 * side * x,
          0,
          0.006 * front + back * (0.013 + 0.01 * sin(kneeY * 85 + x * 2.7)),
        ).multiplyScalar(pressure),
      };
      return sample;
    };
    const nodes = s.grid(
      22,
      rows.length - 1,
      (u, _, i, j) => panel(u, rows[j]),
      { flip: side < 0 },
    );
    for (let j = 0; j < rows.length; j++)
      if (rows[j] <= fork) s.seams.push([nodes(0, j), nodes(22, j)]);
    legs.push(nodes);
    const thread = (u, t, h = 0.0019) => {
      const p = panel(u, t, h);
      p.c = shade(a.denim, a.mookie ? 0.85 : 1.43);
      return p;
    };
    s.cord((t) => thread(0.503, t), 0.0024, 41, 4);
    s.cord((t) => thread(0.516, t), 0.0014, 38, 4);
    s.cord((u) => thread(u, 0.013), 0.002, 23, 4);
    s.cord((u) => thread(u, 0), 0.0038, 24, 5);
    pockets(a, panel, side);
  }
  for (let j = 0; j < rows.length; j++)
    if (rows[j] >= (a.player ? 0.773 : 0.731))
      for (const i of [0, 22]) s.seams.push([legs[0](i, j), legs[1](i, j)]);
}

function pockets(a, panel, side) {
  const fabric = a.trousers;
  const pocket = (u, v) => {
    const back = a.mookie ? 0.553 : 0.802;
    const t =
      back +
      (a.mookie ? 0.162 : 0.127) * v -
      0.026 * (1 - abs(u - 0.5) * 2) * (1 - v);
    const edge = a.mookie ? 0.379 : 0.626;
    const d = a.mookie ? 0.028 : 0.006;
    const s = panel(
      edge + u * (a.mookie ? 0.236 : 0.214) + 0.013 * v,
      t,
      0.004 + d * sin(u * PI) * sin(PI * v * 0.77),
    );
    s.c = shade(s.c, 0.805 + 0.139 * v);
    return s;
  };
  fabric.grid(8, 7, pocket, { flip: side < 0 });
  const trim = (u, v) => {
    const p = pocket(u, v);
    p.c = color(a.player ? 0x645448 : a.deuce ? 0x857c71 : 0x39373a);
    return p;
  };
  for (const u of [0.046, 0.954]) fabric.cord((v) => trim(u, v), 0.0015, 9, 4);
  fabric.cord((u) => trim(u, 0.065), 0.0017, 10, 4);
  fabric.cord((u) => trim(u, 0.982), 0.0026, 10, 4);
  if (a.mookie) {
    fabric.grid(
      10,
      4,
      (u, t) => {
        const p = panel(
          0.379 + u * 0.256,
          0.668 + t * 0.06 - 0.015 * sin(PI * u),
          0.012 + 0.022 * sin(PI * u),
        );
        p.c = shade(p.c, 0.86 + 0.13 * t);
        return p;
      },
      { flip: side < 0 },
    );
    for (const u of [0.422, 0.582]) {
      const s = panel(u, 0.674, 0.033);
      a.silver.ovum(s.p, [0.005, 0.005, 0.005], s.w, color(0x716c67), 6, 3);
    }
  }
  if (a.deuce && side === -1) scarf(a, panel);
}
function scarf(a, panel) {
  const start = panel(0.388, 0.909, 0.01).p;
  a.bone("kerchief", "pelvis", start);
  const drape = (u, t) => {
    const swing = sin(PI * t);
    const s = panel(
      0.415 + (0.264 - 0.415) * t + (u - 0.5) * (0.064 + 0.213 * swing),
      0.909 - t * 0.289,
      0.015 + 0.023 * t + 0.009 * sin(13 * u - 2 * t),
    );
    s.w = weights(s.w, "kerchief", ease(0.21, 0.96, t) * 0.49);
    s.c = color(0x234494, 1 + 0.19 * sin(13 * u - 2 * t));
    return s;
  };
  const band = a.trousers;
  band.grid(14, 19, drape);
  const stripe = (u, t) => {
    const s = drape(u, t);
    s.c = color(0xb3bfd4);
    return s;
  };
  for (const u of [0.07, 0.93]) band.cord((t) => stripe(u, t), 0.0021, 17, 4);
  for (let j = 0; j < 5; j++) {
    const u = 0.29 + (j % 2) * 0.34,
      t = 0.227 + j * 0.134;
    band.cord(
      (q) =>
        stripe(
          u + 0.071 * sin(q * tau) * (1 - 0.42 * cos(q * tau)),
          t + 0.05 * cos(q * tau),
        ),
      0.002,
      11,
      4,
    );
  }
}
