import { expressions } from "./expression.mjs";
import { rebuild } from "./neck.mjs";
import { Matrix4 } from "three";

export function face(a) {
  const skin = a.head.getSkin(),
    prim = a.head.getMesh().listPrimitives()[0];
  const toWorld = new Matrix4()
    .fromArray(skin.listJoints()[0].getWorldMatrix())
    .multiply(
      new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(0, [])),
    );
  rebuild(a, toWorld, prim);
  expressions(a, toWorld);
  prim.getMaterial().setExtras({
    ...prim.getMaterial().getExtras(),
    complexion: a.skinColor.toArray(),
  });
}
