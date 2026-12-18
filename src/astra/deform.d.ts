import type { DataTexture, Mesh, SkinnedMesh, Vector2 } from "three";
import type { Rig } from "./rig.js";
/** Swaps a SkinnedMesh for a Mesh drawn by Astra's dual-quaternion palette shader with 13 correctives. */
export function adapt(skin: SkinnedMesh, rig: Rig, palette: DataTexture, follow: Vector2): Mesh;
