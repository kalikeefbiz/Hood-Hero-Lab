import type { Mesh, Object3D, SkinnedMesh } from "three";
import type { Rig } from "../rig.js";
/** What a character has on (BHLab docs/WARDROBE.md). */
export class Closet {
  constructor(model: Object3D, adapt: (skin: SkinnedMesh) => Mesh, options?: { fit?: unknown });
  readonly meshes: Mesh[];
  readonly worn: Map<string, Mesh[]>;
  outfit(ids: readonly string[]): Promise<void>;
  wear(id: string): Promise<void>;
  remove(id: string): Promise<void>;
  /** Hide or show a worn piece without unloading it. */
  show(id: string, on: boolean): void;
  tick(dt: number, rig: Rig): void;
}
