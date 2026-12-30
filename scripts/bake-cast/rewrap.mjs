// A scanned head for a crowd. Meshy cuts a head's picture into thousands of crumbs, and a point on the edge of a crumb
// can't be merged without its neighbour's colour showing as a fleck, so those heads stay at 20,000 to 90,000 triangles.
// Here the head is sewn up, thinned freely, cut again along a few long seams (xatlas), and its picture painted afresh:
// every texel of the new picture looks up the nearest place on the scan and takes the colour and the relief from there.
import { MeshoptSimplifier } from "meshoptimizer";
import * as watlas from "watlas";

const bytes = (b64) => new Uint8Array(Buffer.from(b64, "base64"));
const as = (Type, b64) => { const b = bytes(b64); return new Type(b.buffer, b.byteOffset, b.byteLength / Type.BYTES_PER_ELEMENT); };
const text = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString("base64");
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const at3 = (A, i) => [A[3 * i], A[3 * i + 1], A[3 * i + 2]];
const blend = (a, b, c, w) => [0, 1, 2].map((k) => a[k] * w[0] + b[k] * w[1] + c[k] * w[2]);

/** The frame three.js reads a normal map in, for one triangle: the directions u and v grow in, to one scale. */
function frame(p, q, r, a, b, c, n) {
  const e1 = sub(q, p), e2 = sub(r, p), u1 = b[0] - a[0], v1 = b[1] - a[1], u2 = c[0] - a[0], v2 = c[1] - a[1];
  const x = cross(e2, n), y = cross(n, e1);
  const T = [0, 1, 2].map((k) => x[k] * u1 + y[k] * u2), B = [0, 1, 2].map((k) => x[k] * v1 + y[k] * v2);
  const s = 1 / Math.sqrt(Math.max(dot(T, T), dot(B, B), 1e-20));
  return [T.map((k) => k * s), B.map((k) => k * s)];
}

/** Nearest place on a mesh, facing the same way. Called a million times a head, so it works in place, on plain numbers. */
function finder(P, I, N) {
  const C = 0.003, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const v of I) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[3 * v + k]); hi[k] = Math.max(hi[k], P[3 * v + k]); }
  const [nx, ny, nz] = [0, 1, 2].map((k) => Math.floor((hi[k] - lo[k]) / C) + 1), cells = nx * ny * nz, F = I.length / 3, start = new Uint32Array(cells + 1);
  const each = (f) => { for (let t = 0; t < F; t++) {
    const r = [0, 1, 2].map((k) => { const v = [0, 1, 2].map((c) => P[3 * I[3 * t + c] + k]); return [Math.floor((Math.min(...v) - lo[k]) / C), Math.floor((Math.max(...v) - lo[k]) / C)]; });
    for (let x = r[0][0]; x <= r[0][1]; x++) for (let y = r[1][0]; y <= r[1][1]; y++) for (let z = r[2][0]; z <= r[2][1]; z++) f((x * ny + y) * nz + z, t);
  } };
  each((c) => start[c + 1]++); for (let c = 0; c < cells; c++) start[c + 1] += start[c];
  const fill = start.slice(), list = new Uint32Array(start[cells]), stamp = new Uint32Array(F); each((c, t) => { list[fill[c]++] = t; });
  let call = 0, w1 = 0, w2 = 0;
  const far = (px, py, pz, t) => { // squared distance to a triangle; leaves the place's weights in w1, w2
    const i = 3 * I[3 * t], j = 3 * I[3 * t + 1], k = 3 * I[3 * t + 2], ax = P[i], ay = P[i + 1], az = P[i + 2];
    const bx = P[j] - ax, by = P[j + 1] - ay, bz = P[j + 2] - az, cx = P[k] - ax, cy = P[k + 1] - ay, cz = P[k + 2] - az, qx = px - ax, qy = py - ay, qz = pz - az;
    const d1 = bx * qx + by * qy + bz * qz, d2 = cx * qx + cy * qy + cz * qz, bb = bx * bx + by * by + bz * bz, bc = bx * cx + by * cy + bz * cz, cc = cx * cx + cy * cy + cz * cz;
    const d3 = d1 - bb, d4 = d2 - bc, d5 = d1 - bc, d6 = d2 - cc, vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
    if (d1 <= 0 && d2 <= 0) { w1 = 0; w2 = 0; } else if (d3 >= 0 && d4 <= d3) { w1 = 1; w2 = 0; } else if (vc <= 0 && d1 >= 0 && d3 <= 0) { w1 = d1 / (d1 - d3 || 1); w2 = 0; }
    else if (d6 >= 0 && d5 <= d6) { w1 = 0; w2 = 1; } else if (vb <= 0 && d2 >= 0 && d6 <= 0) { w1 = 0; w2 = d2 / (d2 - d6 || 1); }
    else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { w2 = (d4 - d3) / (d4 - d3 + d5 - d6 || 1); w1 = 1 - w2; } else { const s = 1 / (va + vb + vc || 1); w1 = vb * s; w2 = vc * s; }
    const ex = qx - w1 * bx - w2 * cx, ey = qy - w1 * by - w2 * cy, ez = qz - w1 * bz - w2 * cz; return ex * ex + ey * ey + ez * ez;
  };
  return ([px, py, pz], n) => {
    const gx = Math.floor((px - lo[0]) / C), gy = Math.floor((py - lo[1]) / C), gz = Math.floor((pz - lo[2]) / C); let best = -1, d = Infinity, b1 = 0, b2 = 0; call++;
    // Rings of cells, until nothing further out can be nearer.
    for (let r = 0; r <= 5 && d > ((r - 1) * C) ** 2; r++) for (let x = Math.max(0, gx - r); x <= Math.min(nx - 1, gx + r); x++) for (let y = Math.max(0, gy - r); y <= Math.min(ny - 1, gy + r); y++) {
      const rim = Math.abs(x - gx) === r || Math.abs(y - gy) === r;
      for (let z = gz - r; z <= gz + r; z += rim || !r ? 1 : 2 * r) {
        if (z < 0 || z >= nz) continue;
        const c = (x * ny + y) * nz + z;
        for (let q = start[c]; q < start[c + 1]; q++) {
          const t = list[q]; if (stamp[t] === call) continue; stamp[t] = call;
          let e = far(px, py, pz, t); if (e >= d) continue;
          const i = 3 * I[3 * t], j = 3 * I[3 * t + 1], k = 3 * I[3 * t + 2], w0 = 1 - w1 - w2;
          if ((N[i] * w0 + N[j] * w1 + N[k] * w2) * n[0] + (N[i + 1] * w0 + N[j + 1] * w1 + N[k + 1] * w2) * n[1] + (N[i + 2] * w0 + N[j + 2] * w1 + N[k + 2] * w2) * n[2] < 0.2) e += 1e-4;
          if (e < d) { d = e; best = t; b1 = w1; b2 = w2; }
        }
      }
    }
    return best < 0 ? null : [3 * best, [1 - b1 - b2, b1, b2]];
  };
}

let ready;
/**
 * `baked`: what bake-cast/page.js made, changed in place. `sharp`: the same person baked with a larger picture, to read from.
 * `want`: triangles for the head. `slack`: metres its surface may move.
 */
export async function rewrap(baked, sharp, want, slack = 0.0022) {
  await (ready ??= watlas.Initialize());
  // Every piece of the head: skin, and hair when the scan gave it a picture of its own. They become one mesh.
  const heads = baked.parts.map((p, i) => i).filter((i) => baked.parts[i].part === "head"), name = (p) => `${p.part}:${p.name}`;
  const rooms = baked.map.filter((m) => m.w >= 100 && m.parts.every((n) => heads.some((i) => name(baked.parts[i]) === n))).sort((x, y) => y.w * y.h - x.w * x.h);
  const room = rooms[0], use = heads.filter((i) => rooms.some((m) => m.parts.includes(name(baked.parts[i])))), part = baked.parts[use[0]];
  if (!room || use.reduce((n, i) => n + as(Uint32Array, baked.parts[i].index).length / 3, 0) < want * 1.3) return;
  {
    const from = use.map((i) => sharp.parts[i]), starts = []; let count = 0;
    for (const p of from) { starts.push(count); count += p.count; }
    const join = (Type, width, get) => { const o = new Type(count * width); from.forEach((p, k) => { const b64 = get(p); if (b64) o.set(as(Type, b64), starts[k] * width); }); return o; };
    const index = Uint32Array.from(from.flatMap((p, k) => [...as(Uint32Array, p.index)].map((v) => v + starts[k])));
    const P = join(Float32Array, 3, (p) => p.position), N = join(Float32Array, 3, (p) => p.normal), uv = join(Float32Array, 2, (p) => p.uv);
    // sew
    const seat = new Map(), of = new Map(), first = [], pos = [], nor = [];
    for (const v of index) if (!of.has(v)) {
      const k = at3(P, v).map((x) => Math.round(x * 20000)).join(); let q = seat.get(k);
      if (q === undefined) { seat.set(k, (q = first.length)); first.push(v); pos.push(...at3(P, v)); nor.push(0, 0, 0); }
      of.set(v, q); for (let c = 0; c < 3; c++) nor[3 * q + c] += N[3 * v + c];
    }
    for (let q = 0; q < first.length; q++) nor.splice(3 * q, 3, ...unit(at3(nor, q)));
    const W = Float32Array.from(pos), WN = Float32Array.from(nor), sewn = [];
    for (let t = 0; t < index.length; t += 3) { const f = [0, 1, 2].map((k) => of.get(index[t + k])); if (f[0] !== f[1] && f[1] !== f[2] && f[0] !== f[2]) sewn.push(...f); }
    // thin: the face keeps its shape, the back of the head can go first
    let thin = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(sewn), W, 3, WN, 3, [0.25, 0.25, 0.25], null, Math.min(want * 3, sewn.length - (sewn.length % 3)), slack, ["ErrorAbsolute", "Prune"])[0];
    const place = new Map(), back = []; for (const v of thin) if (!place.has(v)) { place.set(v, back.length); back.push(v); }
    const p2 = Float32Array.from(back.flatMap((v) => at3(W, v))), n2 = Float32Array.from(back.flatMap((v) => at3(WN, v))); thin = Uint32Array.from(thin, (v) => place.get(v));
    // cut again
    const atlas = new watlas.Atlas();
    atlas.addMesh({ vertexPositionData: p2, vertexCount: back.length, vertexPositionStride: 12, vertexNormalData: n2, vertexNormalStride: 12, indexData: thin, indexCount: thin.length });
    const side = Math.min(room.w, room.h) - 4;
    atlas.generate({ maxCost: 8, maxIterations: 4, normalSeamWeight: 1 }, { padding: 4, resolution: side, bilinear: true, rotateCharts: true, bruteForce: thin.length < 60000 });
    if (atlas.atlasCount !== 1) { console.error(`${part.name}: ${atlas.atlasCount} pictures`); }
    const mesh = atlas.getMesh(0), span = Math.max(atlas.width, atlas.height), n = mesh.vertexCount, xref = new Uint32Array(n), to = new Float32Array(2 * n), I = new Uint32Array(mesh.indexCount); mesh.getIndexArray(I);
    const scale = Math.min(1, side / span);
    for (let v = 0; v < n; v++) { const q = mesh.getVertex(v); xref[v] = q.xref; to[2 * v] = (room.x + 2 + q.uv[0] * scale) / baked.size; to[2 * v + 1] = (room.y + 2 + q.uv[1] * scale) / baked.size; }
    const charts = atlas.chartCount; atlas.delete();
    const Q = Float32Array.from({ length: 3 * n }, (_, k) => p2[3 * xref[(k / 3) | 0] + (k % 3)]), QN = Float32Array.from({ length: 3 * n }, (_, k) => n2[3 * xref[(k / 3) | 0] + (k % 3)]);
    // paint again
    const find = finder(P, index, N), cache = new Map();
    const read = (px, S, u, v) => { const x = Math.min(S - 1.001, Math.max(0, u * S - 0.5)), y = Math.min(S - 1.001, Math.max(0, v * S - 0.5)), X = x | 0, Y = y | 0, a = x - X, b = y - Y; return [0, 1, 2].map((c) => (px[4 * (Y * S + X) + c] * (1 - a) + px[4 * (Y * S + X + 1) + c] * a) * (1 - b) + (px[4 * ((Y + 1) * S + X) + c] * (1 - a) + px[4 * ((Y + 1) * S + X + 1) + c] * a) * b); };
    for (const [kind, S, SS] of [["color", baked.size, sharp.size], ["bump", baked.bump, sharp.bump]]) {
      const out = bytes(baked.pictures[kind]), old = bytes(sharp.pictures[kind]), k = S / baked.size, x0 = Math.round(room.x * k), y0 = Math.round(room.y * k), w = Math.round(room.w * k), h = Math.round(room.h * k), done = new Uint8Array(w * h);
      const color = kind === "color";
      for (let pass = 0; pass < 2; pass++) for (let t = 0; t < I.length; t += 3) {
        const v = [I[t], I[t + 1], I[t + 2]], a = v.map((q) => [to[2 * q] * S, to[2 * q + 1] * S]), area = (a[1][0] - a[0][0]) * (a[2][1] - a[0][1]) - (a[2][0] - a[0][0]) * (a[1][1] - a[0][1]);
        if (Math.abs(area) < 1e-9) continue;
        const grow = pass ? 1.5 : 0; // then a rim round each piece
        const p = v.map((q) => at3(Q, q)), nn = v.map((q) => at3(QN, q)), tuv = v.map((q) => [to[2 * q], to[2 * q + 1]]);
        for (let y = Math.floor(Math.min(a[0][1], a[1][1], a[2][1]) - grow); y <= Math.max(a[0][1], a[1][1], a[2][1]) + grow; y++) for (let x = Math.floor(Math.min(a[0][0], a[1][0], a[2][0]) - grow); x <= Math.max(a[0][0], a[1][0], a[2][0]) + grow; x++) {
          const cell = (y - y0) * w + x - x0; if (x < x0 || y < y0 || x >= x0 + w || y >= y0 + h || done[cell]) continue;
          const X = x + 0.5, Y = y + 0.5; let w1 = ((X - a[0][0]) * (a[2][1] - a[0][1]) - (a[2][0] - a[0][0]) * (Y - a[0][1])) / area, w2 = ((a[1][0] - a[0][0]) * (Y - a[0][1]) - (X - a[0][0]) * (a[1][1] - a[0][1])) / area, w0 = 1 - w1 - w2;
          if (Math.min(w0, w1, w2) < -1e-4) {
            if (!pass) continue;
            w0 = Math.max(0, w0); w1 = Math.max(0, w1); w2 = Math.max(0, w2); const s = w0 + w1 + w2; w0 /= s; w1 /= s; w2 /= s;
            if (Math.hypot(a[0][0] * w0 + a[1][0] * w1 + a[2][0] * w2 - X, a[0][1] * w0 + a[1][1] * w1 + a[2][1] * w2 - Y) > grow) continue;
          }
          const n1 = unit(blend(nn[0], nn[1], nn[2], [w0, w1, w2])), hit = find(blend(p[0], p[1], p[2], [w0, w1, w2]), n1); if (!hit) continue;
          const [f, b] = hit, s = [index[f], index[f + 1], index[f + 2]], u = s.reduce((e, q, c) => e + uv[2 * q] * b[c], 0), r = s.reduce((e, q, c) => e + uv[2 * q + 1] * b[c], 0);
          let c = read(old, SS, u, r);
          if (!color) {
            const m = c.map((q) => q / 127.5 - 1);
            let g = cache.get(f); if (!g) { const fn = unit(cross(sub(at3(P, s[1]), at3(P, s[0])), sub(at3(P, s[2]), at3(P, s[0])))); cache.set(f, (g = frame(at3(P, s[0]), at3(P, s[1]), at3(P, s[2]), ...s.map((q) => [uv[2 * q], uv[2 * q + 1]]), fn))); }
            const ns = unit(blend(at3(N, s[0]), at3(N, s[1]), at3(N, s[2]), b)), world = unit([0, 1, 2].map((q) => g[0][q] * m[0] + g[1][q] * m[1] + ns[q] * m[2]));
            const [T, B] = frame(p[0], p[1], p[2], tuv[0], tuv[1], tuv[2], n1), det = dot(T, cross(B, n1)) || 1e-9;
            const l = unit([dot(world, cross(B, n1)) / det, dot(world, cross(n1, T)) / det, Math.max(0.2, dot(world, cross(T, B)) / det)]);
            c = l.map((q) => (q * 0.5 + 0.5) * 255);
          }
          const o = 4 * (y * S + x); out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255; done[cell] = 1;
        }
      }
      // The gaps take the nearest painted colour, so the smaller copies of the picture don't pull in the old one.
      let edge = []; for (let c = 0; c < w * h; c++) if (done[c]) edge.push(c);
      while (edge.length) { const next = []; for (const c of edge) { const x = c % w, y = (c / w) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy, q = Y * w + X; if (X < 0 || Y < 0 || X >= w || Y >= h || done[q]) continue; done[q] = 1; const o = 4 * ((Y + y0) * S + X + x0), e = 4 * ((y + y0) * S + x + x0); out.copyWithin(o, e, e + 4); next.push(q); } } edge = next; }
      baked.pictures[kind] = text(out);
    }
    const pick = (Type, width, get) => { const A = join(Type, width, get), o = new Type(n * width); for (let v = 0; v < n; v++) { const s = first[back[xref[v]]]; for (let c = 0; c < width; c++) o[width * v + c] = A[width * s + c]; } return text(o); };
    Object.assign(part, { index: text(I), position: text(Q), normal: text(QN), uv: text(to), joints: pick(Uint8Array, 4, (p) => p.joints), weights: pick(Float32Array, 4, (p) => p.weights), lift: pick(Float32Array, 1, (p) => p.lift),
      correct: [0, 1, 2, 3].map((k) => from.some((p) => p.correct[k]) ? pick(Int16Array, 4, (p) => p.correct[k]) : null), count: n, wrapped: true });
    baked.parts = baked.parts.filter((_, i) => i === use[0] || !use.includes(i));
    if (process.env.PARTS) console.log(`${part.name}: ${index.length / 3} → ${I.length / 3} triangles, ${charts} pieces, ${side}px, shrunk ${scale.toFixed(2)}`);
  }
}
