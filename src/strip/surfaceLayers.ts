// Which surface wins where two lie in the same plane (Claude, environment pass).
//
// Road paint, kerb caps and sign faces lie flat on what they decorate, a few millimetres up at most, and packing a
// model rounds those millimetres away. The depth buffer then can't tell the two apart and they flicker as the camera
// moves. So the thin thing on top is drawn a hair nearer: by depth steps, not metres, which holds at any distance.
import type * as THREE from "three";

/** What lies on top gets the higher number. Checked in order; anything not named here is a base surface (0).
 *  Grass and paving stay equal: paths cross lawns, and tree pits sit in paving, so neither is always on top. */
const LAYERS: readonly [RegExp, number][] = [
  // The older streets and their buildings (one material per kind of surface).
  [/^S_Paint|^E_PoleGold/, 2],
  [/^E_Curb(Yel|Red)|^E_PoleWrap/, 1],
  [/^SS_ShopSigns|^LJ_SideGlass|^SS_IronFence/, 1],
  [/^SS_WhiteTrim/, 1],
  // Downtown and the Nawf (art/streets): kerb caps on paving, then paint and ironwork, then lettering, glass and shutters.
  [/^SC_Stone$/, 1],
  [/^SC_Metal$/, 2],
  [/^SC_(Lettering|North|Mural|Glass|Bulb|Neon|Shutter)$/, 3],
];
/** Depth steps per layer. Small on purpose: far off, a step is several millimetres, and a real recess must survive. */
const STEP = 4;

export const surfaceLayer = (material: string) => LAYERS.find(([name]) => name.test(material))?.[1] ?? 0;

/**
 * Depth steps nearer the camera for a material of a model. The road model of each street brings its own open ground,
 * and neighbours overlap; `ground` (0, 1, 2…) sets one street's back from the next one's. Only ever back: a house lot
 * or a path lying on it still shows.
 */
export function surfaceBias(material: string, ground = 0) {
  return surfaceLayer(material) * STEP - (material === "S_Yard" ? (ground % 4) * 2 : 0);
}

export function layerSurface(m: THREE.Material, ground = 0) {
  const bias = surfaceBias(m.name, ground);
  if (!bias) return;
  m.polygonOffset = true;
  m.polygonOffsetUnits = -bias;
  // A surface seen edge-on changes depth a lot within one pixel; this part grows with that.
  m.polygonOffsetFactor = -bias / (STEP * 8);
}
