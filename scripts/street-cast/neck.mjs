import { Matrix4 } from "three";
import {
  v,
  abs,
  ease,
  mix,
  bell,
  profile,
  tau,
  sin,
  cos,
  atan2,
  weights,
  stitch,
} from "./surface.mjs";

// In bind space the supplied "neck_01" actually begins inside the ribcage.
// Distribute twist along a much shorter arc, from the pit of the throat to
// just under the ears. Slices are siblings so the animator can pose the
// head independently of the number of joints used for skinning.
const spans = 6;
const levels = [
  "spine_03",
  "cervical1",
  "cervical2",
  "cervical3",
  "cervical4",
  "cervical5",
  "head",
];
function influence(t) {
  const x = Math.max(0, Math.min(t, 1)) * spans;
  const j = Math.min(spans - 1, Math.floor(x));
  return weights(levels[j], levels[j + 1], x - j);
}

const section = profile([
  // y above the clavicle, width, depth, centre
  [-0.085, 0.129, 0.109, 0.013],
  [-0.048, 0.099, 0.093, 0.014],
  [-0.025, 0.083, 0.085, 0.012],
  [0, 0.077, 0.079, 0.011],
  [0.026, 0.064, 0.066, 0.012],
  [0.051, 0.059, 0.061, 0.014],
  [0.081, 0.056, 0.059, 0.016],
  [0.111, 0.058, 0.059, 0.018],
  [0.15, 0.061, 0.062, 0.019],
]);

// Continue the skin down into the shoulders. A paired ridge travels from
// behind the ears toward the sternum and recedes into the clavicle hollow.
export function throat(a, theta, y) {
  const x = sin(theta),
    z = cos(theta);
  const [w, d, c] = section(y);
  const rise = ease(-0.023, 0.115, y);
  const side = abs(atan2(x, z));
  const muscle =
    0.0043 *
    bell(side - (0.32 + 0.904 * rise), 0.17 + 0.084 * rise) *
    ease(-0.052, 0.012, y);
  const hollow =
    0.004 * bell(side - (0.61 + 0.96 * rise), 0.27) * bell(y - 0.044, 0.072);
  const relief =
    muscle -
    hollow +
    0.0048 * bell(side, 0.19) * bell(y - 0.045, 0.019) -
    0.0034 * bell(side, 0.18) * bell(y + 0.009, 0.028) +
    0.0021 * bell(side - 2.75, 0.246) * rise;
  const b = a.build;
  return v(x * (w * b + relief), a.height + y, c + z * (d * b + relief));
}

export function neckline(a, u) {
  const theta = tau * u;
  const y = 0.018 - 0.035 * cos(theta);
  const p = throat(a, theta, y);
  return stitch(
    p,
    influence((y + 0.035) / (0.157 - 0.031 * cos(theta))),
    a.tee,
  );
}

const key = (p) =>
  p
    .toArray()
    .map((n) => Math.round(n * 1e7))
    .join(",");
const count = 64;
function attach(a, bind) {
  const skin = a.head.getSkin(),
    inverse = skin.getInverseBindMatrices();
  const matrices = [...inverse.getArray()];
  for (let i = 1; i < spans; i++) {
    const t = i / spans;
    const pivot = v(0, a.height + mix(-0.035, 0.122, t), mix(0.011, 0.023, t));
    const node = a.bone(levels[i], "spine_03", pivot);
    skin.addJoint(node);
    matrices.push(
      ...new Matrix4().fromArray(node.getWorldMatrix()).invert().multiply(bind)
        .elements,
    );
  }
  inverse.setArray(new Float32Array(matrices));
}

// Keep the original UVs, normals and true chin overhang. Clip triangles
// instead of crushing the old shoulder vertices into a second skin. The
// compound slope gives the nape more height than the underside of the jaw.
export function rebuild(a, bind, prim) {
  attach(a, bind);
  const position = prim.getAttribute("POSITION"),
    normal = prim.getAttribute("NORMAL"),
    uv = prim.getAttribute("TEXCOORD_0");
  const cut = a.deuce ? 0.129 : 0.133;
  const distance = (p) =>
    p.y - a.height - cut + 0.41 * p.z + 0.44 * Math.max(0, p.z - 0.069);
  const input = Array.from({ length: position.getCount() }, (_, i) => {
    const p = v().fromArray(position.getElement(i, [])).applyMatrix4(bind);
    return {
      p,
      n: v().fromArray(normal.getElement(i, [])),
      uv: uv.getElement(i, []),
      d: distance(p),
      w: "head",
      i,
    };
  });
  const edgeCuts = new Map(),
    contour = new Map();
  const vertices = [],
    triangles = [];
  const put = (s) => s.slot ?? (s.slot = vertices.push(s) - 1);
  function intersection(a, b) {
    if (a.i > b.i) return intersection(b, a);
    const edge = a.i + ":" + b.i;
    if (edgeCuts.has(edge)) return edgeCuts.get(edge);
    const t = a.d / (a.d - b.d),
      p = a.p.clone().lerp(b.p, t);
    const k = key(p);
    if (!contour.has(k)) contour.set(k, { p, around: new Set() });
    const ring = contour.get(k);
    const point = {
      p: ring.p,
      n: a.n.clone().lerp(b.n, t).normalize(),
      uv: a.uv.map((k, i) => mix(k, b.uv[i], t)),
      d: 0,
      w: "head",
      ring,
    };
    edgeCuts.set(edge, point);
    ring.point = point;
    return point;
  }
  const indices = prim.getIndices().getArray();
  for (let i = 0; i < indices.length; i += 3) {
    const poly = [],
      border = [];
    for (let j = 0; j < 3; j++) {
      const a = input[indices[i + j]],
        b = input[indices[i + ((j + 1) % 3)]];
      if (a.d > 0) poly.push(a);
      if (a.d > 0 !== b.d > 0) {
        const x = intersection(a, b);
        poly.push(x);
        border.push(x.ring);
      }
    }
    if (border.length) {
      border[0].around.add(border[1]);
      border[1].around.add(border[0]);
    }
    for (let j = 2; j < poly.length; j++)
      triangles.push(put(poly[0]), put(poly[j - 1]), put(poly[j]));
  }

  // UV islands split the same spatial edge into multiple render vertices.
  // Follow geometric adjacency, never vertex order or atlas order.
  const start = contour.values().next().value,
    loop = [];
  let node = start,
    last;
  do {
    if (node.around.size !== 2 || loop.length >= contour.size)
      throw Error(a.id + ": broken jaw contour");
    loop.push(node);
    [last, node] = [node, [...node.around].find((p) => p !== last)];
  } while (node !== start);
  if (loop.length !== contour.size)
    throw Error(a.id + ": extra skin islands at jaw");
  const angle = (p) => (atan2(p.x, p.z - 0.02) + tau) % tau;
  const winding = loop.reduce((sum, o, i) => {
    const q = loop[(i + 1) % loop.length].p;
    return sum + (o.p.z - 0.02) * q.x - o.p.x * (q.z - 0.02);
  }, 0);
  if (winding < 0) loop.reverse();
  const first = loop.reduce(
    (i, p, j) => (angle(p.p) < angle(loop[i].p) ? j : i),
    0,
  );
  loop.push(...loop.splice(0, first));
  const top = loop.map((o) => ({ theta: angle(o.p), p: o.p, i: put(o.point) }));
  const end = top.length;
  const next = (list, i) =>
    list[i % list.length].theta + (i >= list.length ? tau : 0);
  const sample = (theta) => {
    if (theta < top[0].theta) theta += tau;
    let i = 0;
    while (i < end - 1 && next(top, i + 1) < theta) i++;
    const t = (theta - top[i].theta) / (next(top, i + 1) - top[i].theta);
    return top[i].p.clone().lerp(top[(i + 1) % end].p, t);
  };
  const rim = Array.from({ length: count }, (_, i) =>
    sample((tau * i) / count),
  );
  const rings = [
    -0.32, -0.13, 0, 0.08, 0.16, 0.24, 0.32, 0.4, 0.48, 0.56, 0.64, 0.72, 0.8,
    0.87, 0.93,
  ];
  let bottom;
  for (const t of rings) {
    const row = rim.map((edge, i) => {
      const theta = (tau * i) / count;
      const y = mix(-0.035, edge.y - a.height, t);
      const p = throat(a, theta, y);
      const f = ease(0.55, 1, t);
      p.x = mix(p.x, edge.x, f);
      p.z = mix(p.z, edge.z, f);
      const s = { p, n: v(), uv: [0.5 + p.x, 0.5 + y], d: -1, w: influence(t) };
      return { p, i: put(s), theta };
    });
    if (bottom)
      for (let i = 0; i < count; i++) {
        const j = (i + 1) % count;
        triangles.push(
          bottom[i].i,
          bottom[j].i,
          row[j].i,
          bottom[i].i,
          row[j].i,
          row[i].i,
        );
      }
    bottom = row;
  }
  // Zip a regular cross section to the irregular scan. Both surfaces now
  // share the same final row, including weights, smoothing and morph offsets.
  for (let i = 0, j = 0; i < count || j < end;) {
    const lower = bottom[i % count].i,
      upper = top[j % end].i;
    if (i < count && (j === end || next(bottom, i + 1) < next(top, j + 1))) {
      triangles.push(lower, bottom[++i % count].i, upper);
    } else {
      triangles.push(lower, top[++j % end].i, upper);
    }
  }
  const sums = new Map();
  for (const vertex of vertices) {
    if (vertex.d > 0.024) continue;
    const k = key(vertex.p);
    if (!sums.has(k)) sums.set(k, v());
    vertex.avg = sums.get(k);
  }
  const ab = v(),
    ac = v();
  for (let i = 0; i < triangles.length; i += 3) {
    const a = vertices[triangles[i]],
      b = vertices[triangles[i + 1]],
      c = vertices[triangles[i + 2]];
    if (!a.avg && !b.avg && !c.avg) continue;
    const area = ab.subVectors(b.p, a.p).cross(ac.subVectors(c.p, a.p));
    for (const p of [a, b, c]) p.avg?.add(area);
  }

  const xyz = [],
    normals = [],
    coords = [],
    js = [],
    ws = [],
    fade = [];
  const names = a.head
    .getSkin()
    .listJoints()
    .map((n) => n.getName());
  const toMesh = bind.clone().invert();
  for (const s of vertices) {
    xyz.push(...s.p.clone().applyMatrix4(toMesh).toArray());
    if (s.avg) s.n.lerp(s.avg.normalize(), ease(0.024, 0, s.d)).normalize();
    normals.push(...s.n.toArray().map((k) => Math.round(k * 127)));
    coords.push(...s.uv.map((k) => Math.round(k * 65535)));
    const joints = s.w === "head" ? [["head", 1]] : Object.entries(s.w);
    const u = Math.round(joints[0][1] * 255);
    js.push(
      names.indexOf(joints[0][0]),
      joints.length > 1 ? names.indexOf(joints[1][0]) : 0,
      0,
      0,
    );
    ws.push(u, 255 - u, 0, 0);
    fade.push(Math.round(255 * ease(0.029, 0.004, s.d)));
  }
  function swap(old, attribute) {
    const prev = old ? prim.getAttribute(old) : prim.getIndices();
    if (old) prim.setAttribute(old, attribute);
    else prim.setIndices(attribute);
    if (prev && prev.listParents().every((p) => p === a.root)) prev.dispose();
  }
  swap(null, a.accessor("SCALAR", new Uint16Array(triangles)));
  swap("POSITION", a.accessor("VEC3", new Float32Array(xyz)));
  swap("NORMAL", a.accessor("VEC3", new Int8Array(normals), true));
  swap("TEXCOORD_0", a.accessor("VEC2", new Uint16Array(coords), true));
  swap("WEIGHTS_0", a.accessor("VEC4", new Uint8Array(ws), true));
  swap("JOINTS_0", a.accessor("VEC4", new Uint8Array(js)));
  swap("_THROAT", a.accessor("SCALAR", new Uint8Array(fade), true));
}
