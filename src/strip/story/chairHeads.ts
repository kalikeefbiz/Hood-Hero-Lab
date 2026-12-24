// The three heads in Unc Ray's chair, as pictures: where each one's line runs, and what grows past it.
// The pictures are made by scripts/bake-chair.mjs from the people in the city, seen from where the barber stands;
// bake again when one of them gets a new head, and move the line here if it no longer sits on theirs.
import type { CustomerId } from "../../systems/SidewalkCuts";

/** All of it is in the picture's own pixels, WIDE by TALL. */
export const WIDE = 780, TALL = 1000;
export type Pt = readonly [number, number];
export interface ChairHead {
  /** The lines to cut, each from left to right with the hair above it (side 1) or below it (side -1). */
  lines: { points: readonly Pt[]; side: 1 | -1 }[];
  /** What has grown past the line. */
  fuzz: { color: string; light: string; reach: number };
  /** Where the cape closes round the neck. */
  cape: number;
  /** Hair hanging in front of the line, which the clippers pass behind. */
  front?: readonly (readonly Pt[])[];
  /** A hot towel laid over the face, from here down. */
  towel?: number;
}
const flip = (points: readonly Pt[], middle: number): Pt[] => points.map(([x, y]): Pt => [2 * middle - x, y]).reverse();
const RIQ: Pt[] = [[133, 236], [143, 300], [168, 346], [210, 372], [254, 354], [296, 318]];

export const HEADS: Record<CustomerId, ChairHead> = {
  "mr-lewis": {
    lines: [{ points: [[186, 505], [204, 432], [236, 384], [330, 380], [430, 379], [540, 384], [582, 430], [604, 505]], side: 1 }],
    fuzz: { color: "#55524d", light: "#8f8b84", reach: 40 }, cape: 890, towel: 600,
  },
  "big-riq": {
    lines: [{ points: RIQ, side: -1 }, { points: flip(RIQ, 389), side: -1 }],
    fuzz: { color: "#1c1512", light: "#4a4038", reach: 42 }, cape: 700,
  },
  boogie: {
    lines: [{ points: [[204, 344], [300, 338], [400, 332], [480, 338], [560, 344], [584, 356], [592, 418]], side: 1 }],
    fuzz: { color: "#1d1410", light: "#3f2d22", reach: 42 }, cape: 890,
    front: [
      [[175, 230], [172, 310], [160, 330], [158, 360], [152, 420], [158, 470], [170, 482], [188, 478], [185, 357], [200, 345], [200, 230]],
      [[290, 230], [265, 280], [262, 330], [255, 380], [247, 425], [247, 448], [262, 459], [275, 445], [283, 390], [290, 350], [296, 310], [310, 260], [330, 230]],
      [[487, 230], [476, 280], [484, 310], [484, 370], [490, 390], [502, 404], [515, 390], [518, 330], [520, 270], [510, 230]],
      [[505, 240], [519, 300], [519, 370], [522, 410], [530, 460], [540, 485], [552, 489], [559, 475], [552, 420], [550, 380], [546, 350], [542, 310], [532, 270], [518, 240]],
      [[580, 230], [585, 300], [600, 330], [615, 380], [635, 397], [651, 385], [640, 340], [620, 320], [608, 280], [598, 230]],
    ],
  },
};
