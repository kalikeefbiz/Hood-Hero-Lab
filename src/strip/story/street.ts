// The block with nobody handing you a mission: walk up on anybody, get asked where you're from, put your hands up,
// and hear about it later. What people make of it is systems/StreetTalk.ts and StreetName.ts, the fight is
// systems/Fists.ts, and every word is a placeholder in streetLines.ts. This stands people where they should be,
// shows it, and puts the buttons up.
//
// The whole city (owner, 2026-12-31). What is different from hood to hood is systems/StreetHoods.ts.
import * as THREE from "three";
import { answer, approach, cameFor, crew, demand, friendDoes, fade, knowsFamily, nerve, sameSide, squash, standsUp, wayWithWords, wontListen, yieldFlag, type Answer, type CameFor, type Outcome, type Play, type Stranger, type Yield } from "../../systems/StreetTalk";
import { carryOver, fistOf, jumpIn, newFight, ready, stepFight, swingFirst, throwMove, type Fight, type FightBeat, type FightEnd, type FightMove } from "../../systems/Fists";
import { handsOf, targeting } from "../../systems/StreetFights";
import { atGunpoint, newGunfight, shootsBack, type AtGunpoint, type Gunfight } from "../../systems/StreetGuns";
import { stolen } from "../../systems/StreetPayback";
import { answerFor, flagOf, nickname, standing, streetName, talkOf, type Deed } from "../../systems/StreetName";
import { mindsBandana, reason, type Ground, type Why } from "../../systems/StreetHoods";
import { geoDistrictToZoneId } from "../../sim/blockDanger";
import { findTurfBlock } from "../../sim/hoodProfiles";
import type { HeldPerson, StreetAct, StreetPerson } from "../../sim/streetTypes";
import { AstraAvatar } from "../player/astraAvatar";
import { firstWallHit } from "../player/collision";
import { WALLS } from "../cityMap";
import { PASSERSBY } from "../crowdLooks";
import { edgeBlocked } from "../navMap";
import { el } from "../placePanel";
import { MAP_SOLIDS, moveCircle } from "../player/collision";
import type { FactionId } from "../../core/GameState";
import type { PreviewSession } from "../previewSession";
import { REELS, paceHurt } from "../combat";
import type { startLiving } from "../living";
import type { createStreetSound } from "../sound/street";
import { uiRoot } from "../uiRoot";
import type { startWalk } from "../walk";
import { mountBackup } from "./backup";
import { speech } from "./scene";
import { WALKED_OFF, behindFor, unfinished } from "./unfinished";
import { AGAIN, ANSWERS, BY_CREW, CALLS_YOU, CLAIMED_HOME, EXPLAIN, HANDS, NICKNAMES, OWES, PLAYS, READ, REPLIES, TIPS, YIELDS, calledFor, telling, type Reply } from "./streetLines";

export function groundAt(x: number, z: number): Ground {
  const b = findTurfBlock(x, z);
  return { hood: geoDistrictToZoneId(b.hood), area: b.hood, crews: [b.controller, b.contestedWith].filter((c) => c != null) };
}
/** Metres: close enough to speak, far enough to have left, where two people stand to talk and to fight. */
const FLOORED_FOR = 5.4, REACH = 1.9, LEFT = 3.6, TALKING = 1.25, FIGHTING = 1.05;
/** Seconds. */
const ASK_AGAIN = 150, ANSWER = 11, NOTICE = 40, FRIENDS = 5, BEEF = 300, SPLIT = 8, SPLIT_AGAIN = 2.5;
/** Metres and seconds: how far off is out of it, how long a gun stays out, and how long behind a wall ends it. */
const CLEAR = 26, GUN_OUT = 45, HID = 6, WALK_DOWN = 11, HEAD_START = 1.4;
const WOMEN: ReadonlySet<string> = new Set(["f1", "f2", "denise", "rochelle", "viv", "tonya", "shay"]);
const womanIn = (file: string) => WOMEN.has(PASSERSBY[file]?.kin ?? "");
const turnTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

interface Someone extends Stranger { id: string; x: number; z: number; heading: number; speed: number; name: string; /** In a seat: they stay in it. */ sat: boolean; /** Shoved: metres a second, dying away. */ push: number }
/** How it starts: both hands up, the player's first punch, or a fade they agreed to. */
type How = "square" | "swing" | "fade";
/** Whoever the player last had hands with. They are still out here, and still them, for BEEF seconds. */
interface Beef { id: string; name: string; you: number; them: number; heart: number; ago: number; came: CameFor | null; /** An officer split it. */ police: boolean; /** They robbed the player at a spot: the sale they ran off with. */ owes: string | null }
type Mode =
  | { is: "idle" }
  | { is: "talking"; round: number; hush: number }
  | { is: "coming"; about: "from" | "steps-in"; time: number }
  | { is: "waiting"; about: "from" | "steps-in" | "hands" | "flag" | "again"; time: number }
  | { is: "fighting"; fight: Fight; cheer: number; how: How }
  /** The player's gun is out. `fired`: whether anybody has. */
  | { is: "gun"; g: Gunfight; does: AtGunpoint | null; time: number; next: number; side: 1 | -1; hid: number; way: number | null; /** Seconds left of a round stopping them. */ reels: number }
  | { is: "after"; time: number; done: () => void };

export interface StreetHost {
  session: PreviewSession; living: ReturnType<typeof startLiving>; walk: ReturnType<typeof startWalk>;
  sound: ReturnType<typeof createStreetSound>;
  /** Something else has the player: a story card, a gunfight, the police, a shop. `inIt`: hands or a gun are already out, and an officer still on the way doesn't stop that. */
  busy: (inIt?: boolean) => boolean;
  camera: THREE.PerspectiveCamera;
  /** Right by who or what the story has the player going to. */
  onStory: () => boolean;
  /** Sandbox: what the next one who stops you came to do. */
  came?: CameFor | null;
}

export function mountStreet({ session, living, walk, sound, busy, camera, onStory, came: set }: StreetHost) {
  const roll = () => Math.random();
  const { say, dispose: hush } = speech(REPLIES as Record<Reply, readonly string[]>, (t) => {
    const words = CALLS_YOU[who && crew(who) ? who.kind : "anybody"] ?? CALLS_YOU.anybody!;
    return t.replace("{you}", words[(who?.look ?? 0) % words.length]);
  });
  const crowd = () => living.sim.getStreetCrowd();
  let mode: Mode = { is: "idle" }, who: Someone | null = null, friend: Someone | null = null, down = 0, fell = { x: 0, z: 0 };
  /** What whoever stopped you came for; whether their friend has made up their mind. */
  let came: CameFor = "check", heard: ReturnType<typeof answerFor> = null, started = false, stopped = false, friendsAsked = false, friendIs: "jumps-in" | "holds-back" | null = null;
  let beef: Beef | null = null, warned = false;
  const backup = mountBackup(living, () => { const p = walk.api.player(); return { x: p.x, z: p.z, heading: p.heading }; });
  /** Nobody is asked twice about the same person. */
  let called = "", done = 0, upon = false;
  /** Where the player is, how long they have been in that hood, and why somebody is on their way over. */
  let here = groundAt(walk.api.player().x, walk.api.player().z), been = 0, why: Why | null = null;
  let askIn = 0, noticeIn = 12, spoke = "";

  // ------------------------------------------------------------ the buttons
  const card = el("div", "street-card");
  card.hidden = true;
  uiRoot().append(card);
  function buttons(title: string, list: readonly { text: string; act: () => void; quiet?: boolean; hot?: boolean }[], wide = false, read = "") {
    const grid = el("div", wide ? "row one" : "row");
    for (const o of list) {
      const b = el("button", o.quiet ? "quiet" : o.hot ? "hot" : "", o.text);
      b.type = "button";
      b.onclick = (e) => { e.stopPropagation(); o.act(); };
      grid.append(b);
    }
    if (!read && armed() && watched()) read = "The police are right there";
    card.replaceChildren(el("strong", "", title), ...(read ? [el("em", "", read)] : []), grid);
    card.hidden = false;
  }
  const armed = () => { const f = session.firearmOf(); return Boolean(f.equipped && f.loaded + f.reserve > 0); };
  /** The gun, on any card, when there is one to pull. */
  const watched = () => { const at = you(); return living.officers().some((o) => Math.hypot(o.x - at.x, o.z - at.z) < 14); };
  const strap = () => (armed() ? [{ text: "Pull your gun", act: pullOut, hot: true }] : []);
  const clear = () => { card.hidden = true; card.replaceChildren(); };

  // Over the head of whoever you aren't done with, or at the edge of the screen on the side they are.
  const tag = el("div", "beef-tag"), over = new THREE.Vector3();
  tag.hidden = true;
  uiRoot().append(tag);
  const call = el("button", "beef-call", "Call your people");
  call.type = "button"; call.hidden = true;
  call.onclick = (e) => { e.stopPropagation(); callThem(); };
  uiRoot().append(call);
  function callThem() {
    if (!beef || called === beef.id) return;
    called = beef.id; call.hidden = true;
    const all = session.streetCall(), coming = all.filter((p) => p.comes), n = coming.length ? backup.bring(coming) : 0;
    if (n) say(coming[0].name, "set-coming");
    else if (all[0]) say(all[0].name, `“${all[0].says}”`);
  }
  let behind = 0;
  function mark(dt: number) {
    if (!beef) { tag.hidden = call.hidden = true; behind = 0; return; }
    beef.ago += dt;
    // From the simulation, not from who is drawn: off camera and down the block is still out there.
    const w = crowd().getStreetPeople().find((o) => o.id === beef!.id);
    const shows = w && unfinished(gap(w), Boolean(beef.owes), onStory());
    behind = w && mode.is === "idle" ? behindFor(behind, gap(w), Boolean(beef.owes), dt) : 0;
    if (beef.ago > BEEF || behind > WALKED_OFF || (!w && beef.ago > 5)) { drop(); return; }
    const taken = mode.is !== "idle" || busy();
    call.hidden = taken || !shows || !shows.call || called === beef.id || !session.state.crew.members.length;
    tag.hidden = taken || !shows || !shows.tag;
    if (!w || tag.hidden) return;
    over.set(w.x, 2.15, w.z).project(camera);
    const back = over.z > 1, x = back ? -over.x : over.x, off = back || Math.abs(x) > 0.86;
    tag.style.top = `${off ? 42 : Math.max(document.body.classList.contains("trapping") ? 40 : 24, Math.min(62, 50 - 50 * over.y))}%`;
    tag.textContent = `${off && x < 0 ? "‹ " : ""}${beef.name} · ${Math.round(gap(w))} m${off && x >= 0 ? " ›" : ""}`;
    const edge = tag.offsetWidth / 2 + 10;
    tag.style.left = `${Math.max(edge, Math.min(innerWidth - edge, (innerWidth * (1 + (off ? Math.sign(x) : x))) / 2))}px`;
  }
  /** Whoever robbed the player while they were trapping (story/trapping.ts): gone at a run, and not forgotten. */
  function owe(w: { id: string; name: string }, sale: string) {
    if (mode.is !== "idle") return;
    beef = { id: w.id, name: w.name, you: 0, them: 0, heart: 80, ago: 0, came: null, police: false, owes: sale };
    crowd().keep(w.id);
  }
  const owed = () => (beef?.owes && beef.id === who?.id ? stolen(session.state, beef.owes) : null);
  /** What they took is back in your pocket. */
  function getBack() {
    if (!owed()) return false;
    const got = session.streetTakeBack(beef!.owes!);
    if (got) beef!.owes = null;
    return got;
  }
  function drop() { beef = null; tag.hidden = call.hidden = true; crowd().keep(null); }

  const bars = el("div", "fist-bars"), pad = el("div", "fist-pad");
  const gauge = (name: string) => { const g = el("div", "who"), hurt = el("i"), wind = el("b"), a = el("span", "hurt"), b = el("span", "wind"); a.append(hurt); b.append(wind); const label = el("strong", "", name); g.append(label, a, b); bars.append(g); return { label, hurt, wind }; };
  const yours = gauge("You"), theirs = gauge("");
  bars.hidden = pad.hidden = true;
  /** Pressed while the last one is still going: it comes next, if that is soon. */
  let queued: { move: FightMove; left: number } | null = null, stick = 0;
  const press = (move: FightMove) => { if (mode.is === "fighting" && !throwMove(mode.fight, move)) queued = { move, left: 0.3 }; };
  const fightKeys = (["slip", "shove", "swing"] as const).map((move) => {
    const b = el("button", move, { swing: "Swing", slip: "Slip", shove: "Shove" }[move]);
    b.type = "button";
    b.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); press(move); });
    b.addEventListener("click", (e) => { if (e.detail === 0) press(move); });
    pad.append(b);
    return b;
  });
  const gunKey = el("button", "strap", "Pull gun");
  gunKey.type = "button";
  gunKey.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); pullOut(); });
  gunKey.addEventListener("click", (e) => { if (e.detail === 0) pullOut(); });
  pad.append(gunKey);
  uiRoot().append(bars, pad);
  const onKey = (e: KeyboardEvent) => {
    if (e.repeat || mode.is !== "fighting") return;
    const move = ({ j: "swing", k: "slip", l: "shove" } as Record<string, FightMove>)[e.key.toLowerCase()];
    if (move) press(move);
  };
  addEventListener("keydown", onKey);

  // ------------------------------------------------------------ people
  const you = () => walk.api.player();
  const gap = (p: { x: number; z: number }) => { const at = you(); return Math.hypot(p.x - at.x, p.z - at.z); };
  type Drawn = NonNullable<typeof living.crowd>["walkers"][number];
  const about = (r: number): Drawn[] => (living.crowd?.walkers ?? []).filter((w) => w.id !== who?.id && w.id !== friend?.id && gap(w) < r).sort((a, b) => gap(a) - gap(b));
  const sees = (w: { x: number; z: number }) => { const at = you(); return !edgeBlocked(w.x, w.z, at.x, at.z, 0.2); };
  const take = (w: Drawn) => hold({ id: w.id, kind: w.kind, look: w.look, x: w.at.x, z: w.at.z, heading: w.heading }, womanIn(w.file), w.seat !== null);
  function hold(w: Pick<StreetPerson, "id" | "kind" | "look" | "x" | "z" | "heading">, woman = false, sat = false): Someone | null {
    const p: Someone = { id: w.id, kind: w.kind, woman, look: w.look, x: w.x, z: w.z, heading: w.heading, speed: 0, name: calledFor(w.kind, woman), sat, push: 0 };
    if (!crowd().hold(p.id, stand(p, null))) return null;
    return (who = p);
  }
  const stand = (p: Someone, act: StreetAct | null): HeldPerson => ({ x: p.x, z: p.z, heading: p.heading, speed: p.speed, act: p.sat ? null : act });
  function letGo(angry = false, run = false) {
    if (who) crowd().letGo(who.id, angry ? you() : null, run);
    if (friend) crowd().letGo(friend.id, you());
    who = friend = friendIs = null;
    if (mode.is === "gun") holster(mode);
    living.setFight(null);
    walk.api.pose(null);
    walk.api.setTask("street", null);
    bars.hidden = pad.hidden = true;
    document.body.classList.remove("in-fists");
    clear();
    mode = { is: "idle" };
  }
  /** They walk or step to `want` metres from the player, facing them. */
  function closeIn(p: Someone, want: number, pace: number, dt: number, back = 0, at: { x: number; z: number } = you()) {
    const dx = at.x - p.x, dz = at.z - p.z, d = Math.hypot(dx, dz) || 1;
    p.heading += turnTo(p.heading, Math.atan2(dx, dz)) * (1 - Math.exp(-dt * 9));
    p.push = Math.max(0, p.push - dt * 7);
    let v = d > want + 0.12 ? Math.min(pace, (d - want) / Math.max(dt, 1e-3)) : back && d < want - 0.2 ? -back : 0;
    v -= p.push;
    if (!v || p.sat) { p.speed = 0; return; }
    const to = moveCircle(p.x, p.z, (dx / d) * v * dt, (dz / d) * v * dt, 0.3, MAP_SOLIDS);
    p.speed = dt > 0 ? Math.hypot(to.x - p.x, to.z - p.z) / dt : 0;
    p.x = to.x; p.z = to.z;
  }
  const saw = (deed: Deed) => session.street({ deed, hood: here.hood });
  function speak(key: Reply, by = who?.name ?? "Somebody") {
    const own = who && by === who.name ? (crew(who) ? BY_CREW[who.kind as FactionId]?.[key] : undefined) ?? (key === "ask-tip" ? TIPS[here.hood] : undefined) : undefined;
    say(by, own ? own[Math.floor(roll() * own.length)] : key);
  }

  // ------------------------------------------------------------ talking
  function near(): Drawn | null {
    if (mode.is !== "idle" || busy()) return null;
    // Whoever you aren't done with comes first, wherever they got to. Somebody who just robbed you has a step on you.
    const gone = beef?.owes && beef.ago < HEAD_START;
    if (gone) return null;
    const them = beef && about(REACH + (upon ? 1.5 : 0.4)).find((w) => w.id === beef!.id && crowd().canHold(w.id) && sees(w));
    // Right up on them stays right up on them while they keep walking: the button must not turn into a gun under a thumb.
    upon = Boolean(them);
    if (them) return them;
    // With a gun on you, you don't have to get that close.
    const down = beef && armed() ? about(WALK_DOWN).find((w) => w.id === beef!.id && crowd().canHold(w.id) && sees(w)) : null;
    if (down) return down;
    const some = about(REACH).filter((w) => crowd().canHold(w.id) && sees(w));
    // Whoever the button already says, while they are still here: a crowd walking by must not make it jump about.
    return some.find((w) => w.id === spoke) ?? some[0] ?? null;
  }
  walk.api.setStranger(() => {
    const w = near();
    spoke = w?.id ?? "";
    if (!w) return null;
    if (beef?.id === w.id && !upon) return { first: true, afar: true, text: `Walk them down · ${beef.name}`, act: () => { if (mode.is === "idle" && take(w)) { started = !beef?.owes; stopped = warned = false; mode = { is: "talking", round: 0, hush: 0 }; pullOut(); } } };
    return { first: beef?.id === w.id, text: `${beef?.id === w.id ? (beef.owes ? "Stop them" : "Finish it") : "Say something"} · ${calledFor(w.kind, womanIn(w.file))}`, act: () => { if (mode.is === "idle" && gap(w) < LEFT && take(w)) { started = !(beef?.id === w.id && beef.owes); stopped = false; warned = false; mode = { is: "talking", round: 0, hush: 0 }; plays(); } } };
  });
  function plays() {
    if (beef?.id === who!.id) {
      // What they came for the first time is still what they want.
      if (beef.came) { came = beef.came; stopped = true; }
      const has = owed();
      buttons(who!.name, [...(has ? [{ text: has.goods ? OWES.goods : OWES.money, act: runIt }] : [{ text: AGAIN.fade, act: callFade }]), { text: AGAIN.swing, act: swingOn, hot: true }, ...strap(), { text: AGAIN.squash, act: letItGo, quiet: true }], true);
      return;
    }
    buttons(who!.name, [...(Object.keys(PLAYS) as Play[]).map((play) => ({ text: PLAYS[play], act: () => doPlay(play) })), { text: HANDS.fade, act: callFade, hot: true }, { text: HANDS.swing, act: swingOn, hot: true }, ...strap()]);
  }
  /** How much of the last one they still feel, 0 to 1. */
  const sore = () => (beef && beef.id === who?.id ? (Math.max(0, 1 - beef.ago / 150) * beef.them) / beef.heart : 0);
  function swingOn() {
    if ((mode.is !== "talking" && mode.is !== "waiting") || !who) return;
    // Hands on somebody who robbed you isn't you going looking for it.
    started = !owed();
    clear(); begin("swing");
  }
  function runIt() {
    if (mode.is !== "talking" || !who || mode.hush > 0) return;
    const o = demand(who, roll, sore());
    speak(o.says as Reply); clear();
    if (o.then === "squares") { mode = { is: "after", time: 1.3, done: handsUp }; return; }
    getBack(); drop();
    mode = { is: "after", time: 1.3, done: () => letGo(true) };
  }
  function callFade() {
    if (mode.is !== "talking" || !who || mode.hush > 0) return;
    const o = fade(who, roll, beef?.id === who.id, sore());
    speak(o.says as Reply);
    if (o.then === "talk") { mode.hush = 0.7; return; }
    clear();
    if (o.then === "leaves") { getBack(); drop(); mode = { is: "after", time: 1.3, done: () => letGo(true) }; return; }
    mode = { is: "after", time: 1.1, done: () => begin("fade") };
  }
  function letItGo() {
    if (mode.is !== "talking" || !who) return;
    const o = squash(who, roll, wayWithWords(session.player));
    speak(o.says as Reply); clear();
    if (o.says === "squash-yes") drop();
    mode = { is: "after", time: 1.3, done: () => letGo(true) };
  }
  function doPlay(play: Play) {
    if (mode.is !== "talking" || !who || mode.hush > 0) return;
    const o = approach(who, play, standing(session.state, here.hood), mode.round, roll, wayWithWords(session.player));
    mode.round++;
    react(o);
  }
  function react(o: Outcome) {
    speak(o.says as Reply);
    if (o.deed) session.streetTalk(o, stopped ? came : null, here.hood);
    if (o.then === "talk") { if (mode.is === "talking") mode.hush = 0.7; return; }
    clear();
    if (o.then === "wants") { mode = { is: "after", time: 0.4, done: () => ask("flag", false) }; return; }
    if (o.then === "squares") { mode = { is: "after", time: 1.5, done: handsUp }; return; }
    if (o.then === "steps-in") { mode = { is: "after", time: 1.6, done: () => { letGo(true); stepIn(); } }; return; }
    mode = { is: "after", time: 1.3, done: () => letGo(true) };
  }
  /** Somebody who doesn't like what they saw comes over about it. */
  function stepIn() {
    const w = about(16).find((o) => grown(o) && crowd().canHold(o.id) && sees(o));
    if (w && take(w)) { started = stopped = false; come("steps-in"); }
  }
  /** Up off the wall or the steps, and over to the player. */
  function come(about: "from" | "steps-in") { who!.sat = false; mode = { is: "coming", about, time: 0 }; }
  const as = (w: Drawn): Stranger => ({ kind: w.kind, woman: womanIn(w.file), look: w.look });
  const grown = (w: Drawn) => w.kind !== "elder" && w.kind !== "youth";

  function ask(about: "from" | "steps-in" | "hands" | "flag" | "again", speaks = true) {
    mode = { is: "waiting", about, time: 0 };
    if (about === "from") {
      if (heard === "targeted") { speak("answer-for"); ask("hands"); return; }
      const first = !standing(session.state, here.hood).known && !streetName(session.state).deeds.length;
      if (wontListen(came, first, roll())) { session.street({ known: here.hood }); speak("from-dont-care"); clear(); mode = { is: "after", time: 1.1, done: begin }; return; }
      speak(heard ? "from-heard" : why && why !== "new-face" ? `from-ask-${why}` : came === "check" && knowsFamily(who!, here.area) ? "from-ask-family" : `from-ask-${came}`);
      buttons(who!.name, [...(Object.keys(ANSWERS) as Answer[]).map((a) => ({ text: (a === "explain" && EXPLAIN[who!.kind]) || ANSWERS[a], quiet: a === "walk-off", act: () => answered(a) })), ...strap()], true, READ[came]);
    } else if (about === "flag") {
      if (speaks) speak("flag-wants");
      buttons(who!.name, [...(Object.keys(YIELDS) as Yield[]).map((y) => ({ text: YIELDS[y], act: () => yielded(y) })), ...strap()], true, READ[came]);
    } else if (about === "again") {
      // Whoever pulled you apart has let go, and they are still standing there.
      if (friend) { crowd().letGo(friend.id, null); friend = friendIs = null; }
      if (roll() < 0.6) speak("fight-again");
      buttons(who!.name, [{ text: "Swing on them again", act: swingOn, hot: true }, ...strap(), { text: "Walk off", quiet: true, act: () => letGo(true) }], true, warned || watched() ? "The police are right there" : "");
    } else if (about === "steps-in") {
      speak("steps-in");
      buttons(who!.name, [{ text: "“My bad. That’s on me.”", act: sorry }, { text: "“And what?”", act: () => { clear(); begin(); } }], true);
    } else buttons(who!.name, [{ text: "Put your hands up", act: () => { clear(); begin(); } }, ...strap(), { text: "“I’m good.” Walk off", quiet: true, act: backDown }], true);
  }
  const handsUp = () => ask("hands");
  function sorry() { clear(); speak("steps-in-sorry"); mode = { is: "after", time: 2, done: () => letGo() }; }
  function backDown() { clear(); speak("backed-down"); saw("kept-walking"); mode = { is: "after", time: 1.2, done: () => letGo() }; }
  function answered(a: Answer) {
    if (mode.is !== "waiting" || !who) return;
    session.street({ known: here.hood });
    const o = answer(a, came, flagOf(session.state) === "worn" && mindsBandana(who.kind), roll, wayWithWords(session.player), who.kind);
    react(o.says === "from-explained" && knowsFamily(who, here.area) ? { ...o, says: "from-explained-family" } : o);
  }
  function yielded(y: Yield) {
    if (mode.is !== "waiting" || !who) return;
    react(yieldFlag(y, came, roll, wayWithWords(session.player)));
  }

  // ------------------------------------------------------------ hands
  function begin(how: How = "square") {
    if (!who) return;
    const last = beef?.id === who.id ? beef : null, n0 = mode.is === "waiting" && mode.about === "again";
    if (!n0) warned = false;
    const n = nerve(who);
    const hands = handsOf(session.player);
    who.sat = false;
    // A fade is one on one, and whoever pulled you apart once has done what they were going to do.
    friendsAsked = how === "fade" || n0;
    theirs.label.textContent = who.name;
    const fight = newFight(62 + 36 * n, 0.75 + 0.45 * n, hands.hits, hands.takes);
    if (last) carryOver(fight, last.you, last.them, last.ago);
    if (how === "swing") swingFirst(fight);
    if (how === "fade" && about(9).length) speak("fight-one-on-one", "Somebody watching");
    // Decided now, so it is about who they are and not how the punches fall.
    const mine = backup.near(who, 9).length;
    if (mine) speak("set-seen");
    // Against three, more of them think better of it.
    bolts = (how === "swing" && !standsUp(who, last ? sore() : 0)) || (mine > 0 && !standsUp(who, sore() + 0.5 * mine));
    mode = { is: "fighting", fight, cheer: 6, how };
    bars.hidden = pad.hidden = false;
    gunKey.hidden = !armed();
    document.body.classList.add("in-fists");
    walk.api.setTask("street", { prompt: () => "nothing", hands: () => null });
  }
  let bolts = false;
  const fist = (f: Fight, side: "you" | "them" | "friend"): StreetAct => ({ kind: "fists", fist: fistOf(f[side]!, side, side === "friend" ? gap(friend!) : gap(who!)) });
  function show(b: FightBeat) {
    if (b.what === "tell") return;
    if (b.what === "land" || b.what === "clean" || b.what === "tired") {
      sound.punch(b.what === "clean" ? 1.35 : b.what === "tired" ? 0.6 : 1);
      stick = b.what === "clean" ? 0.1 : 0.05;
      walk.api.jolt(b.what === "clean" ? 1 : b.by === "you" ? 0.45 : 0.8);
      if (b.by === "you" && who) who.push = b.what === "clean" ? 2.1 : 0.9;
      if (b.by !== "you") { document.body.classList.remove("took-one"); void document.body.offsetWidth; document.body.classList.add("took-one"); }
    } else if (b.what === "block") sound.punch(0.4);
    else if (b.what === "shoved") { sound.punch(0.55); walk.api.jolt(0.4); if (who) who.push = 3.4; }
    if (b.what === "slipped") pad.dataset.now = "open";
  }
  function finish(end: FightEnd, by: "police" | "friend" | null = null) {
    const set = mode.is === "fighting" && mode.fight.allies.length ? backup.near(who!, 5).map((m) => m.id) : [];
    const again = warned, jumped = friendIs === "jumps-in" && Boolean(mode.is === "fighting" && mode.fight.friend);
    const { took } = session.streetFight({ who: who!, started, came: stopped ? came : null, end, jumped, hood: here.hood, fair: mode.is === "fighting" && mode.how === "fade" && !set.length, warned, set }, roll);
    const aimed = targeting({ who: who!, started });
    if (mode.is === "fighting") remember(mode.fight, by === "police");
    // Beat, or running from it: either way it is yours again.
    const back = (end === "won" || end === "bolted") && getBack();
    if (by === "police") warned = true;
    if (set.length) fought = true;
    bars.hidden = pad.hidden = true;
    document.body.classList.remove("in-fists");
    if (by === "police") speak("fight-police", "Officer");
    else if (by === "friend") speak("fight-held", friend?.name);
    else if (end === "broken-up") speak("fight-broken", "Somebody on the steps");
    else if (took) say(who!.name, `${REPLIES["fight-robbed"][0]} (They took ${took === "bandana" ? "your bandana" : `$${took}`}.)`);
    else speak(end === "won" ? "fight-won" : end === "tired-out" ? "fight-tired" : end === "lost" ? "fight-lost" : end === "bolted" ? "fight-bolted" : "fight-ran");
    if (back) say(who!.name, "owes-drops");
    queued = null; stick = 0;
    // Whoever lost it on a punch goes down with it, and gets up in their own time.
    if (end === "lost") { const at = you(), g = Math.max(0.1, gap(who!)); fell = { x: at.x + (at.x - who!.x) / g * 1.5, z: at.z + (at.z - who!.z) / g * 1.5 }; down = FLOORED_FOR; walk.api.pose(null); walk.api.floor(mode.is === "fighting" && mode.fight.you.took.side < 0); }
    if (end === "won" && mode.is === "fighting") { const b = bodyOf(who!.id); if (b instanceof AstraAvatar) b.goDown("floored", mode.fight.them.took.side < 0); }
    const f = mode.is === "fighting" ? mode.fight : null;
    if (end !== "lost") walk.api.pose(null);
    // Pulled apart isn't finished: you can go right back in, unless you already did that in front of the police.
    mode = end === "broken-up" && !(by === "police" && again) ? { is: "after", time: 1.4, done: () => ask("again") }
      : end === "bolted" ? { is: "after", time: 0.3, done: () => { letGo(true, true); if (aimed) stepIn(); } }
      : { is: "after", time: end === "ran" ? 0.8 : end === "won" ? FLOORED_FOR + 0.4 : 3, done: () => letGo(true) };
    if (f && end !== "won") f.them.move = "guard";
  }

  // ------------------------------------------------------------ a gun
  /** The body they are drawn with, for the gun in its hand. */
  const bodyOf = (id: string) => living.crowd?.walkers.find((w) => w.id === id)?.avatar ?? null;
  const clearTo = (p: { x: number; z: number }) => { const at = you(); return firstWallHit(at.x, at.z, p.x, p.z, WALLS) >= 0.999; };
  function pullOut() {
    if (!who || !armed() || !(mode.is === "talking" || mode.is === "waiting" || mode.is === "fighting")) return;
    const id = session.state.playerId;
    if (!session.combatCarry(id, "draw").ok) return;
    if (session.firearmOf().loaded <= 0) session.combatPrepare(id, `street-${who.id}-${Date.now()}`);
    if (mode.is === "fighting") remember(mode.fight, false);
    bars.hidden = pad.hidden = true;
    document.body.classList.remove("in-fists");
    walk.api.pose(null);
    walk.api.setTask("street", null);
    clear();
    who.sat = false;
    // Whoever was pulling you apart, or jumping you, wants no part of this.
    if (friend) { crowd().letGo(friend.id, you(), true); friend = friendIs = null; }
    const g = newGunfight(who, here.hood, session.streetPulled(here.hood)), p = who;
    mode = { is: "gun", g, does: null, time: 0, next: 0, side: 1, hid: 0, way: null, reels: 0 };
    walk.api.combat.setStreet({
      id: p.id, name: p.name, at: () => p, you: () => g.you, them: () => g.them,
      remainingMs: () => (mode.is === "gun" ? Math.max(0, GUN_OUT - mode.time) * 1000 : 0),
      fire: (zone) => shoot(zone),
      putAway: () => { if (mode.is !== "gun") return; const quiet = !g.yours.length && !g.theirs.length; if (quiet && mode.does === "stands") speak("gun-put-up"); quit(mode.does === "reaches" ? "runs" : "walks"); },
    });
  }
  /** Everything a gun leaves on the screen and in the player's hand. */
  function holster(m: Extract<Mode, { is: "gun" }>) {
    walk.api.combat.setStreet(null);
    living.setGunfire(null);
    if (session.firearmOf().drawn) session.combatCarry(session.state.playerId, "holster");
    if (m.g.yours.length || m.g.theirs.length) session.streetGunsDown(m.g, roll);
  }
  /** It is done with: they walk, they run, or they are on the ground. */
  function quit(how: "walks" | "runs" | "down", head = false) {
    if (mode.is !== "gun" || !who) return;
    const { g } = mode, p = who;
    if (how === "down") {
      getBack();
      const at = you();
      living.fall(p.id, { x: p.x - at.x, z: p.z - at.z }, head, g.over === "they-died");
      drop();
      crowd().remove(p.id);
      letGo();
      return;
    }
    // Still out there, and they know what you look like.
    remember(null, false);
    const hurt = living.hurtOf(p.id);
    letGo(true, how === "runs");
    if (hurt > 0) crowd().slow(p.id, paceHurt(hurt));
  }
  /** Somebody the player isn't done with. */
  function remember(f: Fight | null, police: boolean) {
    const last = beef?.id === who!.id ? beef : null;
    beef = { id: who!.id, name: who!.name, you: f?.you.hurt ?? last?.you ?? 0, them: f?.them.hurt ?? last?.them ?? 0, heart: f?.heart ?? last?.heart ?? 80, ago: 0, came: stopped ? came : null, police, owes: last?.owes ?? null };
    crowd().keep(who!.id);
  }
  function shoot(zone: "body" | "head") {
    if (mode.is !== "gun" || !who) return;
    const m = mode, p = who, clearShot = clearTo(p), shot = session.streetRound(m.g, "you", m.time * 1000, { clear: clearShot, distance: gap(p), zone });
    if (!shot) return;
    walk.api.combat.streetShot("you", null, p, { hit: shot.hit, blocked: !clearShot }, p.name);
    living.setGunfire({ x: p.x, z: p.z });
    if (m.g.over) { quit("down", shot.hit === "head"); return; }
    if (shot.hit) { const at = you(); living.shot(p.id, { x: p.x - at.x, z: p.z - at.z }, shot.hit === "head", 1 - m.g.them / 100); m.reels = REELS; }
    if (m.does !== "reaches") {
      const back = shootsBack(p, roll);
      if (back) speak("gun-reaches"); else if (m.does !== "runs") speak("gun-runs");
      m.does = back ? "reaches" : "runs"; m.next = 0.8;
    }
  }
  function gunOut(m: Extract<Mode, { is: "gun" }>, dt: number) {
    const p = who!, at = you(), d = gap(p);
    m.time += dt;
    m.reels = Math.max(0, m.reels - dt);
    if (at.speed < 0.4) walk.api.square(Math.atan2(p.x - at.x, p.z - at.z));
    if (!m.does) {
      p.speed = 0;
      // A beat, while it sinks in.
      if (m.time < 0.7) return;
      const backed = crew(p) ? about(9).filter((o) => sameSide(p, as(o))).length : 0;
      m.does = atGunpoint(p, { came: stopped ? came : null, backed, hurt: sore(), watched: watched() }, roll);
      speak(`gun-${m.does}`);
      if ((m.does === "folds" || m.does === "runs") && getBack()) say(p.name, "owes-drops");
      if (m.does === "reaches") living.setGunfire({ x: p.x, z: p.z });
      m.next = 0.9;
      return;
    }
    if (m.reels > 0) p.speed = 0; // the round stops them where they are
    else if (m.does === "runs") flee(m, p, dt);
    else if (m.does === "folds") {
      // Hands where you can see them, backing off, then gone.
      closeIn(p, 9, 0, dt, 1.1);
      if (d > 5.5 || m.time > 5) { quit("walks"); return; }
    } else if (m.does === "stands") {
      closeIn(p, TALKING, 0, dt);
      if (d > LEFT + 3 || m.time > 14) { speak("gun-put-up"); quit("walks"); return; }
    } else shootout(m, p, dt, d);
    if (mode !== m) return;
    m.hid = clearTo(p) ? 0 : m.hid + dt;
    if (d > CLEAR || m.hid > HID || m.time > GUN_OUT) quit(m.does === "runs" || m.does === "reaches" ? "runs" : "walks");
  }
  /** Away from the player, down whichever way is open. */
  function flee(m: Extract<Mode, { is: "gun" }>, p: Someone, dt: number) {
    const pace = 4.3 * paceHurt(living.hurtOf(p.id));
    const at = you(), off = Math.atan2(p.x - at.x, p.z - at.z), open = (a: number) => firstWallHit(p.x, p.z, p.x + Math.sin(a) * 5, p.z + Math.cos(a) * 5, WALLS);
    if (m.way === null || open(m.way) < 0.4) m.way = [0, 0.5, -0.5, 1, -1, 1.5, -1.5].map((a) => off + a).reduce((best, a) => (open(a) > open(best) + 0.05 ? a : best), off);
    p.heading += turnTo(p.heading, m.way) * (1 - Math.exp(-dt * 10));
    const to = moveCircle(p.x, p.z, Math.sin(m.way) * pace * dt, Math.cos(m.way) * pace * dt, 0.3, MAP_SOLIDS);
    p.speed = dt > 0 ? Math.hypot(to.x - p.x, to.z - p.z) / dt : 0;
    if (p.speed < 1) m.way = null;
    p.x = to.x; p.z = to.z;
  }
  /** Theirs is out too: they keep moving, keep some room, and shoot when they can see you. */
  function shootout(m: Extract<Mode, { is: "gun" }>, p: Someone, dt: number, d: number) {
    const at = you(), dx = (at.x - p.x) / (d || 1), dz = (at.z - p.z) / (d || 1), see = clearTo(p), go = dt * paceHurt(living.hurtOf(p.id));
    p.heading += turnTo(p.heading, Math.atan2(dx, dz)) * (1 - Math.exp(-dt * 9));
    const ahead = !see || d > 11 ? 1.6 : d < 6 ? -1.9 : 0, across = m.side * (see ? 0.9 : 1.4);
    const to = moveCircle(p.x, p.z, (dx * ahead - dz * across) * go, (dz * ahead + dx * across) * go, 0.3, MAP_SOLIDS);
    p.speed = dt > 0 ? Math.hypot(to.x - p.x, to.z - p.z) / dt : 0;
    if (p.speed < 0.3) m.side = m.side === 1 ? -1 : 1;
    p.x = to.x; p.z = to.z;
    if ((m.next -= dt) > 0) return;
    if (m.g.rounds <= 0) { speak("gun-dry"); m.does = "runs"; return; }
    if (!see || d > CLEAR) { m.next = 0.3; return; }
    m.next = 1.6 - 0.6 * nerve(p) + 0.5 * roll();
    m.side = roll() < 0.5 ? 1 : -1;
    const shot = session.streetRound(m.g, "them", m.time * 1000, { clear: true, distance: d, zone: "body" });
    if (!shot) return;
    living.setGunfire({ x: p.x, z: p.z });
    const from = bodyOf(p.id)?.muzzleWorldPosition(new THREE.Vector3()) ?? { x: p.x, y: 1.3, z: p.z };
    // A miss goes past.
    walk.api.combat.streetShot("them", from, shot.hit ? at : { x: at.x + dx * 6 - dz, z: at.z + dz * 6 + dx }, { hit: shot.hit, blocked: false }, p.name);
    if (m.g.over) quit("walks");
    else if (m.g.them < 45 && roll() < 0.35) m.does = "runs";
  }

  // ------------------------------------------------------------ every frame
  function update(dt: number) {
    const at = you();
    down = Math.max(0, down - dt);
    // Flat on your back, the camera looks at where you landed.
    if (down > 0.8) walk.api.frame(fell.x, fell.z);
    mark(dt);
    backup.update(dt, mode.is === "fighting" || mode.is === "after" ? who : null, mode.is === "fighting" ? mode.fight : null);
    if (dt <= 0) return;
    // They came for one thing. A little after it is over, they go.
    if (backup.out.some((m) => !m.leaving)) { done = mode.is === "idle" && (!beef || fought) ? done + dt : 0; if (done > 6) { say(backup.out[0].name, "set-done"); backup.leave(); done = 0; fought = false; } }
    askIn -= dt; noticeIn -= dt;
    // Whoever has you now has you for where it started.
    if (mode.is === "idle") { const now = groundAt(at.x, at.z); if (now.hood !== here.hood) been = 0; here = now; }
    been = busy() ? 0 : been + dt;
    if (mode.is !== "idle" && busy(mode.is === "gun" || mode.is === "fighting")) { const gun = mode.is === "gun"; if (gun) speak("gun-police", "Officer"); letGo(gun, gun); down = 0; walk.api.floor(null); return; }
    if (who && !crowd().hold(who.id, stand(who, null))) { letGo(); return; }
    if (friend && !crowd().hold(friend.id, stand(friend, null))) friend = friendIs = null;

    switch (mode.is) {
      case "idle": idle(); return;
      case "talking":
        mode.hush = Math.max(0, mode.hush - dt);
        card.classList.toggle("wait", mode.hush > 0);
        closeIn(who!, TALKING, 0.9, dt);
        if (gap(who!) > LEFT) letGo();
        break;
      case "coming": {
        mode.time += dt;
        const want = came === "fight" ? TALKING - 0.15 : TALKING + 0.15;
        closeIn(who!, want, mode.about === "from" ? 1.55 : 2.4, dt);
        if (gap(who!) < want + 0.35) ask(mode.about);
        // Lost interest, or something is in the way.
        else if (mode.time > 22 || gap(who!) > 30) { askIn = 45; letGo(); }
        break;
      }
      case "waiting": {
        mode.time += dt;
        if (mode.about !== "again") closeIn(who!, TALKING, 1.4, dt); else who!.speed = 0;
        const gone = gap(who!) > LEFT + 0.6;
        if (gone || mode.time > ANSWER) {
          if (mode.about === "from") answered("walk-off");
          else if (mode.about === "flag") yielded(gone ? "keep" : "refuse");
          else if (mode.about === "again") letGo(true);
          else if (gone) backDown();
          // Standing there saying nothing is an answer too.
          else { clear(); begin(); }
        }
        break;
      }
      case "fighting": fighting(mode.fight, dt); break;
      case "gun": gunOut(mode, dt); break;
      case "after": {
        mode.time -= dt;
        // Long enough to see them hit the ground.
        if (who && down <= 0 && beaten && mode.time > 3.4 && gap(who) < 4) walk.api.frame(who.x, who.z);
        for (const p of [who, friend]) if (p) { p.push = Math.max(0, p.push - dt * 7); p.speed = 0; }
        if (mode.time <= 0) { mode.done(); if (!who) return; }
        break;
      }
    }
    if (!who) return;
    const m = mode as Mode;
    const act: StreetAct = m.is === "fighting" ? fist(m.fight, "them") : m.is === "gun" ? { kind: m.does === "reaches" ? "gun" : m.does === "runs" ? "listen" : m.does === "stands" ? "talk" : "backoff", speaks: m.does === "stands" } : m.is === "after" && beaten ? { kind: "fists", fist: { move: "done", at: 1, side: 1 } }
      : who.speed > 0.2 ? { kind: "listen" } : { kind: "talk", speaks: m.is !== "talking" || m.hush > 0 };
    crowd().hold(who.id, stand(who, act));
    if (friend) crowd().hold(friend.id, stand(friend, m.is === "fighting" && m.fight.friend ? fist(m.fight, "friend") : friend.speed > 0.2 ? { kind: "listen" } : { kind: "talk", speaks: friendIs === "holds-back" }));
    if (m.is !== "fighting") living.setFight(null);
  }
  let beaten = false, fought = false;

  function idle() {
    const at = you();
    beaten = false;
    if (busy()) return;
    const known = standing(session.state, here.hood).known;
    // The first time through, a crew with a reason to wants to know who you are. Later, if you claimed something.
    heard = known ? answerFor(session.state, here.hood) : null;
    if (heard === "claimed" && here.crews.includes("backstreet")) heard = null;
    const wants = heard ? null : reason(here, known, flagOf(session.state));
    // Nobody steps to you on your way up to somebody the story sent you to.
    if (here.crews.length && !onStory() && (heard || (wants && been > wants.after)) && askIn <= 0) {
      askIn = 6;
      const theirs = about(13).filter((o) => o.id !== beef?.id && (here.crews as readonly string[]).includes(o.kind) && sees(o));
      // Where you came up, most of them only have to look at you.
      const old = wants && !set && here.crews.includes("backstreet") ? theirs.find((o) => o.kind === "backstreet" && knowsFamily(as(o), here.area)) : null;
      if (old) { session.street({ known: here.hood }); speak("from-home", calledFor(old.kind, womanIn(old.file))); noticeIn = NOTICE; return; }
      const w = theirs.find((o) => crowd().canHold(o.id));
      // Nobody from the crew out yet: one comes round the corner.
      const corner = w ? null : crowd().summon(here.crews[Math.floor(roll() * here.crews.length)], at, living.inView, session.time.minuteOfDay / 60);
      if (w ? take(w) : corner && hold(corner)) { askIn = ASK_AGAIN; why = wants?.why ?? null; came = heard === "targeted" ? "fight" : set ?? cameFor(roll()); started = false; stopped = true; come("from"); return; }
    }
    if (noticeIn > 0) return;
    noticeIn = 3;
    const w = about(6.5).find((o) => o.id !== beef?.id && sees(o) && o.kind !== "unhoused");
    if (!w) return;
    const talk = talkOf(session.state, here.hood), name = calledFor(w.kind, womanIn(w.file));
    if (talk) {
      const lines = talk.deed === "claimed" && here.hood === "south" ? CLAIMED_HOME : telling(talk.deed, crew({ kind: w.kind, woman: false, look: w.look }) ? "crew" : w.kind === "elder" ? "elder" : null, talk.grown);
      say(name, lines[Math.floor(roll() * lines.length)]);
      session.street({ told: talk.index });
      noticeIn = NOTICE;
    } else if (known && crew({ kind: w.kind, woman: false, look: w.look }) && standing(session.state, here.hood).foul < 3) { const nick = nickname(session.state, here.hood); if (nick) say(name, REPLIES["from-nickname"][0].replace("{name}", NICKNAMES[nick])); else speak(knowsFamily(as(w), here.area) ? "from-known-family" : "from-known", name); noticeIn = NOTICE * 2; }
  }

  /** Whoever they are out here with: most watch, some pull them off, some get in it. */
  function friends(f: Fight, p: Someone, dt: number) {
    if (!friendsAsked && f.time > FRIENDS) {
      friendsAsked = true;
      const w = about(12).find((o) => o.kind !== "elder" && (sameSide(p, as(o)) || targeting({ who: p, started })) && crowd().canHold(o.id) && sees(o));
      const at = standing(session.state, here.hood), does = w ? friendDoes(p, at, roll(), targeting({ who: p, started })) : "watches";
      if (w && does !== "watches") {
        const f2: Someone = { id: w.id, kind: w.kind, woman: womanIn(w.file), look: w.look, x: w.at.x, z: w.at.z, heading: w.heading, speed: 0, name: calledFor(w.kind, womanIn(w.file)), sat: false, push: 0 };
        if (crowd().hold(f2.id, stand(f2, null))) { friend = f2; friendIs = does; if (does === "jumps-in") speak("fight-jumped", f2.name); }
      } else if (w && crew(p) && at.love >= 3) speak("fight-one-on-one", calledFor(w.kind, womanIn(w.file)));
    }
    if (!friend) return;
    if (friendIs === "holds-back") {
      closeIn(friend, 0.75, 2.6, dt, 0, p);
      if (!f.end && Math.hypot(friend.x - p.x, friend.z - p.z) < 1.1) f.end = "broken-up";
      return;
    }
    // Beside them, not on top of them.
    const near = Math.hypot(friend.x - p.x, friend.z - p.z);
    closeIn(friend, FIGHTING + 0.1, gap(friend) > 2.4 ? 2.7 : 1.5, dt, 0.9);
    if (near < 0.85) { const at = you(), a = Math.atan2(friend.x - at.x, friend.z - at.z), s = Math.sign(turnTo(Math.atan2(p.x - at.x, p.z - at.z), a)) || 1;
      const to = moveCircle(friend.x, friend.z, Math.cos(a) * s * dt * 1.6, -Math.sin(a) * s * dt * 1.6, 0.3, MAP_SOLIDS); friend.x = to.x; friend.z = to.z; }
    if (!f.friend && gap(friend) < 1.6) jumpIn(f);
  }

  function fighting(f: Fight, dt: number) {
    const p = who!, at = you(), far = gap(p);
    closeIn(p, FIGHTING, far > 2.4 ? 2.7 : 1.7, dt, 0.9);
    friends(f, p, dt);
    if (queued) { if (ready(f)) { throwMove(f, queued.move); queued = null; } else if ((queued.left -= dt) <= 0) queued = null; }
    // A punch that lands sticks for a moment.
    stick = Math.max(0, stick - dt);
    const beats = stepFight(f, stick > 0 ? dt * 0.12 : dt, gap(p), roll, friend ? gap(friend) : 99);
    delete pad.dataset.now;
    beats.forEach(show);
    if (f.them.open > 0) pad.dataset.now = "open"; else if ([f.them, f.friend].some((m) => m?.move === "swing" && !m.thrown)) pad.dataset.now = "slip";
    if (at.speed < 0.4) walk.api.square(Math.atan2(p.x - at.x, p.z - at.z));
    walk.api.besideOf(p.x, p.z, dt);
    walk.api.frame(p.x, p.z);
    walk.api.pose(fist(f, "you"));
    living.setFight({ ids: [session.state.playerId, p.id], x: (p.x + at.x) / 2, z: (p.z + at.z) / 2 });
    yours.hurt.style.width = `${Math.max(0, 100 - f.you.hurt)}%`; yours.wind.style.width = `${f.you.wind}%`;
    theirs.hurt.style.width = `${Math.max(0, 100 - (100 * f.them.hurt) / f.heart)}%`; theirs.wind.style.width = `${f.them.wind}%`;
    for (const b of fightKeys) b.classList.toggle("spent", !ready(f));
    const on = mode as Extract<Mode, { is: "fighting" }>;
    if ((on.cheer -= dt) <= 0) { on.cheer = 12 + 8 * roll(); if (about(9).length) speak("fight-crowd", "Somebody watching"); }
    if (!f.end && bolts && f.them.hurt > 0 && f.time > 0.75) f.end = "bolted";
    // The police take a moment to notice.
    if (!f.end && f.time > (warned ? SPLIT_AGAIN : SPLIT) && living.officers().some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 12)) { f.end = "broken-up"; finish("broken-up", "police"); }
    else if (f.end) { beaten = f.end === "won"; finish(f.end, f.end === "broken-up" && friendIs === "holds-back" ? "friend" : null); }
  }

  return {
    update, owe,
    /** Nothing going on between the player and anybody. */
    idle: () => mode.is === "idle",
    /** Whoever still has something of the player's. */
    get owing() { return beef?.owes ? beef.id : null; },
    /** On the ground catching their breath. */
    holding: () => down > 0,
    get mode() { return mode.is; },
    get fight() { return mode.is === "fighting" ? mode.fight : null; },
    get person() { return who && { ...who }; },
    get friend() { return friend && { ...friend, does: friendIs }; },
    get came() { return came; },
    get gun() { return mode.is === "gun" ? { does: mode.does, ...mode.g } : null; },
    /** Tests: what the gun coming out gets back. */
    set gunpoint(does: AtGunpoint) { if (mode.is === "gun") { mode.does = does; mode.next = 0.9; if (does === "reaches") living.setGunfire(you()); } },
    get backup() { return backup.out.map((m) => ({ ...m })); },
    get beef() { return beef && { ...beef }; },
    /** Sandbox and tests: somebody from the block comes over now. */
    askNow: () => { been = 99; askIn = 0; },
    get ground() { return here; },
    press,
    /** A gun off a quick slot while somebody is in the player's face: out the way the fight's button does it. */
    pull: () => { if (mode.is === "idle" || mode.is === "gun") return false; pullOut(); return true; },
    dispose() { letGo(); drop(); tag.remove(); call.remove(); backup.dispose(); walk.api.setStranger(null); removeEventListener("keydown", onKey); hush(); card.remove(); bars.remove(); pad.remove(); },
  };
}
