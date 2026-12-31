// The block with nobody handing you a mission: walk up on anybody, get asked where you're from, put your hands up,
// and hear about it later. What people make of it is systems/StreetTalk.ts and StreetName.ts, the fight is
// systems/Fists.ts, and every word is a placeholder in streetLines.ts. This stands people where they should be,
// shows it, and puts the buttons up.
//
// One block for now, Lil Bit Lane, until the owner has played it.
import { approach, answer, crew, nerve, offLimits, type Answer, type Outcome, type Play, type Stranger } from "../../systems/StreetTalk";
import { newFight, progress, ready, stepFight, throwMove, type Fight, type FightBeat, type FightEnd, type FightMove } from "../../systems/Fists";
import { standing, talkOf, type Deed } from "../../systems/StreetName";
import { DEFAULT_TURF_BLOCKS } from "../../sim/hoodProfiles";
import type { HeldPerson, StreetAct, StreetPerson } from "../../sim/streetTypes";
import { PASSERSBY } from "../crowdLooks";
import { edgeBlocked } from "../navMap";
import { el } from "../placePanel";
import { MAP_SOLIDS, moveCircle } from "../player/collision";
import type { PreviewSession } from "../previewSession";
import type { startLiving } from "../living";
import type { createStreetSound } from "../sound/street";
import { uiRoot } from "../uiRoot";
import type { startWalk } from "../walk";
import { speech } from "./scene";
import { ANSWERS, PLAYS, REPLIES, TALK, calledFor, type Reply } from "./streetLines";

const BLOCK = DEFAULT_TURF_BLOCKS.find((b) => b.id === "res:lil-bit")!, HOOD = "reservoir";
export const onTheBlock = (x: number, z: number) => x > BLOCK.bounds.x0 && x < BLOCK.bounds.x1 && z > BLOCK.bounds.z0 && z < BLOCK.bounds.z1;
/** Metres: close enough to speak, far enough to have left, where two people stand to talk and to fight. */
const REACH = 1.9, LEFT = 3.6, TALKING = 1.25, FIGHTING = 1.05;
/** Seconds. */
const FIRST_LOOK = 18, ASK_AGAIN = 150, ANSWER = 9, NOTICE = 40;
const WOMEN: ReadonlySet<string> = new Set(["f1", "f2", "denise", "rochelle", "viv", "tonya", "shay"]);
const womanIn = (file: string) => WOMEN.has(PASSERSBY[file]?.kin ?? "");
const turnTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

interface Someone extends Stranger { id: string; x: number; z: number; heading: number; speed: number; name: string; /** In a seat: they stay in it. */ sat: boolean; /** Shoved: metres a second, dying away. */ push: number }
type Mode =
  | { is: "idle" }
  | { is: "talking"; round: number; hush: number }
  | { is: "coming"; about: "from" | "steps-in"; time: number }
  | { is: "waiting"; about: "from" | "steps-in" | "hands"; time: number }
  | { is: "fighting"; fight: Fight; cheer: number }
  | { is: "after"; time: number; done: () => void };

export interface StreetHost {
  session: PreviewSession; living: ReturnType<typeof startLiving>; walk: ReturnType<typeof startWalk>;
  sound: ReturnType<typeof createStreetSound>;
  /** Something else has the player: a story card, a gunfight, the police, a shop. */
  busy: () => boolean;
}

export function mountStreet({ session, living, walk, sound, busy }: StreetHost) {
  const roll = () => Math.random();
  const { say, dispose: hush } = speech(REPLIES as Record<Reply, readonly string[]>);
  const crowd = () => living.sim.getStreetCrowd();
  let mode: Mode = { is: "idle" }, who: Someone | null = null, down = 0;
  let onBlock = 0, askIn = 0, noticeIn = 12, spoke = "";

  // ------------------------------------------------------------ the buttons
  const card = el("div", "street-card");
  card.hidden = true;
  uiRoot().append(card);
  function buttons(title: string, list: readonly { text: string; act: () => void; quiet?: boolean }[], wide = false) {
    const grid = el("div", wide ? "row one" : "row");
    for (const o of list) {
      const b = el("button", o.quiet ? "quiet" : "", o.text);
      b.type = "button";
      b.onclick = (e) => { e.stopPropagation(); o.act(); };
      grid.append(b);
    }
    card.replaceChildren(el("strong", "", title), grid);
    card.hidden = false;
  }
  const clear = () => { card.hidden = true; card.replaceChildren(); };

  const bars = el("div", "fist-bars"), pad = el("div", "fist-pad");
  const gauge = (name: string) => { const g = el("div", "who"), hurt = el("i"), wind = el("b"), a = el("span", "hurt"), b = el("span", "wind"); a.append(hurt); b.append(wind); const label = el("strong", "", name); g.append(label, a, b); bars.append(g); return { label, hurt, wind }; };
  const yours = gauge("You"), theirs = gauge("");
  bars.hidden = pad.hidden = true;
  const press = (move: FightMove) => { if (mode.is === "fighting") throwMove(mode.fight, move); };
  const fightKeys = (["slip", "shove", "swing"] as const).map((move) => {
    const b = el("button", move, { swing: "Swing", slip: "Slip", shove: "Shove" }[move]);
    b.type = "button";
    b.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); press(move); });
    b.addEventListener("click", (e) => { if (e.detail === 0) press(move); });
    pad.append(b);
    return b;
  });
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
  const about = (r: number): Drawn[] => (living.crowd?.walkers ?? []).filter((w) => w.id !== who?.id && gap(w) < r).sort((a, b) => gap(a) - gap(b));
  const sees = (w: { x: number; z: number }) => { const at = you(); return !edgeBlocked(w.x, w.z, at.x, at.z, 0.2); };
  const take = (w: Drawn) => hold({ id: w.id, kind: w.kind, look: w.look, x: w.at.x, z: w.at.z, heading: w.heading }, womanIn(w.file), w.seat !== null);
  function hold(w: Pick<StreetPerson, "id" | "kind" | "look" | "x" | "z" | "heading">, woman = false, sat = false): Someone | null {
    const p: Someone = { id: w.id, kind: w.kind, woman, look: w.look, x: w.x, z: w.z, heading: w.heading, speed: 0, name: calledFor(w.kind, woman), sat, push: 0 };
    if (!crowd().hold(p.id, stand(p, null))) return null;
    return (who = p);
  }
  const stand = (p: Someone, act: StreetAct | null): HeldPerson => ({ x: p.x, z: p.z, heading: p.heading, speed: p.speed, act: p.sat ? null : act });
  function letGo(angry = false) {
    if (who) crowd().letGo(who.id, angry ? you() : null);
    who = null;
    living.setFight(null);
    walk.api.pose(null);
    walk.api.setTask("street", null);
    bars.hidden = pad.hidden = true;
    document.body.classList.remove("in-fists");
    clear();
    mode = { is: "idle" };
  }
  /** They walk or step to `want` metres from the player, facing them. */
  function closeIn(p: Someone, want: number, pace: number, dt: number, back = 0) {
    const at = you(), dx = at.x - p.x, dz = at.z - p.z, d = Math.hypot(dx, dz) || 1;
    p.heading += turnTo(p.heading, Math.atan2(dx, dz)) * (1 - Math.exp(-dt * 9));
    p.push = Math.max(0, p.push - dt * 7);
    let v = d > want + 0.12 ? Math.min(pace, (d - want) / Math.max(dt, 1e-3)) : back && d < want - 0.2 ? -back : 0;
    v -= p.push;
    if (!v || p.sat) { p.speed = 0; return; }
    const to = moveCircle(p.x, p.z, (dx / d) * v * dt, (dz / d) * v * dt, 0.3, MAP_SOLIDS);
    p.speed = dt > 0 ? Math.hypot(to.x - p.x, to.z - p.z) / dt : 0;
    p.x = to.x; p.z = to.z;
  }
  const saw = (deed: Deed) => session.street({ deed, hood: HOOD });
  const speak = (key: Reply, by = who?.name ?? "Somebody") => say(by, key);

  // ------------------------------------------------------------ talking
  function near(): Drawn | null {
    const at = you();
    if (mode.is !== "idle" || busy() || !onTheBlock(at.x, at.z)) return null;
    const some = about(REACH).filter((w) => crowd().canHold(w.id) && sees(w));
    // Whoever the button already says, while they are still here: a crowd walking by must not make it jump about.
    return some.find((w) => w.id === spoke) ?? some[0] ?? null;
  }
  walk.api.setStranger(() => {
    const w = near();
    spoke = w?.id ?? "";
    if (!w) return null;
    return { text: `Say something · ${calledFor(w.kind, womanIn(w.file))}`, act: () => { if (mode.is === "idle" && gap(w) < LEFT && take(w)) { mode = { is: "talking", round: 0, hush: 0 }; plays(); } } };
  });
  function plays() {
    buttons(who!.name, (Object.keys(PLAYS) as Play[]).map((play) => ({ text: PLAYS[play], act: () => doPlay(play) })));
  }
  function doPlay(play: Play) {
    if (mode.is !== "talking" || !who || mode.hush > 0) return;
    const o = approach(who, play, standing(session.state, HOOD), mode.round, roll);
    mode.round++;
    react(o);
  }
  function react(o: Outcome) {
    speak(o.says as Reply);
    if (o.deed) saw(o.deed);
    if (o.then === "talk") { if (mode.is === "talking") mode.hush = 0.7; return; }
    clear();
    if (o.then === "squares") { mode = { is: "after", time: 1.5, done: handsUp }; return; }
    if (o.then === "steps-in") { mode = { is: "after", time: 1.6, done: () => { letGo(true); stepIn(); } }; return; }
    mode = { is: "after", time: 1.3, done: () => letGo(true) };
  }
  /** Somebody who doesn't like what they saw comes over about it. */
  function stepIn() {
    const w = about(16).find((o) => fights(o) && crowd().canHold(o.id) && sees(o));
    if (w && take(w)) come("steps-in");
  }
  /** Up off the wall or the steps, and over to the player. */
  function come(about: "from" | "steps-in") { who!.sat = false; mode = { is: "coming", about, time: 0 }; }
  const fights = (w: Drawn) => !offLimits({ kind: w.kind, woman: womanIn(w.file), look: w.look });

  function ask(about: "from" | "steps-in" | "hands") {
    mode = { is: "waiting", about, time: 0 };
    if (about === "from") {
      speak("from-ask");
      buttons(who!.name, (Object.keys(ANSWERS) as Answer[]).map((a) => ({ text: ANSWERS[a], quiet: a === "walk-off", act: () => answered(a) })), true);
    } else if (about === "steps-in") {
      speak("steps-in");
      buttons(who!.name, [{ text: "“My bad. That’s on me.”", act: sorry }, { text: "“And what?”", act: () => { clear(); begin(); } }], true);
    } else buttons(who!.name, [{ text: "Put your hands up", act: () => { clear(); begin(); } }, { text: "“I’m good.” Walk off", quiet: true, act: backDown }], true);
  }
  const handsUp = () => ask("hands");
  function sorry() { clear(); speak("steps-in-sorry"); mode = { is: "after", time: 2, done: () => letGo() }; }
  function backDown() { clear(); speak("backed-down"); saw("kept-walking"); mode = { is: "after", time: 1.2, done: () => letGo() }; }
  function answered(a: Answer) {
    if (mode.is !== "waiting" || !who) return;
    session.street({ known: HOOD });
    react(answer(who, a, roll));
  }

  // ------------------------------------------------------------ hands
  function begin() {
    if (!who) return;
    const n = nerve(who);
    who.sat = false;
    theirs.label.textContent = who.name;
    mode = { is: "fighting", fight: newFight(62 + 36 * n, 0.75 + 0.45 * n), cheer: 2.5 };
    bars.hidden = pad.hidden = false;
    document.body.classList.add("in-fists");
    walk.api.setTask("street", { prompt: () => "nothing", hands: () => null });
  }
  const fist = (f: Fight, side: "you" | "them"): StreetAct => ({ kind: "fists", fist: { move: f[side].move, at: progress(f, side), side: f[side].side } });
  function show(b: FightBeat) {
    if (b.what === "tell") return;
    if (b.what === "land" || b.what === "clean" || b.what === "tired") {
      sound.punch(b.what === "clean" ? 1.35 : b.what === "tired" ? 0.6 : 1);
      if (b.by === "you" && who) who.push = b.what === "clean" ? 1.6 : 0.7;
      if (b.by === "them") { document.body.classList.remove("took-one"); void document.body.offsetWidth; document.body.classList.add("took-one"); }
    } else if (b.what === "block") sound.punch(0.4);
    else if (b.what === "shoved") { sound.punch(0.55); if (who) who.push = 3.4; }
    if (b.what === "slipped") pad.dataset.now = "open";
  }
  function finish(end: FightEnd, police = false) {
    const deed: Record<FightEnd, Deed> = { won: "won-fight", lost: "lost-fight", ran: "ran", "broken-up": "broken-up" };
    const took = saw(deed[end]);
    bars.hidden = pad.hidden = true;
    document.body.classList.remove("in-fists");
    if (police) speak("fight-police", "Officer");
    else if (end === "broken-up") speak("fight-broken", "Somebody on the steps");
    else if (took) say(who!.name, `${REPLIES["fight-lost"][0]} (They took $${took}.)`);
    else speak(end === "won" ? "fight-won" : end === "lost" ? "fight-lost" : "fight-ran");
    if (end === "lost") down = 3;
    const f = mode.is === "fighting" ? mode.fight : null;
    if (end !== "lost") walk.api.pose(null);
    mode = { is: "after", time: end === "ran" ? 0.8 : 3, done: () => letGo(true) };
    if (f && end !== "won") f.them.move = "guard";
  }

  // ------------------------------------------------------------ every frame
  function update(dt: number) {
    const at = you();
    down = Math.max(0, down - dt);
    if (down > 0) walk.api.pose({ kind: "fists", fist: { move: "done", at: 1, side: 1 } });
    if (dt <= 0) return;
    askIn -= dt; noticeIn -= dt;
    onBlock = onTheBlock(at.x, at.z) && !busy() ? onBlock + dt : 0;
    if (busy() && mode.is !== "idle") { letGo(); down = 0; return; }
    if (who && !crowd().hold(who.id, stand(who, null))) { letGo(); return; }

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
        closeIn(who!, TALKING + 0.15, mode.about === "from" ? 1.55 : 2.4, dt);
        if (gap(who!) < TALKING + 0.5) ask(mode.about);
        // Lost interest, or something is in the way.
        else if (mode.time > 22 || gap(who!) > 30) { askIn = 45; letGo(); }
        break;
      }
      case "waiting": {
        mode.time += dt;
        closeIn(who!, TALKING, 1.4, dt);
        const gone = gap(who!) > LEFT + 0.6;
        if (gone || mode.time > ANSWER) {
          if (mode.about === "from") answered("walk-off");
          else if (gone) backDown();
          // Standing there saying nothing is an answer too.
          else { clear(); begin(); }
        }
        break;
      }
      case "fighting": fighting(mode.fight, dt); break;
      case "after": {
        mode.time -= dt;
        if (who) { who.push = Math.max(0, who.push - dt * 7); who.speed = 0; }
        if (mode.time <= 0) { mode.done(); if (!who) return; }
        break;
      }
    }
    if (!who) return;
    const m = mode as Mode;
    const act: StreetAct = m.is === "fighting" ? fist(m.fight, "them") : m.is === "after" && beaten ? { kind: "fists", fist: { move: "done", at: 1, side: 1 } }
      : who.speed > 0.2 ? { kind: "listen" } : { kind: "talk", speaks: m.is !== "talking" || m.hush > 0 };
    crowd().hold(who.id, stand(who, act));
    if (m.is !== "fighting") living.setFight(null);
  }
  let beaten = false;

  function idle() {
    const at = you();
    beaten = false;
    if (busy() || onBlock <= 0) return;
    const known = standing(session.state, HOOD).known;
    // The first time through, somebody from the block wants to know who you are.
    if (!known && onBlock > FIRST_LOOK && askIn <= 0) {
      askIn = 6;
      const w = about(13).find((o) => crew({ kind: o.kind, woman: false, look: o.look }) && fights(o) && crowd().canHold(o.id) && sees(o));
      // Nobody from the crew out yet: one comes round the corner.
      const corner = w ? null : crowd().summon("blocks", at, living.inView, session.time.minuteOfDay / 60);
      if (w ? take(w) : corner && hold(corner)) { askIn = ASK_AGAIN; come("from"); return; }
    }
    if (noticeIn > 0) return;
    noticeIn = 3;
    const w = about(6.5).find((o) => sees(o) && o.kind !== "unhoused");
    if (!w) return;
    const talk = talkOf(session.state, HOOD), name = calledFor(w.kind, womanIn(w.file));
    if (talk) {
      const lines = TALK[talk.deed]!;
      say(name, lines[Math.floor(roll() * lines.length)]);
      session.street({ told: talk.index });
      noticeIn = NOTICE;
    } else if (known && crew({ kind: w.kind, woman: false, look: w.look }) && standing(session.state, HOOD).foul < 3) { speak("from-known", name); noticeIn = NOTICE * 2; }
  }

  function fighting(f: Fight, dt: number) {
    const p = who!, at = you(), far = gap(p);
    closeIn(p, FIGHTING, far > 2.4 ? 2.7 : 1.7, dt, 0.9);
    const beats = stepFight(f, dt, gap(p), roll);
    delete pad.dataset.now;
    beats.forEach(show);
    if (f.them.open > 0) pad.dataset.now = "open"; else if (f.them.move === "swing" && !f.them.thrown) pad.dataset.now = "slip";
    if (at.speed < 0.4) walk.api.square(Math.atan2(p.x - at.x, p.z - at.z));
    walk.api.besideOf(p.x, p.z, dt);
    walk.api.pose(fist(f, "you"));
    living.setFight({ ids: [session.state.playerId, p.id], x: (p.x + at.x) / 2, z: (p.z + at.z) / 2 });
    yours.hurt.style.width = `${Math.max(0, 100 - f.you.hurt)}%`; yours.wind.style.width = `${f.you.wind}%`;
    theirs.hurt.style.width = `${Math.max(0, 100 - (100 * f.them.hurt) / f.heart)}%`; theirs.wind.style.width = `${f.them.wind}%`;
    for (const b of fightKeys) b.classList.toggle("spent", !ready(f));
    const on = mode as Extract<Mode, { is: "fighting" }>;
    if ((on.cheer -= dt) <= 0) { on.cheer = 6 + 4 * roll(); if (about(9).length) speak("fight-crowd", "Somebody watching"); }
    // The police take a moment to notice.
    if (!f.end && f.time > 8 && living.officers().some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 12)) { f.end = "broken-up"; finish("broken-up", true); }
    else if (f.end) { beaten = f.end === "won"; finish(f.end); }
  }

  return {
    update,
    /** On the ground catching their breath. */
    holding: () => down > 0,
    get mode() { return mode.is; },
    get fight() { return mode.is === "fighting" ? mode.fight : null; },
    get person() { return who && { ...who }; },
    /** Sandbox and tests: somebody from the block comes over now. */
    askNow: () => { onBlock = FIRST_LOOK + 1; askIn = 0; },
    press,
    dispose() { letGo(); walk.api.setStranger(null); removeEventListener("keydown", onKey); hush(); card.remove(); bars.remove(); pad.remove(); },
  };
}
