import type { BodyType } from "./types.js";
/** Reshape a mesh fitted to Astra's A01 body to a body type. Arrays are flat; influences(i) gives [[bone, weight], ...]. */
export function reshape(type: BodyType, position: Float32Array, normal: Float32Array,
  influences: (vertex: number) => [string, number][], cloth: string): { position: Float32Array; normal: Float32Array };
/** Which garment rules a mesh follows, by its name. */
export const clothOf: (mesh: string) => string;
