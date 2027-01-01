// What somebody standing on the street does with themselves when nothing else asks for their hands: a while with the
// arms folded, in the pockets, on the phone, a smoke, a small fidget, or a word with whoever is next to them, and in
// between just standing (relaxedStand.ts shifts their weight all along). Worked out from who they are and the time,
// so nothing is stored and two neighbours never move in step.
import type { Doing } from "./streetGesture";

export interface Standing {
  /** On duty: thumbs on the belt or hands clasped, and no phone or cigarette. */
  officer?: boolean;
  /** The player is right there: hands stay out of the way of a conversation. */
  faced?: boolean;
  /** Whoever they are standing with. */
  mate?: number | null;
}

/** A steady number for a name, for anyone without a `look`. */
export function numberOf(name: string) {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return (h >>> 0) % 100_003;
}
/** 0 to 1, the same every time for the same two numbers. */
export function chance(a: number, b: number) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x3c6ef372, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

const FIDGETS = ["neck", "wrist", "tug"] as const;
/** How long a fidget lasts. */
const FIDGET = 2.6;

export function standing(who: number, t: number, { officer = false, faced = false, mate = null }: Standing = {}): Doing | null {
  if (mate !== null && !faced) {
    // Both work out the same conversation: it comes and goes, and one of them has the floor at a time.
    const low = Math.min(who, mate), pair = low * 31 + Math.max(who, mate), clock = t + (pair % 41);
    if (chance(pair, Math.floor(clock / 23)) < 0.7) {
      const floor = chance(pair, 7000 + Math.floor(clock / 4.6)) < 0.5;
      return floor === (who === low) ? { kind: "talk", speaks: true } : { kind: "listen" };
    }
  }
  const spell = 10 + (who % 7) * 1.3, clock = t + (who % 211) * 1.7, n = Math.floor(clock / spell), into = clock - n * spell;
  const roll = chance(who, n);
  if (officer) return roll < 0.38 ? { kind: "belt" } : roll < 0.6 ? { kind: "clasped" } : roll < 0.7 ? { kind: "folded" } : null;
  if (faced) return roll < 0.2 ? { kind: "folded" } : roll < 0.45 ? { kind: "pockets" } : null;
  if (roll < 0.17) return { kind: "folded" };
  if (roll < 0.37) return { kind: "pockets" };
  if (roll < 0.53) return { kind: "phone" };
  // Only some of them smoke.
  if (roll < 0.65) return who % 3 === 0 ? { kind: "smoke" } : { kind: "pockets" };
  if (roll < 0.85 && into > 2 && into < 2 + FIDGET) return { kind: FIDGETS[Math.floor(chance(who, n + 500) * 3)]! };
  return null;
}
