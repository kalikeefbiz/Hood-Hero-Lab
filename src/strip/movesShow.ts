// ?sandbox&moves&review=<character id>: someone on Astra's body goes through every action move on Lil Bit
// Lane's real fences and the review car, with the name of each on screen, so the owner can judge them on a
// phone. Throwaway sandbox only, like the walking loop in reviewFixture.ts.
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { AstraAvatar, ASTRA_CAST } from "./player/astraAvatar";
import { MAP_SOLIDS } from "./player/collision";
import { PlayerController } from "./player/controller";
import { MOVES_SOLIDS } from "./movesReview";
import type { ReviewFixture } from "./reviewFixture";
import { uiRoot } from "./uiRoot";

/** Where the player stands to watch. */
export const SHOW_START = { x: -33, z: 9.4, heading: Math.PI, pitch: 0.2 };
const NORTH = Math.PI, SOUTH = 0, WEST = -Math.PI / 2, EAST = Math.PI / 2;

interface Step {
  name: string;
  go?: [x: number, z: number]; run?: boolean;
  face?: number;
  jump?: boolean; crouch?: boolean;
  act?: (a: AstraAvatar) => void;
  secs?: number;
}
const aim = (hand: "drawOneHand" | "drawTwoHand") => (a: AstraAvatar) => { a.setArmed(true); a.perform(hand, true); };
const shot = (a: AstraAvatar) => a.triggerRecoil();

export const SHOW: readonly Step[] = [
  { name: "Idle", face: SOUTH, secs: 3 },
  { name: "Walk", go: [-28, 6.6] }, { name: "Run", go: [-39, 6.6], run: true },
  { name: "Jump", face: SOUTH, secs: 0.6 }, { name: "Jump", jump: true, secs: 0.6 },
  { name: "Running jump", go: [-35, 6.6], run: true }, { name: "Running jump", jump: true },
  { name: "Run", go: [-27.6, 6.6], run: true }, { name: "Walk", go: [-27.6, 1.6] }, { name: "Walk", go: [-30.5, 0.95] },
  { name: "Vault", face: NORTH, secs: 0.5 }, { name: "Vault", jump: true, secs: 0.8 },
  { name: "Vault", face: SOUTH, secs: 0.6 }, { name: "Vault", jump: true, secs: 0.4 },
  { name: "Walk", go: [-36, 0.95] },
  { name: "Climb", face: NORTH, secs: 0.5 }, { name: "Climb", jump: true, secs: 0.8 },
  { name: "Climb", face: SOUTH, secs: 0.6 }, { name: "Climb", jump: true, secs: 0.4 },
  { name: "Walk", go: [-36, 6] }, { name: "Walk", go: [-32.6, 5.7] },
  { name: "Take cover", crouch: true, secs: 2 }, { name: "Move along cover", go: [-29.4, 5.4] }, { name: "Take cover", secs: 1.5 },
  { name: "Crouch", crouch: false, go: [-29, 7.2] }, { name: "Crouch", crouch: true, face: SOUTH, secs: 2 }, { name: "Crouch walk", go: [-33.5, 7.2] },
  { name: "Draw", crouch: false, face: WEST, act: (a) => a.setWeaponDrawn(true), secs: 1.2 },
  { name: "Gun low, running", go: [-39, 7.2], run: true }, { name: "Gun low", face: EAST, secs: 1 },
  { name: "One-hand aim", act: aim("drawOneHand"), secs: 1.6 }, { name: "Shoot", act: shot, secs: 0.8 }, { name: "Shoot", act: shot, secs: 1 },
  { name: "Two-hand aim", act: (a) => { a.release(); aim("drawTwoHand")(a); }, secs: 2 }, { name: "Shoot", act: shot, secs: 1 },
  { name: "Duck and reload", crouch: true, act: (a) => { a.release(); a.triggerReload(); }, secs: 1.8 },
  { name: "Up from cover to shoot", act: (a) => { a.setCombatPose("aim"); shot(a); }, secs: 1.8 },
  { name: "Put it away", crouch: false, act: (a) => { a.release(); a.setCombatPose("none"); a.setWeaponDrawn(false); a.setArmed(false); }, secs: 1.4 },
  { name: "Walk", go: [-33, 6.6] },
];

export function startMovesShow(id: string, scene: THREE.Scene, loader: GLTFLoader, url: (p: string) => string): ReviewFixture | null {
  const spec = ASTRA_CAST[id];
  if (!spec) return null;
  const avatar = new AstraAvatar(spec, loader, url);
  avatar.root.name = `review:${id}`;
  scene.add(avatar.root);
  const body = new PlayerController({ x: -33, z: 6.6, heading: SOUTH, arrivalKinds: [], solids: { ...MAP_SOLIDS, rects: [...MAP_SOLIDS.rects, ...MOVES_SOLIDS] } });
  const caption = document.createElement("div");
  caption.id = "moves-show";
  caption.style.cssText = "position:fixed;top:calc(env(safe-area-inset-top) + 74px);left:50%;transform:translateX(-50%);padding:8px 16px;border-radius:20px;background:#0c0d11d1;color:#f4f2ec;font:600 16px system-ui;pointer-events:none;z-index:5;white-space:nowrap";
  uiRoot().append(caption);
  let i = -1, t = 0;
  const next = () => {
    i = (i + 1) % SHOW.length; t = 0;
    const s = SHOW[i];
    caption.textContent = s.name;
    if (s.crouch !== undefined) body.crouch(s.crouch);
    if (s.jump) body.jump();
    s.act?.(avatar);
  };
  return {
    root: avatar.root, avatar,
    get phase() { return SHOW[Math.max(0, i)].name; },
    update(dt: number) {
      if (!avatar.loaded) { avatar.update(dt, body); return; }
      if (i < 0) next();
      const s = SHOW[i];
      t += dt;
      let input = { x: 0, y: 0, cameraYaw: 0, run: false }, there = true;
      if (s.go) {
        const dx = s.go[0] - body.x, dz = s.go[1] - body.z, d = Math.hypot(dx, dz);
        there = d < (s.run ? 0.5 : 0.15) || t > 12;
        if (!there) input = { x: 0, y: s.run ? 1 : 0.6, cameraYaw: Math.atan2(dx, dz), run: Boolean(s.run) };
      }
      body.update(dt, input);
      if (s.face !== undefined && !body.busy) {
        const turn = Math.atan2(Math.sin(s.face - body.heading), Math.cos(s.face - body.heading));
        body.heading += turn * Math.min(1, dt * 7);
      }
      avatar.update(dt, body);
      if (there && !body.busy && t >= (s.secs ?? 0)) next();
    },
  };
}
