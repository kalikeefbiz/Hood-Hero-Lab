// Puts a loaded GLB scene (or a clone of one) where layout.ts says (Claude, HH-ENV-01).
import type * as THREE from "three";
import type { Placed } from "./layout";

/**
 * Position, turn and trim one placement. The whole rotation is set, not just `.y`: a clone copies
 * its source's quaternion, and a source turned 180° reads back as Euler (π, 0, π). Setting only
 * `.y = 0` on that clone left it turned around, so which repeated buildings stood backwards with
 * their porch in the road depended on which copy happened to load first.
 */
export function applyPlacement(obj: THREE.Object3D, a: Placed): THREE.Object3D {
  obj.position.set(a.x, 0, a.z);
  obj.rotation.set(0, a.rotY ?? 0, 0);
  // Which placement this is, for the environment audit (envAudit.ts) and review tools.
  obj.userData.placed = a;
  // Clones share geometry, so a left-out part is hidden on this instance, not deleted.
  if (a.omit) obj.traverse((o) => { if (a.omit!.includes(o.name)) o.visible = false; });
  return obj;
}
