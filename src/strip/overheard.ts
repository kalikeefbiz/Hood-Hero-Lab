// The street out loud: two people who are talking, close to the player, say something, in words over their heads. An
// argument is heard from further off, and somebody the player nearly runs over has a word about it. One
// conversation at a time, with quiet in between. What they say is story/overheardLines.ts; this picks who and what.
import * as THREE from "three";
import type { ActiveSituationView } from "../sim/streetSituations";
import type { StreetPersonKind } from "../sim/streetTypes";
import type { Deed } from "../systems/StreetName";
import type { GeoDistrictId } from "./cityGeography";
import { LABEL_LAYER } from "./pins";
import { ABOUT_YOU, ARGUES, BRUSHED, CHATS, NEWS, RINGSIDE, type Chat } from "./story/overheardLines";

export interface Voice {
  id: string; x: number; z: number; kind: StreetPersonKind;
  /** Somebody with a name: they keep to small talk that could be anybody's. */
  named: boolean;
  /** Top of the head above the ground. */
  top: number;
  /** In a conversation already, by what their body is doing, or walking next to `mate`. */
  talks: boolean;
  mate?: string;
  moving: boolean;
}
export interface Ears {
  player: { x: number; z: number; speed: number };
  hour: number; hood: GeoDistrictId | null;
  /** The loudest thing this hood has on the player, and a key that changes when it is another one. */
  deed: { deed: Deed; key: string } | null;
  /** Hands were thrown in this hood in the last day, and it has had time to get round. */
  news: boolean;
  argument: ActiveSituationView | null;
  /** Nothing between two places. */
  clear: (ax: number, az: number, bx: number, bz: number) => boolean;
  seen: (x: number, z: number) => boolean;
  /** Something else has the player's attention: a card, a fight, a story scene. */
  quiet: boolean;
}

/** Metres: how close to catch a conversation, to keep hearing it, and to hear an argument; how near running past somebody is too near. */
const HEAR = 7.5, LOSE = 10.5, LOUD = 15, BRUSH = 1.05, TOGETHER = 2.8;
/** Seconds of quiet between conversations, and before the same two are heard again. */
const QUIET = 7, SAME = 50;
const reading = (line: string) => 1.5 + line.length * 0.05;
export const inHours = (hour: number, c: Pick<Chat, "from" | "to">) => c.from === undefined || c.to === undefined || (hour >= c.from && hour < c.to) || (hour + 24 >= c.from && hour + 24 < c.to);
export const fits = (c: Chat, kind: StreetPersonKind, named: boolean, hood: GeoDistrictId | null, hour: number) =>
  (!named || (!c.who && !c.hoods)) && (!c.who || c.who.includes(kind)) && (!c.hoods || (hood !== null && c.hoods.includes(hood))) && inHours(hour, c);

/** Words over a head. Drawn once for each line. */
class Bubble {
  private readonly canvas = document.createElement("canvas");
  private texture: THREE.CanvasTexture | null = null;
  readonly sprite = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, sizeAttenuation: false, transparent: true, toneMapped: false }));
  private text = ""; private w = 0; private h = 0; private age = 0; private left = 0;
  id = "";
  constructor(scene: THREE.Scene) {
    this.sprite.name = "overheard"; this.sprite.renderOrder = 1000; this.sprite.layers.set(LABEL_LAYER); this.sprite.visible = false;
    scene.add(this.sprite);
  }
  get busy() { return this.left > 0; }
  say(id: string, text: string, loud = false) {
    this.id = id; this.age = 0; this.left = reading(text);
    if (text === this.text) return;
    this.text = text;
    const k = 2, size = 14, font = `${loud ? 700 : 500} ${size * k}px system-ui, sans-serif`, g = this.canvas.getContext("2d")!;
    g.font = font;
    const rows: string[] = [];
    for (const word of text.split(" ")) {
      const last = rows.length - 1;
      if (last >= 0 && g.measureText(`${rows[last]} ${word}`).width < 225 * k) rows[last] += ` ${word}`; else rows.push(word);
    }
    this.w = Math.max(...rows.map((r) => g.measureText(r).width)) / k + 20; this.h = rows.length * 18 + 12;
    this.canvas.width = Math.ceil(this.w * k); this.canvas.height = Math.ceil((this.h + 6) * k);
    g.scale(k, k);
    g.fillStyle = loud ? "rgba(92,22,18,0.9)" : "rgba(244,242,236,0.94)";
    g.beginPath(); g.roundRect(0, 0, this.w, this.h, 11); g.fill();
    g.beginPath(); g.moveTo(this.w / 2 - 6, this.h - 0.5); g.lineTo(this.w / 2 + 6, this.h - 0.5); g.lineTo(this.w / 2, this.h + 6); g.fill();
    g.fillStyle = loud ? "#fff4ec" : "#17181c"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = `${loud ? 700 : 500} ${size}px system-ui, sans-serif`;
    rows.forEach((r, i) => g.fillText(r, this.w / 2, 6 + 18 * i + 9.5));
    this.h += 6;
    // A new size needs a new texture.
    this.texture?.dispose();
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.sprite.material.map = this.texture; this.sprite.material.needsUpdate = true;
  }
  /** `at`: whoever says it, or null when they are gone. */
  step(dt: number, at: Voice | null, ground: number, px: number, hide: boolean) {
    this.left -= dt; this.age += dt;
    if (!at) this.left = 0;
    this.sprite.visible = this.left > 0 && !hide;
    if (!at || this.left <= 0) return;
    this.sprite.position.set(at.x, ground + at.top, at.z);
    // Above the name tag, where there is one.
    this.sprite.center.set(0.5, at.named ? -16 / this.h : 0);
    const pop = Math.min(1, 0.75 + this.age * 2.5);
    this.sprite.scale.set(this.w * px * pop, this.h * px * pop, 1);
    this.sprite.material.opacity = Math.min(1, this.age * 8, this.left * 5);
  }
  stop() { this.left = 0; this.sprite.visible = false; }
  dispose() { this.texture?.dispose(); this.sprite.material.dispose(); this.sprite.removeFromParent(); }
}

export function startOverheard(scene: THREE.Scene, ground: (x: number, z: number) => number, roll: () => number = Math.random) {
  const main = new Bubble(scene), aside = new Bubble(scene);
  let talk: { a: string; b: string; lines: readonly string[]; n: number } | null = null, wait = 3, shout = 0, turn = 0, brushed = 0;
  const heard = new Map<string, number>(), said: string[] = [];
  let clock = 0;
  const pick = <T>(list: readonly T[]) => list[Math.floor(roll() * list.length) % list.length]!;
  /** Something nobody has said lately. */
  function fresh(list: readonly Chat["lines"][]): Chat["lines"] | null {
    const left = list.filter((l) => !said.includes(l[0]));
    return left.length ? pick(left) : null;
  }
  function start(a: Voice, b: Voice, e: Ears) {
    const ok = (list: readonly Chat[]) => list.filter((c) => fits(c, a.kind, a.named, e.hood, e.hour)).map((c) => c.lines);
    const you = e.deed && !a.named && !b.named && !said.includes(e.deed.key) && Math.hypot(a.x - e.player.x, a.z - e.player.z) > 2 ? ABOUT_YOU[e.deed.deed] : undefined;
    let lines = you ? pick(you) : null;
    if (you) said.push(e.deed!.key);
    if (!lines && e.news && !a.named && roll() < 0.3) lines = fresh(ok(NEWS));
    // What only fits here, now or them, ahead of what fits anybody.
    const all = CHATS.filter((c) => fits(c, a.kind, a.named, e.hood, e.hour)), own = all.filter((c) => c.who || c.hoods || c.from !== undefined);
    if (!lines && roll() < 0.65) lines = fresh(own.map((c) => c.lines));
    lines ??= fresh(all.map((c) => c.lines)) ?? pick(all).lines;
    said.push(lines[0]);
    while (said.length > 34) said.shift();
    talk = { a: a.id, b: b.id, lines, n: 0 };
    heard.set([a.id, b.id].sort().join(), clock);
    main.say(a.id, lines[0]);
  }

  return {
    /** Whose turn it is, for the hands and the head of the two who are heard. */
    role: (id: string): "talk" | "listen" | null => (talk && main.busy && (id === talk.a || id === talk.b) ? (main.id === id ? "talk" : "listen") : null),
    get talking() { return talk; },
    step(dt: number, px: number, people: ReadonlyMap<string, Voice>, e: Ears) {
      clock += dt; wait -= dt; shout -= dt; brushed -= dt;
      const far = (v: Voice) => Math.hypot(v.x - e.player.x, v.z - e.player.z);
      // Somebody nearly run over.
      if (!e.quiet && e.player.speed > 3.6 && brushed <= 0 && !aside.busy) {
        for (const v of people.values()) if (!v.named && v.kind !== "police" && far(v) < BRUSH) { aside.say(v.id, pick(BRUSHED)); brushed = 14; break; }
      }
      const arg = e.argument && !e.quiet && Math.hypot(e.argument.x - e.player.x, e.argument.z - e.player.z) < LOUD && (e.argument.phase === "escalating" || e.argument.phase === "climax") ? e.argument : null;
      if (arg) {
        if (talk) { talk = null; main.stop(); }
        wait = Math.max(wait, 5);
        if (shout <= 0 && !main.busy) {
          const words = ARGUES[arg.cause] ?? ARGUES.any, about = roll() < 0.3 ? ARGUES.any : words;
          const ring = arg.isHands ? [...people.values()].filter((v) => v.id !== arg.instigatorId && v.id !== arg.targetId && Math.hypot(v.x - arg.x, v.z - arg.z) < 8 && !v.named) : [];
          const id = arg.isHands ? (ring.length ? pick(ring).id : "") : turn % 2 ? arg.targetId : arg.instigatorId, v = people.get(id);
          if (v && e.seen(v.x, v.z) && e.clear(v.x, v.z, e.player.x, e.player.z)) {
            const list = arg.isHands ? RINGSIDE : turn % 2 ? about.answers : about.starts;
            main.say(id, list[(turn >> 1) % list.length]!, true);
          }
          turn++; shout = arg.isHands ? 2.6 : 0.25;
        }
      } else if (talk) {
        const a = people.get(talk.a), b = people.get(talk.b);
        if (e.quiet || !a || !b || Math.hypot(a.x - b.x, a.z - b.z) > TOGETHER + 1 || Math.min(far(a), far(b)) > LOSE) { talk = null; main.stop(); wait = 3; }
        else if (!main.busy) {
          talk.n++;
          if (talk.n < talk.lines.length) main.say(talk.n % 2 ? talk.b : talk.a, talk.lines[talk.n]!);
          else { talk = null; wait = QUIET + 6 * roll(); }
        }
      } else if (wait <= 0 && !e.quiet && !main.busy) {
        wait = 0.5;
        let best: [Voice, Voice] | null = null, near = HEAR;
        for (const a of people.values()) {
          const d = far(a);
          if (d >= near || !(a.talks || a.mate) || a.kind === "police") continue;
          let b: Voice | undefined = a.mate ? people.get(a.mate) : undefined, gap = TOGETHER;
          if (b && Math.hypot(a.x - b.x, a.z - b.z) > TOGETHER) b = undefined;
          if (!b) for (const o of people.values()) { const g = Math.hypot(o.x - a.x, o.z - a.z); if (o.id !== a.id && o.talks && o.kind !== "police" && g < gap) { gap = g; b = o; } }
          if (!b || clock - (heard.get([a.id, b.id].sort().join()) ?? -SAME) < SAME) continue;
          if (!e.seen(a.x, a.z) || !e.seen(b.x, b.z) || !e.clear(a.x, a.z, e.player.x, e.player.z)) continue;
          near = d; best = [a, b];
        }
        if (best) start(best[0], best[1], e);
        if (heard.size > 60) for (const [k, t] of heard) if (clock - t > SAME) heard.delete(k);
      }
      for (const b of [main, aside]) { const v = people.get(b.id) ?? null; b.step(dt, b.busy ? v : null, v ? ground(v.x, v.z) : 0, px, e.quiet); }
    },
    dispose() { main.dispose(); aside.dispose(); },
  };
}
