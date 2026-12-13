import { expressions } from "./expression.mjs";
import { Matrix4 } from "three";
import { v, abs, mix, ease, min, hypot } from "./surface.mjs";

// The supplied likeness includes a skirt cut from its original shoulders.
// Bring the skirt inside the new neck and feather the transition below the jaw.
// Quantized glTF skin bind matrices include the per-mesh centering transform.
export function face(a) {
  const skin = a.head.getSkin(),
    prim = a.head.getMesh().listPrimitives()[0];
  const pos = prim.getAttribute("POSITION");
  const toWorld = new Matrix4()
    .fromArray(skin.listJoints()[0].getWorldMatrix())
    .multiply(
      new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(0, [])),
    );
  const toMesh = toWorld.clone().invert();
  for (let i = 0; i < pos.getCount(); i++) {
    const p = v().fromArray(pos.getElement(i, [])).applyMatrix4(toWorld);
    const y = p.y - a.height;
    if (y > 0.15) continue;
    const radius = hypot(p.x, p.z - 0.023);
    const limit = (0.052 + 0.012 * ease(0.071, 0.105, y)) * a.build;
    const chin =
      ease(0.089, 0.115, p.z) *
      ease(0.068, 0.029, abs(p.x)) *
      ease(0.074, 0.088, y);
    const scale = mix(
      min(1, limit / (radius || 1)),
      1,
      Math.max(chin, ease(0.095, 0.139, y)),
    );
    p.x *= scale;
    p.z = 0.023 + (p.z - 0.023) * scale;
    pos.setElement(i, p.applyMatrix4(toMesh).toArray());
  }
  expressions(a, toWorld);
}
