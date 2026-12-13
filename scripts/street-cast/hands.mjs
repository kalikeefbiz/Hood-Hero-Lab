import {
  v,
  frame,
  PI,
  tau,
  abs,
  sin,
  cos,
  bell,
  profile,
  mix,
  ease,
  color,
  shade,
  weights,
  spline,
  stitch,
} from "./surface.mjs";

const palmCut = profile([
  [0, 0.029, 0.027],
  [0.19, 0.032, 0.026],
  [0.36, 0.036, 0.026],
  [0.55, 0.041, 0.024],
  [0.813, 0.044, 0.021],
  [0.921, 0.043, 0.017],
  [1, 0.036, 0.009],
]);
const digitCut = profile([
  [0, 0.54],
  [0.145, 1.04],
  [0.31, 1],
  [0.46, 0.966],
  [0.55, 0.91],
  [0.646, 0.911],
  [0.74, 0.837],
  [0.854, 0.801],
  [0.935, 0.68],
  [0.972, 0.505],
  [1, 0.09],
]);
const digits = ["index", "middle", "ring", "pinky", "thumb"];

export function hands(a) {
  for (const sign of [1, -1]) {
    const suffix = sign > 0 ? "_l" : "_r";
    const hand = "hand" + suffix,
      wrist = a.p(hand);
    const joints = digits.map((d) =>
      [1, 2, 3].map((i) => d + "_0" + i + suffix),
    );
    const knuckles = joints.slice(0, 4).map((j) => a.p(j[0]));
    const far = knuckles
      .reduce((sum, p) => sum.add(p), v())
      .multiplyScalar(0.25);
    const forward = far.clone().sub(wrist).normalize();
    const radial = knuckles[0].clone().sub(knuckles[3]).normalize();
    const back = radial.clone().cross(forward).normalize().multiplyScalar(sign);
    const size = mix(0.958, 1.002, Number(a.player || a.mookie));
    const palm = (u, t) => {
      const x = sin(tau * u) * sign,
        z = cos(tau * u);
      const [w, d] = palmCut(t);
      const p = wrist.clone().lerp(far, mix(-0.255, 1.065, t));
      const thenar = bell(t - 0.631, 0.235) * bell(x - 0.56, 0.45);
      p.addScaledVector(radial, size * w * x)
        .addScaledVector(
          back,
          size * d * z -
            0.006 * thenar +
            0.0013 * bell(t - 0.9, 0.125) * cos(x * 10),
        )
        .addScaledVector(forward, 0.009 * x * ease(0.43, 0.93, t));
      const joint = ["04", "03", "02", "01"][
        Math.min(3, Math.max(0, Math.floor(x * 2 + 2)))
      ];
      let influence = weights(
        "lowerarm_twist" + suffix,
        hand,
        ease(0, 0.26, t),
      );
      influence = weights(
        influence,
        "metacarpal_" + joint + suffix,
        0.63 * ease(0.321, 0.97, t),
      );
      const c = shade(
        a.skinColor,
        0.985 + 0.045 * sin(5 * t + 2 * x) + 0.04 * bell(t - 0.881, 0.09),
      );
      c.lerp(color(0xcb9276), 0.32 * ease(0.11, -0.82, z));
      return stitch(p, influence, c, [u * 0.254, t * 0.178]);
    };
    const s = a.skin;
    s.grid(16, 10, palm, { closed: true });
    s.grid(
      16,
      3,
      (u, t) => {
        const p = palm(u, 1);
        p.p.lerp(far, 0.998 * t);
        return p;
      },
      { closed: true },
    );
    for (let f = 0; f < 5; f++) {
      const bones = joints[f],
        thumb = f === 4;
      const [base, pip, dip] = bones.map((n) => a.p(n));
      const end = dip
        .clone()
        .sub(pip)
        .normalize()
        .multiplyScalar([0.0215, 0.023, 0.021, 0.018, 0.026][f] * size)
        .add(dip)
        .addScaledVector(back, -0.0038);
      const attach = base.clone().lerp(wrist, thumb ? 0.26 : 0.178);
      const centerline = spline([attach, base, pip, dip, end]);
      const normal = thumb ? radial.clone().lerp(back, 0.42).normalize() : back;
      const radius = [0.0116, 0.0119, 0.0111, 0.00975, 0.0148][f] * size;
      const digit = (u, t) => {
        const angle = tau * u,
          front = cos(angle);
        const [x, z] = frame(
          centerline(t + 0.005).sub(centerline(t - 0.005)),
          normal,
        );
        const r = digitCut(t)[0] * radius;
        const p = centerline(t)
          .addScaledVector(x, r * sin(angle))
          .addScaledVector(z, r * (0.96 * front - 0.074 * ease(0.74, 0.96, t)));
        let w = weights(hand, bones[0], ease(0.083, 0.349, t));
        w = weights(w, bones[1], ease(0.401, 0.594, t));
        w = weights(w, bones[2], ease(0.67, 0.835, t));
        const crease = bell(t - 0.485, 0.029) + bell(t - 0.732, 0.033);
        const c = shade(a.skinColor, 0.99 + 0.082 * front - 0.15 * crease);
        c.lerp(color(0xd2997a), 0.31 * ease(0.53, -0.82, front));
        return stitch(p, w, c, [u * 0.068, t * 0.126]);
      };
      const rows = [
        0, 0.128, 0.218, 0.314, 0.409, 0.487, 0.552, 0.635, 0.691, 0.741, 0.805,
        0.88, 0.926, 0.966, 1,
      ];
      s.grid(8, rows.length - 1, (u, t, i, j) => digit(u, rows[j]), {
        closed: true,
      });
      s.grid(4, 4, (u, t) => {
        const k = 2 * u - 1,
          along = 0.794 + 0.16 * t + 0.018 * (1 - 2 * t) * k * k;
        const q = digit(k * 0.115, along);
        q.p.addScaledVector(normal, 0.00084);
        q.c = shade(a.skinColor, 1.2).lerp(
          color(0xe1b8a8),
          t > 0.89 ? 0.6 : 0.31,
        );
        return q;
      });
    }
  }
}
