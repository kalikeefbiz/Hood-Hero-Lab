// What each gun does when it hits, and where. Everybody goes into a shootout with 100 and is out of it at 0, so nobody
// is finished by one round to the body. The Law-19 and its switch fire the same round: the switch only fires it faster
// than anybody can hold it still. The ARP fires a rifle round.
//
// Every number is a first guess to be tuned by playing it.
import type { EquipmentId } from "./Equipment";

export type HitZone = "body" | "head";
export interface Gun {
  /** Out of 100, by where it lands. Over 100 goes through whatever they have on. */
  body: number; head: number;
  /** Shortest time between rounds, in milliseconds, and whether it keeps going while the trigger is held. */
  every: number; auto: boolean;
  /** How far it is as good as point blank, and what is left of the aim at 28 metres. */
  sure: number; far: number;
  /** What each round straight after another leaves of the aim, and the least it can come to. */
  climb: number; wildest: number;
}
export const GUNS: Record<EquipmentId, Gun> = {
  "law-19": { body: 28, head: 75, every: 400, auto: false, sure: 9, far: 0.5, climb: 0.92, wildest: 0.75 },
  "law-19-switch": { body: 28, head: 75, every: 100, auto: true, sure: 6, far: 0.25, climb: 0.8, wildest: 0.28 },
  arp: { body: 46, head: 125, every: 300, auto: false, sure: 18, far: 0.8, climb: 0.88, wildest: 0.65 },
};
export const FULL = 100;
/** A head is a smaller thing to hit. */
export const HEAD_AIM = 0.45;
/** Rounds this close together are one burst. */
const BURST = 700;
const RANGE = 28;

/** What is left of a clean aim: how far off they are, how many rounds just went before this one, and what they aim at. */
export function steadiness(gun: Gun, metres: number, before: number, zone: HitZone) {
  const reach = metres <= gun.sure ? 1 : 1 - (1 - gun.far) * Math.min(1, (metres - gun.sure) / (RANGE - gun.sure));
  return reach * Math.max(gun.wildest, gun.climb ** before) * (zone === "head" ? HEAD_AIM : 1);
}
/** Rounds in the burst this one belongs to, before it. `times`: when this person fired, oldest first. */
export function burst(times: readonly number[], now: number) {
  let n = 0, next = now;
  for (let i = times.length - 1; i >= 0 && next - times[i] < BURST; i--) { n++; next = times[i]; }
  return n;
}
/** `worn`: the target's own defense, which takes a little off. */
export const damage = (gun: Gun, zone: HitZone, worn: number) => Math.round(gun[zone] * (1 - Math.min(0.2, worn * 0.03)));
