import { weights, sat } from "./surface.mjs";

// Four arcs per limb, driven after the final pose is known. All intermediate
// joints are concentric, children of the distal bone. No corrective joint
// can move a hand or foot, or interfere with a retargeted animation.
export const arcs = [
  ["deltoid", "clavicle", "upperarm"],
  ["elbow", "upperarm_twist", "lowerarm"],
  ["seat", "pelvis", "thigh"],
  ["knee", "thigh_twist", "calf"],
];
export function articulation(a) {
  for (const side of ["_l", "_r"])
    for (const [name, from, to] of arcs) {
      const end = to + side;
      for (let i = 1; i < 4; i++) {
        a.bone(name + i + side, end, a.p(end)).setExtras({
          bendFrom: from === "pelvis" ? from : from + side,
          blend: i / 4,
        });
      }
    }
}
export function arcWeights(name, side, t) {
  const [, start, end] = arcs.find(([key]) => name === key);
  const nodes = [
    start === "pelvis" ? start : start + side,
    name + 1 + side,
    name + 2 + side,
    name + 3 + side,
    end + side,
  ];
  const k = sat(t) * 4,
    i = Math.min(3, Math.floor(k));
  return weights(nodes[i], nodes[i + 1], k - i);
}
