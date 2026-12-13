import { Matrix3 } from "three";
import { v, bell, ease, abs, mix, color } from "./surface.mjs";

// Millimetre landmarks on the three supplied sculptures, relative to their
// clavicles. Each original atlas has unrelated islands and face proportions.
// x, y, eye half-width, lip line, half-width of mouth, earlobe x/y/z.
const faces = {
  player: [33, 212.1, 16.5, 142.5, 24, 73.5, 171, 65],
  "lil-deuce": [35, 207.2, 17.8, 136.9, 27, 77.7, 165, 63],
  mookie: [35.4, 207.3, 17.7, 139.1, 26.5, 80.9, 169, 64],
};
export function expressions(a, bind) {
  const mesh = a.head.getMesh();
  const [face, hair] = mesh.listPrimitives();
  const landmarks = faces[a.id];
  const [eyeX, eyeY, width, lipX, mouth, earX, earY, earZ] = landmarks;
  const names = ["Lids", "Brow", "Jaw", "Wince", "Question"];
  const target = names.map(() => []),
    reference = [];
  const inverse = new Matrix3().setFromMatrix4(bind.clone().invert());
  const pos = face.getAttribute("POSITION");
  for (let i = 0; i < pos.getCount(); i++) {
    const p = v().fromArray(pos.getElement(i, [])).applyMatrix4(bind);
    const x = p.x * 1000,
      y = (p.y - a.height) * 1000,
      z = p.z * 1000;
    reference.push(...[x, y, z].map((n) => Math.round(n * 10) * 0.1));
    const X = abs(x);
    const front = ease(73, 124, z);
    const socket = ease(width + 6, width - 3, abs(X - eyeX)) * front;
    const f = (k, dx, dy, dz) => {
      const q = v(dx, dy, dz)
        .applyMatrix3(inverse)
        .multiplyScalar(0.001 * front);
      target[k].push(...q.toArray().map((x) => Math.round(x * 32768) / 32768));
    };
    const yEye = y - eyeY;
    const lid = socket * ease(19, 5, abs(yEye));
    const brow = bell(X - eyeX + 4, 24) * bell(yEye - 19, 12);
    const chin =
      ease(lipX + 2, lipX - 4.7, y) * ease(67, 21, X) * ease(78, 111, y);
    const cupid = bell(X, 17) * bell(y - lipX - 6, 4.6);
    const crease = bell(X - 29, 13) * bell(y - lipX, 9);
    const cheek = bell(X - 42, 21) * bell(y - eyeY + 19, 13);
    const side = Math.sign(x);
    f(0, 0, -(yEye * 0.84 + 1.42) * lid, 0.62 * lid);
    f(
      1,
      -1.81 * side * brow,
      -(2.3 + ease(44, 20, X) * 2.2) * brow + 0.7 * cheek,
      1.76 * brow,
    );
    f(
      2,
      -1.42 * side * crease,
      -10.6 * chin + 1.45 * cupid,
      -2.34 * chin + 1.07 * cupid,
    );
    f(
      3,
      1.75 * side * crease,
      3.25 * cheek - 2.32 * crease + 1.34 * cupid,
      2.4 * cheek,
    );
    f(
      4,
      0.61 * side * brow,
      (side === 1 ? 4.85 : 2.2) * brow - 0.63 * crease,
      -0.69 * brow,
    );
  }
  face.setAttribute(
    "_LANDMARK",
    a.accessor("VEC3", new Float32Array(reference)),
  );
  for (const p of [face, hair]) {
    for (let i = 0; i < names.length; i++) {
      const values =
        p === face
          ? new Float32Array(target[i])
          : new Float32Array(3 * p.getAttribute("POSITION").getCount());
      p.addTarget(
        a.doc
          .createPrimitiveTarget()
          .setAttribute("POSITION", a.accessor("VEC3", values)),
      );
    }
  }
  mesh
    .setWeights(names.map(() => 0))
    .setExtras({ ...mesh.getExtras(), targetNames: names });
  face.getMaterial().setExtras({ face: landmarks });
  for (const side of [-1, 1]) {
    const p = v(side * earX * 0.001, a.height + earY * 0.001, earZ * 0.001);
    a.silver.ovum(p, [0.0046, 0.0046, 0.0044], "head", color(0xd6d8db), 9, 5);
    a.silver.ovum(
      p.add(v(0.0004 * side, 0.001, 0.003)),
      [0.003, 0.003, 0.002],
      "head",
      color(0xffffff),
      6,
      3,
    );
  }
}
