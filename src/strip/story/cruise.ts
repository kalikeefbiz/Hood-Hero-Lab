// Cruise night in the walkable city: Reggie outside his shop, the drive over, two cars nose to nose on Cerveza
// Boulevard and the people around them. The switches are story/switches.ts and switchView.ts, the car is
// lowrider.ts, the music groove.ts; what the night pays and changes is systems/CruiseNight.ts, through the session.
import * as THREE from "three";
import { coolWithTrio, cruiseAverage, cruiseHours, cruiseOf, cruiseOffered, cruiseOn, cruisePay, REGGIE, ROUNDS } from "../../systems/CruiseNight";
import { LABEL_LAYER } from "../pins";
import { el } from "../placePanel";
import { AstraAvatar, castSpec } from "../player/astraAvatar";
import { PASSERSBY } from "../crowdLooks";
import type { CarriedBox } from "../player/controller";
import { uiRoot } from "../uiRoot";
import type { Objective } from "./chains";
import { startGroove, type Groove } from "./groove";
import { buildLowrider, LOWRIDER } from "./lowrider";
import { away, dist, type Point } from "./route";
import { choices, speech, type SceneHost } from "./scene";
import { openSwitches, type SwitchBox } from "./switchView";
import { BEAT, SHOW } from "./switches";

/** ?sandbox&cruise starts outside No Refund Auto. */
export const CRUISE_START = { x: 1.6, z: 95.4, heading: -Math.PI / 2 - 0.3 };
const STREET = "Cerveza Blvd";
const SHOP = { reggie: { x: -2.6, z: 93, heading: 0.4 }, car: { x: -6.6, z: 95.1 } };
/** Nose to nose in the middle of the boulevard. You work the switches from the south side of Reggie's car. */
const HIS = { x: 238.2, z: 8 }, THEIRS = { x: 248.4, z: 8 };
const YOU = { x: 237, z: 10.35, heading: Math.PI }, REGGIE_AT = { x: 234.2, z: 10.7, heading: 2.5 }, RAMIREZ_AT = { x: 250.2, z: 10.5, heading: -2.4 };
const ARRIVE = { x: 233.6, z: 13, heading: 2.2 };
const NEAR = 70, GONE = 95;
/** Who is always out here, and where they stand tonight. */
const TRIO_AT: Record<string, Point> = { joker: { x: 243.1, z: 5.0 }, dizzy: { x: 241.9, z: 4.5 }, babycanon: { x: 244.3, z: 4.4 } };
const FAMILY_AT: Record<string, Point & { name: string }> = { "contact-angels": { x: 246.6, z: 4.8, name: "Marisol" }, pablo: { x: 251.4, z: 4.9, name: "Pablo" } };
/** Everybody else, on both sides. They step in as the car gets going. */
const CROWD: Point[] = [{ x: 234.4, z: 4.6 }, { x: 235.8, z: 4.1 }, { x: 237.3, z: 4.7 }, { x: 238.9, z: 4.2 }, { x: 240.4, z: 4.8 }, { x: 247.9, z: 4.2 }, { x: 249.5, z: 4.5 }, { x: 232.4, z: 6.6 }, { x: 254, z: 7 }, { x: 253.4, z: 10.8 }];
const LOOKS = ["pp-rosa", "pp-luis", "pp-gloria", "pp-manny", "pp-theo", "pp-ines", "pp-rome", "pp-lena", "pp-len", "pp-nia"];
/** The boulevard dressed up for the night: what can be dyed is bright. */
const SHIRTS = ["#b4483c", "#e8e4da", "#d9a441", "#6b4a3a", "#8d9094"];
const PHONE: CarriedBox = { w: 0.09, h: 0.16, d: 0.02 }, BOX: CarriedBox = { w: 0.22, h: 0.1, d: 0.15 };
const GRAVITY = 9.8;

const TALK = {
  offer: "“You see her? Four years I been building this car. Tonight she goes to Cerveza Boulevard. My mother’s block. But if I’m on the switches, I can’t see her. I want to stand back and SEE her. You got rhythm?”",
  first: "“This box is her heart, okay? Front, back, side to side. Listen to the music and hit it ON the beat. She climbs when you’re clean. If you just mash it, you slam my car on the street in front of my cousins.”",
  second: "“Okay! Okay. Now side to side. Make her walk. She likes that.”",
  challenge: "“Westside came all the way over here, huh? Nice paint. Let’s see if it gets off the ground. Front end only counts. I go, you go. Two times.”",
  won: "“FORTY-SEVEN is what he had! You SAW his face? My mother saw his face! Take this. Take it. You ever need a car fixed, you come to me.”",
  clean: "“He got us on the inches. So what? You see how they looked at her? That’s what I built her for. Here, this is yours.”",
  slammed: "“...I heard something crack. No, no, it’s fine. I’m a mechanic. I just took a little out for the parts. You still came out here with me.”",
};
const SAY = {
  cheer: ["“Ayyy, look at it!”", "“Otra! Otra!”", "“She’s UP there!”", "“Get this on video!”"],
  reggie: ["“That’s it! That’s it!”", "“Look at my baby!”", "“Stay with the music!”"],
  slam: ["“MY CAR! Easy!”", "“No no no no! Wait for the beat!”", "“That’s four years! Four YEARS!”"],
  ramirez: ["“That’s how we do it over here.”", "“Forty-seven. Measure it.”"],
  jokerCool: ["Joker nods at you. “You paid what you owed. Enjoy the music.”"], jokerCold: ["Joker looks at you and doesn’t say anything. He doesn’t move, either."],
  dizzyCool: ["“You got hands, bro. I ain’t gonna lie.”"], dizzyCold: ["“You lost?”"],
  canonCool: ["“Westside on the switches. That’s crazy.”"], canonCold: ["Baby Canon spits on the street and keeps staring."],
  marisol: ["“My uncle had one of these. Blue. He never let nobody touch it.”", "“You came with respect. People see that.”"],
  pablo: ["“It’s cruise night. Nobody’s working tonight. Not me, not you.”"],
};
type Ground = { x: number; z: number };

/** One car's front, back and sides in the air, and how hard it last came down. */
function bounce(car: ReturnType<typeof buildLowrider>, landed: (h: number) => void) {
  const hops = { front: { t: 1, air: 1, h: 0 }, back: { t: 1, air: 1, h: 0 }, side: { t: 1, air: 1, h: 0 } };
  let squat = 0, sink = 0, way = 1;
  return {
    throw(kind: keyof typeof hops, h: number, air: number) {
      if (kind === "side") way = -way;
      hops[kind] = { t: 0, air, h: kind === "side" ? h * way : h };
      sink = -0.5;
    },
    slam() { for (const k of ["front", "back", "side"] as const) hops[k].t = hops[k].air; squat = 0.16; sink = 1.2; },
    update(dt: number) {
      const at = { front: 0, back: 0, side: 0 };
      for (const k of ["front", "back", "side"] as const) {
        const hop = hops[k];
        if (hop.t >= hop.air) continue;
        hop.t += dt;
        const u = Math.min(1, hop.t / hop.air);
        at[k] = 4 * hop.h * u * (1 - u);
        if (u === 1) { sink += Math.min(1.1, Math.abs(hop.h) * 1.4); landed(Math.abs(hop.h)); }
      }
      // The body rides its springs.
      sink += (-squat * 260 - sink * 11) * dt;
      squat = THREE.MathUtils.clamp(squat + sink * dt, -0.07, 0.17);
      car.pose(at.front, at.back, at.side, squat);
    },
  };
}

export function mountCruise({ session, scene, living, walk, loader, url, streetReady, sound }: SceneHost) {
  const { say, dispose: hush } = speech(SAY), talk = choices();
  const me = () => walk.api.player(), state = () => session.state, night = () => cruiseOf(state());
  const wanted = () => cruiseHours(state()) && (cruiseOffered(state()) || cruiseOn(state()));
  const reggiesCar = () => buildLowrider({ paint: "#a3122a", stripe: "#f0cf7a", seats: "#efe6d6" });
  let trip: HTMLElement | null = null, gone = false, stay = false;
  interface Scene { live(dt: number): void; frame(c: THREE.PerspectiveCamera): void; dispose(): void; ready: Promise<unknown>; at: Ground; box?: SwitchBox | null; lamps: { x: number; y: number; z: number }[] }
  let set: Scene | null = null;

  /** He drives. You are there when the street is. */
  async function ride(to: "rio" | "home") {
    if (trip || document.body.classList.contains("in-combat")) return;
    const card = (trip = el("div", "story-night"));
    card.style.animation = "none";
    card.append(el("strong", "", to === "rio" ? "Cerveza Boulevard" : "No Refund Road"), el("small", "", to === "rio" ? "Rio Gabriel · cruise night" : "Back on the Westside"));
    uiRoot().append(card);
    session.cruise("drive");
    set?.dispose(); set = null; stay = false;
    const spot = to === "rio" ? ARRIVE : CRUISE_START, began = performance.now();
    walk.api.stepTo(spot); walk.api.turnTo(spot.heading);
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    await wait(1500);
    if (to === "rio") {
      while (!gone && !streetReady(STREET) && performance.now() - began < 30_000) await wait(250);
      await Promise.race([(set as Scene | null)?.ready, wait(8000)]);
    }
    await wait(400);
    card.remove(); trip = null;
    if (!gone && to === "rio" && !night()?.scores.length) say("Reggie", "“Smell that? That’s my aunt’s stand. Eat after. Come on, get on the box.”");
  }

  // ------------------------------------------------------------ outside the shop
  function atShop() {
    const car = reggiesCar(), at = SHOP.car;
    car.group.position.set(at.x, 0, at.z); scene.add(car.group);
    walk.api.setObstacles("cruise", [solid("reggies-lowrider", at)]);
    walk.api.setTask("cruise", {
      prompt() {
        if (!wanted() || dist(me(), SHOP.reggie) > 2.1) return null;
        const go = { text: "Let’s ride", act: () => { if (cruiseOffered(state())) session.cruise("take"); void ride("rio"); } };
        return { text: "Talk · Reggie", act: () => talk.ask("Reggie", TALK.offer, [go, { text: "Not tonight", act: () => {}, quiet: true }]) };
      },
      hands: () => null,
    });
    let t = 0;
    return {
      at: SHOP.reggie, ready: Promise.resolve(), lamps: [],
      live(dt: number) {
        t += dt;
        const on = wanted() && !document.body.classList.contains("in-combat");
        car.group.visible = on;
        // He can't help himself: a little front, a little back.
        car.pose(0, 0, 0, 0.03 * Math.sin(t * 1.1));
        living.stage(REGGIE, on ? { ...SHOP.reggie, heading: dist(me(), SHOP.reggie) < 5 ? away(SHOP.reggie, me()) : SHOP.reggie.heading, speed: 0, name: "Reggie" } : null);
      },
      frame() {},
      dispose() { living.stage(REGGIE, null); clear(); scene.remove(car.group); car.dispose(); },
    };
  }
  const solid = (id: string, at: Ground) => ({ id, top: 0.95, x0: at.x - LOWRIDER.length / 2, x1: at.x + LOWRIDER.length / 2, z0: at.z - LOWRIDER.half, z1: at.z + LOWRIDER.half });
  const clear = () => { walk.api.setTask("cruise", null); walk.api.setObstacles("cruise", []); };

  // ------------------------------------------------------------ on the boulevard
  function onCerveza() {
    const root = new THREE.Group(); root.name = "cruise-night"; scene.add(root);
    const mine = reggiesCar(), his = buildLowrider({ paint: "#1d2f8f", stripe: "#d9dfe8", seats: "#e9e9ee", roof: "#eef0f4" });
    const parked = [buildLowrider({ paint: "#0f5a3c", stripe: "#e8d089", seats: "#d8c7a4" }), buildLowrider({ paint: "#5a1c74", stripe: "#e4b9ef", seats: "#efe6f2", roof: "#5a1c74" })];
    const places = [{ x: 227.6, z: 11.5, turn: 0 }, { x: 226.4, z: 4.5, turn: Math.PI }];
    mine.group.position.set(HIS.x, 0, HIS.z);
    his.group.position.set(THEIRS.x, 0, THEIRS.z); his.group.rotation.y = Math.PI;
    parked.forEach((c, i) => { c.group.position.set(places[i].x, 0, places[i].z); c.group.rotation.y = places[i].turn; });
    // Dropped in back, the way they park them.
    parked[0].pose(0.12, 0, 0); parked[1].pose(0, 0, 0.12);
    root.add(mine.group, his.group, ...parked.map((c) => c.group));
    walk.api.setObstacles("cruise", [solid("reggies-lowrider", HIS), solid("ramirez-lowrider", THEIRS), ...places.map((p, i) => solid(`parked-lowrider-${i}`, p))]);

    // Bulbs strung over the street.
    const owned: { dispose(): void }[] = [];
    const keep = <T extends { dispose(): void }>(x: T) => { owned.push(x); return x; };
    const bulbs = keep(new THREE.InstancedMesh(keep(new THREE.SphereGeometry(0.055, 8, 6)), keep(new THREE.MeshBasicMaterial({ color: "#ffd98f", toneMapped: false })), 45));
    const hang = (k: number) => 5.1 - 0.75 * (1 - (2 * k - 1) ** 2), m4 = new THREE.Matrix4(), wires: THREE.Vector3[] = [];
    [233.5, 243.3, 253].forEach((x, r) => { for (let i = 0; i < 15; i++) {
      const k = i / 14, p = new THREE.Vector3(x + (k - 0.5) * 2.5, hang(k), 2.6 + k * 11);
      bulbs.setMatrixAt(r * 15 + i, m4.makeTranslation(p.x, p.y - 0.07, p.z));
      if (i) wires.push(wires[wires.length - 1].clone(), p); else wires.push(p, p);
    } });
    root.add(bulbs, new THREE.LineSegments(keep(new THREE.BufferGeometry().setFromPoints(wires)), keep(new THREE.LineBasicMaterial({ color: "#1b1a18" }))));

    // The switch box, and the cord back to the car.
    const plate = keep(new THREE.MeshStandardMaterial({ color: "#1b1c21", roughness: 0.5 })), steel = keep(new THREE.MeshStandardMaterial({ color: "#dfe3e8", metalness: 0.9, roughness: 0.2 }));
    const box = new THREE.Group().add(new THREE.Mesh(keep(new THREE.BoxGeometry(BOX.w, 0.06, BOX.d)), plate));
    const lever = keep(new THREE.CylinderGeometry(0.008, 0.008, 0.06, 8));
    for (const x of [-0.06, 0, 0.06]) { const l = new THREE.Mesh(lever, steel); l.position.set(x, 0.055, 0); l.rotation.x = 0.25; box.add(l); }
    const cord = new THREE.Mesh(keep(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(YOU.x, 1.02, YOU.z - 0.42), new THREE.Vector3(YOU.x + 0.1, 0.25, YOU.z - 0.9), new THREE.Vector3(YOU.x + 0.1, 0.82, HIS.z + 0.9)), 14, 0.012, 5)), plate);
    cord.visible = false; root.add(cord);

    // Sparks off the bumper, and what comes up when she lands wrong.
    const sparks = keep(new THREE.InstancedMesh(keep(new THREE.BoxGeometry(0.05, 0.012, 0.012)), keep(new THREE.MeshBasicMaterial({ color: "#ffc45a", toneMapped: false })), 40));
    sparks.frustumCulled = false; sparks.count = 0; root.add(sparks);
    const flying = Array.from({ length: 40 }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3() }));
    let burning = 0;
    const spark = (x: number, n: number) => { burning = 0.7; sparks.count = n; for (const f of flying) { f.p.set(x, 0.12, HIS.z + (Math.random() - 0.5) * 1.5); f.v.set((Math.random() - 0.5) * 5, Math.random() * 2.6, (Math.random() - 0.5) * 4); } };

    // ------------------------------------------------------------ the people
    const glass = keep(new THREE.MeshBasicMaterial({ color: "#cfe2ff", toneMapped: false })), slab = keep(new THREE.BoxGeometry(PHONE.w, PHONE.h, PHONE.d));
    const folks = CROWD.map((home, i) => {
      const id = LOOKS[i % LOOKS.length], { body, dye } = PASSERSBY[id], shirt = SHIRTS[i % SHIRTS.length];
      const avatar = new AstraAvatar(castSpec(id, body, { tints: Object.fromEntries(dye.map((zone) => [zone, zone === "legs" ? "#4a5058" : shirt])) }), loader, url);
      avatar.root.name = "cruise-crowd"; root.add(avatar.root);
      avatar.held.add(new THREE.Mesh(slab, glass));
      return { avatar, home, films: i % 3 === 1, late: 0.5 + ((i * 37) % 10) / 10, wait: i * 0.013 };
    });
    let hype = 0, shake = 0, clock = 0, beatAt = 0, quiet = 0, focus: "mine" | "his" = "mine", odd = 0;
    const middle = { x: 243.3, z: 8 };
    function people(dt: number) {
      const s = state(), cool = coolWithTrio(s), look = focus === "mine" ? HIS : THEIRS, p = me();
      // Coming up on their toes with the beat, once there is something to come up for.
      const lift = panel && hype > 0.35 ? Math.max(0, Math.sin((beatAt / BEAT) * Math.PI * 2)) * 0.09 * hype : 0;
      odd ^= 1;
      folks.forEach((f, i) => {
        f.wait += dt;
        if (i % 2 !== odd) return;
        const south = f.home.z > HIS.z, side = f.home.x < 233 || f.home.x > 253, inward = hype * 0.9 * f.late;
        const x = f.home.x + (side ? Math.sign(middle.x - f.home.x) * inward * 0.5 : 0), z = f.home.z + (side ? 0 : south ? -inward * 0.5 : inward);
        f.avatar.sunk = -lift * f.late;
        f.avatar.setLevel(1, false);
        f.avatar.update(f.wait, { x, z, heading: Math.atan2(look.x - x, look.z - z), speed: 0, motion: "idle", nearby: [], carrying: f.films && hype > 0.3 ? PHONE : null });
        f.wait = 0;
      });
      const faces = (at: Ground, cold = false) => Math.atan2((cold ? p.x : look.x) - at.x, (cold ? p.z : look.z) - at.z);
      const active = (id: string) => (s.characters[id]?.status ?? "active") === "active";
      for (const [id, at] of Object.entries(TRIO_AT)) living.stage(id, active(id) ? { ...at, heading: faces(at, !cool || dist(at, p) < 3), speed: 0, name: s.characters[id]?.name ?? id } : null);
      for (const [id, at] of Object.entries(FAMILY_AT)) living.stage(id, active(id) ? { x: at.x, z: at.z, heading: faces(at, dist(at, p) < 3), speed: 0, name: at.name } : null);
      living.stage(REGGIE, { ...REGGIE_AT, heading: dist(p, REGGIE_AT) < 3 && !panel ? away(REGGIE_AT, p) : faces(REGGIE_AT), speed: 0, name: "Reggie" });
      living.stage("ramirez", { ...RAMIREZ_AT, heading: dist(p, RAMIREZ_AT) < 3 && !panel ? away(RAMIREZ_AT, p) : faces(RAMIREZ_AT), speed: 0, name: "Ramirez" });
    }

    // ------------------------------------------------------------ the cars
    let groove: Groove | null = null, panel: SwitchBox | null = null;
    const myBounce = bounce(mine, (h) => { groove?.land(h); if (h > 0.75) spark(HIS.x - 2.7, 14); shake = Math.max(shake, h * 0.035); });
    const hisBounce = bounce(his, (h) => { groove?.land(h); shake = Math.max(shake, h * 0.03); });
    const cheer = (loud: number) => { groove?.crowd(true, loud); if (quiet > 4) { quiet = 0; say(Math.random() < 0.5 ? "Reggie" : "Somebody in the crowd", Math.random() < 0.5 ? "cheer" : "reggie"); } };

    function step(n: number) {
      // Inside the tap, so the phone lets it make sound.
      groove = startGroove(sound.cruise());
      const round = SHOW[n];
      walk.api.stepTo(YOU); walk.api.carry(BOX, box); cord.visible = true;
      document.body.classList.add("on-switches");
      hush(); quiet = 0; hype = 0.15; focus = "mine";
      let last = 0;
      panel = openSwitches(round, groove, {
        hit(kind, how, power, airtime) {
          const high = kind === "front" ? 0.1 + 1.12 * power : kind === "back" ? 0.08 + 0.55 * power : 0.1 + 0.42 * power;
          myBounce.throw(kind, how === "stray" ? 0.04 : airtime < BEAT * 0.75 ? high * 0.6 : high, airtime);
          if (how === "stray") return;
          hype = Math.max(hype, power);
          if (power > 0.55 && clock - last > 3.4) { last = clock; cheer(0.2 + 0.35 * power); }
        },
        missed() { hype = Math.max(0.1, hype - 0.12); },
        slam() { myBounce.slam(); spark(HIS.x + 2.5, 40); shake = 0.16; hype = 0.05; groove?.crowd(false, 0.5); quiet = 0; say("Reggie", "slam"); },
        theirs(inches) { hisBounce.throw("front", inches * 0.0254, BEAT); hype = inches / 60; },
        turn(t) { focus = t.who === "you" ? "mine" : "his"; if (t.who === "you" && round.turns.length > 1) { groove?.crowd(true, 0.25); quiet = 0; say("Ramirez", "ramirez"); } },
        done(h) {
          session.cruise({ round: { score: h.score, slams: h.slams, ...(n === ROUNDS - 1 ? { inches: h.best, won: h.won } : {}) } });
          groove?.crowd(h.score >= 50, 0.5);
          stop();
          const next = n + 1;
          if (next < ROUNDS) say("Reggie", h.slams ? "“Okay. She’s okay. Breathe. Go again.”" : h.score >= 80 ? "“You SEE that? They came off the sidewalk! Go again!”" : "“Good. They’re watching now. Go again.”");
          else say("Ramirez", h.won ? `“${h.best}? Measure it again. ...Measure it again.”` : `“${h.best}. That’s a good car. That’s a good car. But it’s MY block.”`);
        },
      });
      void groove.begin();
    }
    function stop() {
      panel?.dispose(); panel = null;
      groove?.dispose(); groove = null;
      walk.api.carry(null); cord.visible = false; focus = "mine";
      document.body.classList.remove("on-switches");
    }
    function talkReggie() {
      const c = night()!, n = c.scores.length;
      if (c.status === "done") return talk.ask("Reggie", "“You ready? I can stay out here all night.”", [{ text: "Take me home", act: () => void ride("home") }, { text: "Stay a while", act: () => {}, quiet: true }]);
      if (!cruiseOn(state())) return talk.ask("Reggie", "“Something happened up at Nawf Ave Station. Everybody’s leaving. Get in, we’re going. Now.”", [{ text: "Let’s go", act: () => void ride("home") }]);
      if (n < ROUNDS) return say("Reggie", n === ROUNDS - 1 ? "“That’s Ramirez. He fixes cars two doors down, and he thinks he’s better than me. Get on the box.”" : "“Get on the box. They’re waiting.”");
      const text = c.slams >= 2 || (c.slams && cruiseAverage(c) < 55) ? TALK.slammed : c.won ? TALK.won : TALK.clean, pay = cruisePay(c);
      talk.ask("Reggie", text, [{ text: pay ? `Take the $${pay}` : "I’m sorry about the car", act: () => { stay = true; session.cruise("finish"); say("Reggie", "“Tell me when you want to go back. No rush. Look at this street.”"); } }]);
    }
    function getOn() {
      const n = night()!.scores.length, later = { text: "Give me a second", act: () => {}, quiet: true };
      if (n === ROUNDS - 1) talk.ask("Ramirez", TALK.challenge, [{ text: "Run it", act: () => step(n) }, later]);
      else talk.ask("Reggie", n ? TALK.second : TALK.first, [{ text: n ? "Make her walk" : "Hit it", act: () => step(n) }, later]);
    }
    walk.api.setTask("cruise", {
      prompt() {
        const p = me(), c = night();
        if (!c) return null;
        if (cruiseOn(state()) && c.scores.length < ROUNDS && dist(p, YOU) < 1.7) return { text: c.scores.length === ROUNDS - 1 ? "Take the switches · Ramirez" : "Take the switches", act: getOn };
        if (dist(p, REGGIE_AT) < 2) return { text: "Talk · Reggie", act: talkReggie };
        const cool = coolWithTrio(state());
        const words: [string, string, Ground, string][] = [["joker", "Joker", TRIO_AT.joker, cool ? "jokerCool" : "jokerCold"], ["dizzy", "Dizzy", TRIO_AT.dizzy, cool ? "dizzyCool" : "dizzyCold"],
          ["babycanon", "Baby Canon", TRIO_AT.babycanon, cool ? "canonCool" : "canonCold"], ["", "Marisol", FAMILY_AT["contact-angels"], "marisol"], ["", "Pablo", FAMILY_AT.pablo, "pablo"]];
        const near = words.filter(([, , at]) => dist(p, at) < 1.8).sort((a, b) => dist(p, a[2]) - dist(p, b[2]))[0];
        return near ? { text: `Talk · ${near[1]}`, act: () => say(near[1], near[3]) } : null;
      },
      hands: () => null,
    });

    const from = new THREE.Vector3(), aim = new THREE.Vector3(), eye = new THREE.Vector3(), look = new THREE.Vector3();
    let settled = false, labels = true, panned = 0;
    const q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
    return {
      at: HIS, lamps: [{ x: 240, y: 5.2, z: 11.6 }, { x: 247.5, y: 5.2, z: 11.2 }],
      ready: Promise.allSettled(folks.map((f) => f.avatar.ready)),
      get box() { return panel; },
      live(dt: number) {
        clock += dt; quiet += dt;
        panel?.update(dt);
        beatAt = Math.max(0, panel?.time ?? 0) % BEAT;
        if (!panel) hype += ((night()?.status === "done" ? 0.3 : 0.12) - hype) * Math.min(1, dt * 0.8);
        shake = Math.max(0, shake - dt * 0.35);
        myBounce.update(dt); hisBounce.update(dt);
        if (burning > 0) {
          burning -= dt;
          flying.slice(0, sparks.count).forEach((f, i) => { f.v.y -= GRAVITY * dt; f.p.addScaledVector(f.v, dt); if (f.p.y < 0.02) { f.p.y = 0.02; f.v.y *= -0.3; } sparks.setMatrixAt(i, m4.compose(f.p, q.setFromEuler(e.set(0, -Math.atan2(f.v.z, f.v.x), 0)), one)); });
          sparks.instanceMatrix.needsUpdate = true;
          if (burning <= 0) sparks.count = 0;
        }
        people(dt);
      },
      /** Low and off the front corner, where people stand to see one go up. */
      frame(camera: THREE.PerspectiveCamera) {
        if (labels === (panel !== null)) { labels = !labels; if (labels) camera.layers.enable(LABEL_LAYER); else camera.layers.disable(LABEL_LAYER); }
        if (!panel) { settled = false; return; }
        if (focus === "mine") { from.set(244.4, 1.25, 13.6); aim.set(238.9, 0.35, 7.7); } else { from.set(242.2, 1.25, 13.6); aim.set(247.7, 0.35, 7.7); }
        const pan = 1 - Math.exp(-(clock - panned) * 5.5);
        panned = clock;
        if (!settled) { eye.copy(from); look.copy(aim); settled = true; } else { eye.lerp(from, pan); look.lerp(aim, pan); }
        camera.position.copy(eye);
        camera.position.y += Math.sin(clock * 71) * shake; camera.position.x += Math.sin(clock * 53) * shake * 0.5;
        camera.lookAt(look);
      },
      dispose() {
        stop(); clear();
        for (const id of [...Object.keys(TRIO_AT), ...Object.keys(FAMILY_AT), REGGIE, "ramirez"]) living.stage(id, null);
        for (const f of folks) f.avatar.dispose();
        scene.remove(root);
        for (const c of [mine, his, ...parked]) c.dispose();
        for (const o of owned) o.dispose();
      },
    };
  }

  return {
    update(_dt: number) {},
    /** Every frame, cards or no cards. */
    live(dt: number) {
      const p = me(), busy = document.body.classList.contains("in-combat");
      if (set && dist(p, set.at) > GONE) { set.dispose(); set = null; stay = false; }
      if (!set && !busy) {
        if (cruiseOn(state()) && dist(p, HIS) < NEAR && (cruiseHours(state()) || trip)) set = onCerveza();
        else if (wanted() && dist(p, SHOP.reggie) < NEAR) set = atShop();
      } else if (set && set.at === SHOP.reggie && !wanted() && dist(p, SHOP.car) > 8) { set.dispose(); set = null; }
      set?.live(dt);
    },
    frame(camera: THREE.PerspectiveCamera) { set?.frame(camera); },
    get lamps() { return set?.lamps ?? []; },
    get talking() { return talk.open || trip !== null || Boolean(set?.box); },
    get box() { return set?.box ?? null; },
    objective(): Objective | null {
      const s = state(), c = night(), there = set?.at === HIS, open = cruiseHours(s);
      if (c?.status === "done") return there && stay ? { key: "cruise:home", title: "Cruise night", detail: "Reggie will drive you back when you’re ready." } : null;
      if (!cruiseOffered(s) && !cruiseOn(s)) return null;
      if (there) {
        const n = c?.scores.length ?? 0;
        return n >= ROUNDS ? { key: "cruise:pay", title: "See Reggie", detail: "He saw all of it." }
          : n === ROUNDS - 1 ? { key: "cruise:hop", title: "Hop against Ramirez", detail: "The front end that gets highest wins." }
          : { key: `cruise:${n}`, title: "Get on the switches", detail: n ? "One more for the street." : "Reggie’s car, in the middle of the boulevard." };
      }
      return { key: "cruise:offer", title: "Ride out with Reggie", detail: open ? "He’s outside No Refund Auto with the car." : "He pulls the car out at 4 PM, by No Refund Auto." };
    },
    first(): boolean {
      if (set?.at === HIS) return cruiseOn(state()) || stay;
      return cruiseHours(state()) && (cruiseOn(state()) ? dist(me(), SHOP.reggie) < NEAR : cruiseOffered(state()) && dist(me(), SHOP.reggie) < 24);
    },
    target(): Point | null {
      if (set?.at !== HIS) return SHOP.reggie;
      const c = night();
      return c?.status === "on" && c.scores.length < ROUNDS ? YOU : REGGIE_AT;
    },
    dispose() { gone = true; trip?.remove(); set?.dispose(); set = null; talk.close(); hush(); },
  };
}
