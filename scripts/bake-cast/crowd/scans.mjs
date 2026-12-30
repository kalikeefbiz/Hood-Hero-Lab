// Where each scanned head sits on BHLab's dressed body, for tools/mc-likeness/build-bust.sh over there.
// Measured in the scan's own units (its height is about 1.9): heights of the eyes, nose, mouth and chin, half the
// distance between the eyes, and how far forward the nose comes; on a bald scan, the ear's front, back and top as well. The head is then sized eyes to chin like everyone else's.
const MAN = { eye: 1.703, face: 0.121, front: -0.131, set: { EASE_TOP: 1.565, EASE_LOW: 1.51, STRETCH: 0.02, NAPE: 0.03 } };
const WOMAN = { eye: 1.674, face: 0.107, front: -0.12, set: { EASE_TOP: 1.53, EASE_LOW: 1.48, STRETCH: 0 } };
const at = (sex, eye, nose, mouth, chin, eyeX, front, ear = null, set = {}) => {
  const S = sex.face / (eye - chin), Z = sex.eye - S * eye, h = (v) => +(Z + S * v).toFixed(4);
  return { set: { S: +S.toFixed(4), X: 0, Y: +(sex.front + S * front).toFixed(4), Z: +Z.toFixed(4), ...sex.set, ...set },
    face: { eye: h(eye), nose: h(nose), mouth: h(mouth), chin: h(chin), eyeX: +(S * eyeX).toFixed(4), front: sex.front,
      ...(ear ? { ear: [+(sex.front + S * (front - ear[0])).toFixed(4), +(sex.front + S * (front - ear[1])).toFixed(4), h(ear[2])] } : {}) } };
};
export const SCANS = {
  "dre-reservoir": at(MAN, 0.31, 0.19, 0.02, -0.19, 0.155, 0.54), "hector-auto": at(MAN, 0.43, 0.27, 0.13, -0.1, 0.135, 0.54),
  "mr-harris": at(MAN, 0.47, 0.32, 0.17, 0, 0.13, 0.46), "nell-price": at(MAN, 0.35, 0.22, 0.11, -0.09, 0.113, 0.445),
  "pops-leonard": at(MAN, 0.45, 0.25, 0.06, -0.13, 0.165, 0.58), "reggie-auto": at(MAN, 0.26, 0.1, -0.02, -0.24, 0.145, 0.535),
  "ty-ty": at(MAN, 0.46, 0.31, 0.18, 0, 0.14, 0.49), "unc-ray": at(MAN, 0.34, 0.18, 0.02, -0.18, 0.15, 0.545),
  "miss-denise": at(WOMAN, 0.38, 0.25, 0.11, -0.07, 0.135, 0.45), "miss-pat": at(WOMAN, 0.43, 0.27, 0.13, -0.06, 0.145, 0.47),
  "miss-rochelle": at(WOMAN, 0.32, 0.14, 0, -0.19, 0.145, 0.54), "miss-viv": at(WOMAN, 0.47, 0.32, 0.17, 0, 0.135, 0.47),
  "ms-tonya": at(WOMAN, 0.25, 0.12, -0.03, -0.18, 0.13, 0.44), "shay-reservoir": at(WOMAN, 0.42, 0.26, 0.11, -0.05, 0.15, 0.44),
  // Bald ones: hair.py can give them any cut
  "police-m-03": at(MAN, 0.282, 0.02, -0.14, -0.42, 0.19, 0.667, [0, -0.25, 0.328]), "police-f-02": at(WOMAN, 0.266, 0.012, -0.145, -0.42, 0.2, 0.64, [0.01, -0.226, 0.303]),
};
