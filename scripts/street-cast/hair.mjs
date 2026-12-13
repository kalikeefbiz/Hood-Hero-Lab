import { Matrix4 } from "three";
import { v, sin, cos, tau, color, ease, weights, stitch } from "./surface.mjs";

export function hair(a) {
  if (!a.player) return;
  const pivot = v(0, a.height + 0.224, -0.057);
  const tail = a.bone("ponytail", "head", pivot);
  const scalp = a.head.getMesh().listPrimitives()[1],
    skin = a.head.getSkin();
  const slot = skin.listJoints().length,
    head = skin.listJoints().indexOf(a.nodes.get("head"));
  const matrices = skin.getInverseBindMatrices();
  const bind = new Matrix4()
    .fromArray(skin.listJoints()[0].getWorldMatrix())
    .multiply(new Matrix4().fromArray(matrices.getElement(0, [])));
  const addition = new Matrix4()
    .fromArray(tail.getWorldMatrix())
    .invert()
    .multiply(bind);
  skin.addJoint(tail);
  matrices.setArray(
    new Float32Array([...matrices.getArray(), ...addition.elements]),
  );
  const xyz = scalp.getAttribute("POSITION"),
    js = scalp.getAttribute("JOINTS_0"),
    ws = scalp.getAttribute("WEIGHTS_0");
  for (let i = 0; i < xyz.getCount(); i++) {
    const p = v().fromArray(xyz.getElement(i, [])).applyMatrix4(bind);
    const sway =
      ease(pivot.y + 0.004, pivot.y - 0.112, p.y) * ease(-0.017, -0.055, p.z);
    if (sway <= 0) continue;
    js.setElement(i, [head, slot, 0, 0]);
    ws.setElement(i, [1 - sway, sway, 0, 0]);
  }
  // Bind the gather and the loose ends separately: the forehead should stay
  // still when the tied curls trail a quick change in head direction.
  const g = a.hair;
  g.ovum(
    pivot.clone().add(v(0, -0.004, -0.005)),
    [0.068, 0.041, 0.035],
    "head",
    color(0x170f0b),
    14,
    8,
  );
  for (let i = 0; i < 22; i++) {
    const r = (i / 22) * tau;
    const root = pivot
      .clone()
      .add(v(0.063 * sin(r), 0.034 + 0.014 * cos(r), -0.014 + 0.011 * cos(r)));
    const drop = 0.126 + 0.046 * (0.5 + 0.5 * sin(i * 11.12));
    const c = color(i % 4 === 1 ? 0x311e16 : 0x20140f);
    g.cord(
      (t) => {
        const phi = i * 3.3 + t * tau * (2.8 + 1.1 * cos(i * 4.3));
        const bulge = sin(t * Math.PI);
        const p = root
          .clone()
          .add(
            v(
              0.02 * bulge * sin(r) + 0.005 * cos(phi),
              -t * drop + 0.005 * sin(phi),
              -0.036 * bulge + 0.008 * sin(phi),
            ),
          );
        return stitch(p, weights("head", "ponytail", ease(0.13, 0.72, t)), c);
      },
      (t) => 0.0057 * (1 - 0.77 * ease(0.66, 1, t)),
      18,
      4,
    );
  }
}
