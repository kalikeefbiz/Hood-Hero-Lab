import { v, frame, sat } from "./surface.mjs";

// Cosine-weighted hemispherical visibility sampled in the bind pose. Keep
// only local interreflection (folds, stitched-on layers, laces, finger joints).
// Distant shadows would look painted on when a sleeve or leg moves.
export function bakeFolds(actor, count = 36) {
  const samples = actor.parts.flatMap((s) => s.points);
  const triangles = [];
  let offset = 0;
  for (const part of actor.parts) {
    for (const index of part.indices) triangles.push(offset + index);
    offset += part.points.length;
  }
  const n = samples.length;
  const size = 896,
    scale = size / 2.46,
    mid = size * 0.5;
  const x = new Float32Array(n),
    y = new Float32Array(n),
    z = new Float32Array(n);
  const occluded = new Float32Array(n),
    total = new Float32Array(n);
  const depth = new Float32Array(size * size);
  for (let k = 0; k < count; k++) {
    const h = (2 * (k + 0.5)) / count - 1,
      r = Math.sqrt(1 - h * h);
    const theta = k * 2.399963229728653;
    const direction = v(r * Math.cos(theta), h, r * Math.sin(theta));
    const [u, w] = frame(direction);
    for (let i = 0; i < n; i++) {
      const p = samples[i].p;
      x[i] = (p.dot(u) - u.y) * scale + mid;
      y[i] = (p.dot(w) - w.y) * scale + mid;
      z[i] = p.dot(direction);
    }
    depth.fill(-5);
    for (let j = 0; j < triangles.length; j += 3) {
      const a = triangles[j],
        b = triangles[j + 1],
        c = triangles[j + 2];
      const ax = x[a],
        ay = y[a],
        bx = x[b] - ax,
        by = y[b] - ay,
        cx = x[c] - ax,
        cy = y[c] - ay;
      const d = bx * cy - by * cx;
      if (Math.abs(d) < 0.025) continue;
      const l = Math.ceil(Math.min(ax, x[b], x[c])),
        right = Math.floor(Math.max(ax, x[b], x[c]));
      const base = Math.ceil(Math.min(ay, y[b], y[c])),
        top = Math.floor(Math.max(ay, y[b], y[c]));
      for (let t = base; t <= top; t++) {
        for (let s = l; s <= right; s++) {
          const ib = ((s - ax) * cy - (t - ay) * cx) / d;
          if (ib < 0 || ib > 1) continue;
          const ic = ((t - ay) * bx - (s - ax) * by) / d;
          if (ic < 0 || ic + ib > 1) continue;
          const id = s + t * size;
          depth[id] = Math.max(
            depth[id],
            z[a] + (z[b] - z[a]) * ib + (z[c] - z[a]) * ic,
          );
        }
      }
    }
    for (let i = 0; i < n; i++) {
      const projected = samples[i].normal.dot(direction);
      if (projected <= 0) continue;
      total[i] += projected;
      const delta = depth[Math.round(y[i]) * size + Math.round(x[i])] - z[i];
      if (delta > 0.0035 / Math.max(0.31, projected))
        occluded[i] += projected * sat(1.12 - delta / 0.172);
    }
  }
  const visibility = Float32Array.from(
    occluded,
    (k, i) => 1 - (0.86 * k) / (total[i] || 1),
  );
  // One-ring low pass to remove directional quantisation in very tight folds.
  const weighted = Float32Array.from(visibility, (x) => x * 7),
    degree = new Float32Array(n).fill(7);
  for (let t = 0; t < triangles.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const i = triangles[t + k],
        j = triangles[t + ((k + 1) % 3)];
      weighted[i] += visibility[j];
      degree[i]++;
    }
  }
  for (let i = 0; i < n; i++) {
    const point = samples[i];
    point.c = point.c.clone().multiplyScalar(weighted[i] / degree[i]);
  }
}
