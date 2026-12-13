import {
  v,
  PI,
  tau,
  min,
  max,
  sin,
  cos,
  abs,
  spow,
  mix,
  bell,
  ease,
  color,
  shade,
  weights,
  stitch,
} from "./surface.mjs";

// White low-tops. Each last is asymmetric around the line from heel to ball.
// The flex line is a skin blend, shared by the tread, welt, vamp and toe box.
export function shoes(a) {
  const s = a.leather;
  const ivory = color(0xe6e1d8),
    blue = a.player ? color(0xf3f1e9) : color(0x1c3992);
  for (const sign of [1, -1]) {
    const suffix = sign > 0 ? "_l" : "_r";
    const ankle = a.p("foot" + suffix),
      ball = a.p("ball" + suffix);
    const dir = ball.clone().sub(ankle).setY(0).normalize();
    const lateral = v(dir.z, 0, -dir.x);
    const k = ankle.y / 0.075;
    const point = (x, y, z, c) => {
      const p = ankle
        .clone()
        .setY(y)
        .addScaledVector(lateral, k * x)
        .addScaledVector(dir, k * z);
      const w = weights(
        "foot" + suffix,
        "ball" + suffix,
        0.9 * ease(0.105, 0.172, z),
      );
      return stitch(p, w, c, [(x + 0.08) * 1.25, z + 0.1]);
    };
    const top = (z, x) =>
      0.074 +
      0.062 * ease(0.162, 0.031, z) -
      0.017 * ease(0.168, 0.231, z) -
      0.013 * ease(0.021, 0.058, abs(x)) -
      0.018 * bell(z + 0.004, 0.042);
    const sole = (u, t, c) => {
      const x = spow(sin(tau * u), 0.79),
        z = spow(cos(tau * u), 0.8);
      const h =
        0.004 + 0.034 * t + 0.013 * ease(0.58, 1, z) + 0.002 * cos(tau * u * 3);
      const w =
        (0.057 + 0.01 * bell(z - 0.405, 0.36) - 0.006 * bell(z + 0.28, 0.32)) *
        (1 + 0.022 * sin(t * PI) - 0.011 * t);
      return point(
        x * w - sign * 0.012 * max(0, z) ** 3,
        h,
        0.074 + z * (0.153 + 0.002 * sin(PI * t)),
        c,
      );
    };

    s.grid(
      24,
      5,
      (u, t) =>
        sole(
          u,
          t,
          t < 0.22 ? shade(blue, 0.67) : shade(ivory, t < 0.75 ? 0.83 : 0.93),
        ),
      { closed: true },
    );
    s.grid(
      24,
      2,
      (u, t) => {
        const edge = sole(u, 0, shade(blue, 0.55));
        const middle = point(0, 0.001, 0.047, blue);
        edge.p.lerp(middle.p, t * 0.999);
        return edge;
      },
      { closed: true, flip: true },
    );
    s.cord((t) => sole(t, 0.79, shade(ivory, 0.86)), 0.0019, 26, 4);
    const upper = (u, t) => {
      const x = spow(sin(u * tau), 0.78),
        z = spow(cos(u * tau), 0.79);
      const long = 0.074 + 0.151 * z;
      const width =
        0.054 + 0.01 * bell(z - 0.411, 0.38) - 0.006 * bell(z + 0.28, 0.31);
      const shrink = 1 - 0.099 * t - 0.23 * t ** 5;
      const offset = x * width * shrink - sign * 0.012 * max(0, z) ** 3;
      const y = mix(0.034 + 0.009 * ease(0.53, 1, z), top(long, offset), t);
      return point(
        offset,
        y,
        long - 0.013 * z * t ** 4,
        t < 0.42 ? ivory : shade(blue, 1 - 0.17 * t),
      );
    };
    s.grid(26, 6, upper, { closed: true });
    const vamp = (u, t) => {
      const z = mix(-0.061, 0.215, t);
      const x =
        (u * 2 - 1) *
        (0.043 + 0.009 * bell(t - 0.66, 0.21) - 0.027 * ease(0.87, 1, t));
      return point(
        x - 0.011 * sign * t ** 4,
        top(z, x) + 0.003 - 0.011 * (2 * u - 1) ** 2,
        z,
        shade(ivory, 0.81 + 0.17 * t),
      );
    };
    s.grid(9, 12, vamp);
    s.cord((u) => upper(u, 0.994), 0.004, 32, 5);
    for (const side of [0, 1])
      s.cord((t) => vamp(side, 0.16 + 0.63 * t), 0.0037, 14, 4);
    for (let j = 0; j < 5; j++) {
      for (const reverse of [false, true]) {
        s.cord(
          (t) => {
            const u = (reverse ? 1 - t : t) * 0.77 + 0.115;
            const p = vamp(u, 0.4 + 0.052 * j + t * 0.046);
            p.p.y += 0.005 + 0.004 * sin(PI * t);
            p.c = ivory;
            return p;
          },
          0.0035,
          6,
          4,
        );
      }
    }
    s.cord((u) => vamp(u, 0.77), 0.0025, 10, 4);
  }
}
