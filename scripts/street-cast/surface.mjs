// All pattern pieces are cut in metres in the bind frame (+Y vertical, +Z face).
// The "left" of the wearer is +X. A sample owns its material, pattern UV and
// skin influences, so a piped seam can reuse the exact deformation of its panel.
import { Vector3, Color, MathUtils } from "three";

export const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
export const { sin, cos, PI, exp, abs, sqrt, atan2, max, min, pow, hypot } =
  Math;
export const tau = 2 * PI,
  mix = MathUtils.lerp;
export const sat = (x) => max(0, min(x, 1));
export const ease = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const bell = (x, s) => exp(-((x / s) ** 2));
export const arc = (a, b) => atan2(sin(a - b), cos(a - b));
export const spow = (x, n) => Math.sign(x) * pow(abs(x), n);
export const color = (hex, k = 1) => new Color(hex).multiplyScalar(k);
export function shade(c, s) {
  return c.clone().multiplyScalar(s);
}
export const axisX = v(1),
  axisY = v(0, 1),
  axisZ = v(0, 0, 1);
export function weights(a, b, f) {
  if (typeof a === "string") a = { [a]: 1 };
  if (typeof b === "string") b = { [b]: 1 };
  const out = {};
  for (const name in a) out[name] = a[name] * (1 - f);
  for (const name in b) out[name] = (out[name] ?? 0) + b[name] * f;
  return out;
}
// A series of [parameter, dimension...] knots. Shape-preserving cubic
// interpolation keeps ribbed hems and the edge of a sole crisp.
export function profile(knots) {
  const tangents = knots.map((r, i) =>
    r.map((value, k) => {
      const a = knots[i - 1],
        b = knots[i + 1];
      if (!a || !b) return 0;
      const u = (value - a[k]) / (r[0] - a[0]),
        w = (b[k] - value) / (b[0] - r[0]);
      return u * w <= 0 ? 0 : (2 * u * w) / (u + w);
    }),
  );
  return (x) => {
    let j = 1;
    while (j < knots.length - 1 && knots[j][0] < x) j++;
    const a = knots[j - 1],
      b = knots[j];
    const h = b[0] - a[0],
      t = sat((x - a[0]) / h);
    return a
      .slice(1)
      .map(
        (y, k) =>
          mix(y, b[k + 1], t * t * (3 - 2 * t)) +
          h *
            t *
            (1 - t) *
            ((1 - t) * tangents[j - 1][k + 1] - t * tangents[j][k + 1]),
      );
  };
}
export const stitch = (p, w, c, uv) => ({ p, w, c, uv });
export function frame(dir, normal = axisZ) {
  const t = dir.clone().normalize();
  const u = v().crossVectors(t, normal);
  if (u.lengthSq() < 0.00001) u.crossVectors(t, axisX);
  u.normalize();
  return [u, v().crossVectors(u, t).normalize(), t];
}
export function spline(nodes) {
  const last = nodes.length - 1;
  return (t) => {
    const p = sat(t) * last,
      i = min(last - 1, Math.floor(p)),
      u = p - i;
    const a = nodes[max(0, i - 1)],
      b = nodes[i],
      c = nodes[i + 1],
      d = nodes[min(last, i + 2)];
    return v()
      .addScaledVector(b, 1 - u * u * (3 - 2 * u))
      .addScaledVector(c, u * u * (3 - 2 * u))
      .addScaledVector(v().subVectors(c, a), (u * (1 - u) * (1 - u)) / 2)
      .addScaledVector(v().subVectors(b, d), (u * u * (1 - u)) / 2);
  };
}

export class Surface {
  points = [];
  indices = [];
  seams = [];
  constructor(name, rough = 0.8, metal = 0, material) {
    Object.assign(this, { name, rough, metal, material });
  }
  vertex(s) {
    if (
      !s.p ||
      !s.c ||
      !s.w ||
      !Number.isFinite(s.p.x + s.p.y + s.p.z + s.c.r + s.c.b + s.c.g)
    )
      throw Error(this.name + ": invalid sample " + JSON.stringify(s));
    return this.points.push(s) - 1;
  }
  tri(a, b, c, flip = false) {
    if (flip) this.indices.push(a, c, b);
    else this.indices.push(a, b, c);
  }
  // Ordered patterned quads, traversed in +u then +v. Duplicate the seam in
  // texture space and weld its normals after differentiation.
  grid(n, m, sample, { closed = false, flip = false } = {}) {
    const base = this.points.length;
    for (let j = 0; j <= m; j++) {
      for (let i = 0; i <= n; i++) {
        const s = sample(i / n, j / m, i, j);
        if (!s.uv) s.uv = [i / n, j / m];
        const a = this.vertex(s);
        if (i === n && closed) this.seams.push([a, a - n]);
        if (i * j === 0) continue;
        this.tri(a - n - 2, a - n - 1, a, flip);
        this.tri(a - n - 2, a, a - 1, flip);
      }
    }
    return (i, j) => base + j * (n + 1) + i;
  }
  // Parallel transport avoids flipped profiles around cord, seams and loops.
  cord(path, radius, segments = 16, sides = 5, initial = axisZ) {
    let normal = initial;
    const samples = Array.from({ length: segments + 1 }, (_, i) =>
      path(i / segments),
    );
    const frames = samples.map((s, i) => {
      const d = v().subVectors(
        samples[min(segments, i + 1)].p,
        samples[max(0, i - 1)].p,
      );
      const f = frame(d, normal);
      normal = f[1];
      return f;
    });
    this.grid(
      sides,
      segments,
      (u, t, i, j) => {
        const s = samples[j],
          [x, z] = frames[j];
        const r = typeof radius === "function" ? radius(t) : radius;
        const p = s.p
          .clone()
          .addScaledVector(x, r * sin(tau * u))
          .addScaledVector(z, r * cos(tau * u));
        return stitch(p, s.w, s.c, [u * 0.03, t * 0.55]);
      },
      { closed: true },
    );
  }
  ovum(p, axes, w, c, n = 10, m = 6, frame = [axisX, axisY, axisZ]) {
    const [x, y, z] = frame;
    this.grid(
      n,
      m,
      (u, t) => {
        const a = tau * u,
          b = (t - 0.5) * PI * 0.9999;
        return stitch(
          p
            .clone()
            .addScaledVector(x, sin(a) * cos(b) * axes[0])
            .addScaledVector(y, sin(b) * axes[1])
            .addScaledVector(z, cos(a) * cos(b) * axes[2]),
          w,
          c,
          [u * 0.16, t * 0.12],
        );
      },
      { closed: true },
    );
  }
  normals() {
    const vertices = this.points,
      idx = this.indices;
    const ab = v(),
      ac = v(),
      face = v();
    const sums = vertices.map(() => v());
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i],
        b = idx[i + 1],
        c = idx[i + 2],
        o = vertices[a].p;
      face
        .crossVectors(
          ab.subVectors(vertices[b].p, o),
          ac.subVectors(vertices[c].p, o),
        )
        .normalize();
      sums[a].add(face);
      sums[b].add(face);
      sums[c].add(face);
    }
    for (const [a, b] of this.seams) {
      sums[a].add(sums[b]);
      sums[b].copy(sums[a]);
    }
    for (let i = 0; i < sums.length; i++) {
      if (!vertices[i].normal) vertices[i].normal = sums[i].normalize();
      if (vertices[i].normal.lengthSq() < 0.001)
        vertices[i].normal.set(0, 1, 0);
    }
  }
}
