// Who can be baked, beyond the people in BHLab's wardrobe/gangs.js (those need no entry: their id is enough).

/** Characters with their own model and outfit in BHLab. `apart`: pieces the story takes off them, kept as their own mesh. */
export const OWN = {
  mega: { model: "/mega/Mega.glb", type: "male-heavy", outfit: "mega", apart: ["mega-chain"] },
  joker: { model: "/joker/Joker.glb", type: "joker", outfit: "joker" },
  dizzy: { model: "/dizzy/Dizzy.glb", type: "male-athletic", outfit: "dizzy" },
  babycanon: { model: "/baby-canon/BabyCanon.glb", type: "male-athletic", outfit: "babycanon" },
  quanny: { model: "/quanny/Quanny.glb", type: "male-athletic" },
};

const wear = (top, outer, legs, feet, more = {}) => ({ top, outer, legs, feet, ...more });
/**
 * Stand-ins: BHLab's body types with a plain face and simple hair. The Southside's neighbors until their own heads
 * are on, and the passersby. A passerby's clothes are baked pale where they can be dyed: the city gives each one its own colours.
 */
export const STAND_INS = {
  "dre-towers": { type: "male-average", skin: "#b98a6a", hair: "crop", look: wear("mc-tee:grey", "mc-hoodie:navy", "mc-jeans", "canon-shoes") },
  "miss-rochelle": { type: "female-older", skin: "#a87450", hair: "bun", look: wear("mc-tee", "mc-hoodie:burgundy", "mc-jeans:black", "mega-shoes") },
  "pops-leonard": { type: "male-older", skin: "#94643f", hair: "grey", look: wear("mc-tee:grey", "mc-hoodie", "canon-cargos:sand", "mega-shoes") },
  "tre-court": { type: "male-lean", skin: "#8a5a3a", hair: "curls", look: wear("joker-tank", null, "cargo-shorts:black", "joker-shoes:red") },
  nique: { type: "female-average", skin: "#a06c48", hair: "long", look: wear("luck-tee", null, "star-flares", "joker-shoes") },
  "miss-viv": { type: "female-heavy", skin: "#8f5f3e", hair: "bun", look: wear("mc-tee", "mc-hoodie:forest", "mc-jeans", "mega-shoes") },
  smoke: { type: "male-short", skin: "#7a4e33", hair: "crop", look: wear("yard-hoodie:olive", null, "joker-cargos:black", "canon-shoes") },
  "hector-auto": { type: "male-average", skin: "#c39a76", hair: "crop", look: wear("mc-tee:navy", null, "mc-jeans", "canon-shoes") },
  "walker-tee": { type: "male-average", skin: "#a87a58", hair: "crop", look: wear("mc-tee", null, "mc-jeans:light", "mega-shoes") },
  "walker-hoodie": { type: "male-lean", skin: "#8a5a3a", hair: "curls", look: wear("yard-hoodie", null, "joker-cargos:cream", "mega-shoes") },
  "walker-zip": { type: "male-athletic", skin: "#7a4e33", hair: "crop", look: wear("mc-tee", "mc-hoodie", "mc-jeans:light", "joker-shoes:black") },
  "walker-big": { type: "male-heavy", skin: "#94643f", hair: "crop", look: wear("mc-tee", null, "joker-cargos:cream", "mega-shoes") },
  "walker-older": { type: "male-older", skin: "#8f6244", hair: "grey", look: wear("canon-hoodie:sand", null, "mc-jeans:light", "mega-shoes") },
  "walker-woman": { type: "female-average", skin: "#a06c48", hair: "long", look: wear("mc-tee", null, "star-flares", "mega-shoes") },
  "walker-girl": { type: "female-young", skin: "#8a5a3a", hair: "bun", look: wear("luck-tee", "varsity-jacket:forest", "mc-jeans:light", "joker-shoes:black") },
  "walker-lady": { type: "female-heavy", skin: "#b98a6a", hair: "long", look: wear("mc-tee", "mc-hoodie", "mc-jeans:light", "mega-shoes") },
};
