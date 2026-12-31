// The block with nobody handing you a mission: walk up on anybody, get asked where you're from, put your hands up,
// and hear about it later. What people make of it is systems/StreetTalk.ts and StreetName.ts, the fight is
// systems/Fists.ts, and every word is a placeholder in streetLines.ts. This stands people where they should be,
// shows it, and puts the buttons up.
//
// One block for now, Lil Bit Lane, until the owner has played it.
import { answer, approach, cameFor, crew, friendDoes, knowsFamily, nerve, wayWithWords, wontListen, yieldFlag, type Answer, type CameFor, type Outcome, type Play, type Stranger, type Yield } from "../../systems/StreetTalk";
import { jumpIn, newFight, progress, ready, stepFight, throwMove, type Fight, type FightBeat, type FightEnd, type FightMove } from "../../systems/Fists";
import { handsOf, targeting } from "../../systems/StreetFights";
import { answerFor, flagOf, nickname, standing, streetName, talkOf, type Deed } from "../../systems/StreetName";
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
import { ANSWERS, CALLS_YOU, NICKNAMES, PLAYS, READ, REPLIES, YIELDS, calledFor, telling, type Reply } from "./streetLines";

const BLOCK = DEFAULT_TURF_BLOCKS.find((b) => b.id === "res:lil-bit")!, HOOD = "reservoir";
export const onTheBlock = (x: number, z: number) => x > BLOCK.bounds.x0 && x < BLOCK.bounds.x1 && z > BLOCK.bounds.z0 && z < BLOCK.bounds.z1;
/** Metres: close enough to speak, far enough to have left, where two people stand to talk and to fight. */
const REACH = 1.9, LEFT = 3.6, TALKING = 1.25, FIGHTING = 1.05;
/** Seconds. */
const FIRST_LOOK = 18, ASK_AGAIN = 150, ANSWER = 11, NOTICE = 40, FRIENDS = 5;
const WOMEN: ReadonlySet<string> = new Set(["f1", "f2", "denise", "rochelle", "viv", "tonya", "shay"]);
const womanIn = (file: string) => WOMEN.has(PASSERSBY[file]?.kin ?? "");
const turnTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

interface Someone extends Stranger { id: string; x: number; z: number; heading: number; speed: number; name: string; /** In a seat: they stay in it. */ sat: boolean; /** Shoved: metres a second, dying away. */ push: number }
type Mode =
  | { is: "idle" }
  | { is: "talking"; round: number; hush: number }
  | { is: "coming"; about: "from" | "steps-in"; time: number }
  | { is: "waiting"; about: "from" | "steps-in" | "hands" | "flag"; time: number }
  | { is: "fighting"; fight: Fight; cheer: number }
  | { is: "after"; time: number; done: () => void };

export interface StreetHost {
  session: PreviewSession; living: ReturnType<typeof startLiving>; walk: ReturnType<typeof startWalk>;
  sound: ReturnType<typeof createStreetSound>;
  /** Something else has the player: a story card, a gunfight, the police, a shop. */
  busy: () => boolean;
  /** Sandbox: what the next one who stops you came to do. */
  came?: CameFor | null;
}

export function mountStreet({ session, living, walk, sound, busy, came: set }: StreetHost) {
  const roll = () => Math.random();
  const { say, dispose: hush } = speech(REPLIES as Record<Reply, readonly string[]>, (t) => {
    const words = CALLS_YOU[who && crew(who) ? who.kind : "anybody"] ?? CALLS_YOU.anybody!;
    return t.replace("{you}", words[(who?.look ?? 0) % words.length]);
  });
  const crowd = () => living.sim.getStreetCrowd();
  let mode: Mode = { is: "idle" }, who: Someone | null = null, friend: Someone | null = null, down = 0;
  /** What whoever stopped you came for; whether their friend has made up their mind. */
  let came: CameFor = "check", heard: ReturnType<typeof answerFor> = null, started = false, stopped = false, friendsAsked = false, friendIs: "jumps-in" | "holds-back" | null = null;
  let onBlock = 0, askIn = 0, noticeIn = 12, spoke = "";

  // ------------------------------------------------------------ the buttons
  const card = el("div", "street-card");
  card.hidden = true;
  uiRoot().append(card);
  function buttons(title: string, list: readonly { text: string; act: () => void; quiet?: boolean }[], wide = false, read = "") {
    const grid = el("div", wide ? "row one" : "row");
    for (const o of list) {
      const b = el("button", o.quiet ? "quiet" : "", o.text);
      b.type = "button";
      b.onclick = (e) => { e.stopPropagation(); o.act(); };
      grid.append(b);
    }
    card.replaceChildren(el("strong", "", title), ...(read ? [el("em", "", read)] : []), grid);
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
  const about = (r: number): Drawn[] => (living.crowd?.walkers ?? []).filter((w) => w.id !== who?.id && w.id !== friend?.id && gap(w) < r).sort((a, b) => gap(a) - gap(b));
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
    if (friend) crowd().letGo(friend.id, you());
    who = friend = friendIs = null;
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
    return { text: `Say something · ${calledFor(w.kind, womanIn(w.file))}`, act: () => { if (mode.is === "idle" && gap(w) < LEFT && take(w)) { started = true; stopped = false; mode = { is: "talking", round: 0, hush: 0 }; plays(); } } };
  });
  function plays() {
    buttons(who!.name, (Object.keys(PLAYS) as Play[]).map((play) => ({ text: PLAYS[play], act: () => doPlay(play) })));
  }
  function doPlay(play: Play) {
    if (mode.is !== "talking" || !who || mode.hush > 0) return;
    const o = approach(who, play, standing(session.state, HOOD), mode.round, roll, wayWithWords(session.player));
    mode.round++;
    react(o);
  }
  function react(o: Outcome) {
    speak(o.says as Reply);
    if (o.deed) session.streetTalk(o, stopped ? came : null, HOOD);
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

  function ask(about: "from" | "steps-in" | "hands" | "flag", speaks = true) {
    mode = { is: "waiting", about, time: 0 };
    if (about === "from") {
      if (heard === "targeted") { speak("answer-for"); ask("hands"); return; }
      const first = !standing(session.state, HOOD).known && !streetName(session.state).deeds.length;
      if (wontListen(came, first, roll())) { session.street({ known: HOOD }); speak("from-dont-care"); clear(); mode = { is: "after", time: 1.1, done: begin }; return; }
      speak(heard ? "from-heard" : came === "check" && knowsFamily(who!, HOOD) ? "from-ask-family" : `from-ask-${came}`);
      buttons(who!.name, (Object.keys(ANSWERS) as Answer[]).map((a) => ({ text: ANSWERS[a], quiet: a === "walk-off", act: () => answered(a) })), true, READ[came]);
    } else if (about === "flag") {
      if (speaks) speak("flag-wants");
      buttons(who!.name, (Object.keys(YIELDS) as Yield[]).map((y) => ({ text: YIELDS[y], act: () => yielded(y) })), true, READ[came]);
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
    const o = answer(a, came, flagOf(session.state) === "worn", roll, wayWithWords(session.player));
    react(o.says === "from-explained" && knowsFamily(who, HOOD) ? { ...o, says: "from-explained-family" } : o);
  }
  function yielded(y: Yield) {
    if (mode.is !== "waiting" || !who) return;
    react(yieldFlag(y, came, roll, wayWithWords(session.player)));
  }

  // ------------------------------------------------------------ hands
  function begin() {
    if (!who) return;
    const n = nerve(who);
    const hands = handsOf(session.player);
    who.sat = friendsAsked = false;
    theirs.label.textContent = who.name;
    mode = { is: "fighting", fight: newFight(62 + 36 * n, 0.75 + 0.45 * n, hands.hits, hands.takes), cheer: 6 };
    bars.hidden = pad.hidden = false;
    document.body.classList.add("in-fists");
    walk.api.setTask("street", { prompt: () => "nothing", hands: () => null });
  }
  const fist = (f: Fight, side: "you" | "them" | "friend"): StreetAct => ({ kind: "fists", fist: { move: f[side]!.move, at: progress(f, side), side: f[side]!.side } });
  function show(b: FightBeat) {
    if (b.what === "tell") return;
    if (b.what === "land" || b.what === "clean" || b.what === "tired") {
      sound.punch(b.what === "clean" ? 1.35 : b.what === "tired" ? 0.6 : 1);
      if (b.by === "you" && who) who.push = b.what === "clean" ? 1.6 : 0.7;
      if (b.by !== "you") { document.body.classList.remove("took-one"); void document.body.offsetWidth; document.body.classList.add("took-one"); }
    } else if (b.what === "block") sound.punch(0.4);
    else if (b.what === "shoved") { sound.punch(0.55); if (who) who.push = 3.4; }
    if (b.what === "slipped") pad.dataset.now = "open";
  }
  function finish(end: FightEnd, by: "police" | "friend" | null = null) {
    const jumped = friendIs === "jumps-in" && Boolean(mode.is === "fighting" && mode.fight.friend);
    const { took } = session.streetFight({ who: who!, started, came: stopped ? came : null, end, jumped, hood: HOOD }, roll);
    bars.hidden = pad.hidden = true;
    document.body.classList.remove("in-fists");
    if (by === "police") speak("fight-police", "Officer");
    else if (by === "friend") speak("fight-held", friend?.name);
    else if (end === "broken-up") speak("fight-broken", "Somebody on the steps");
    else if (took) say(who!.name, `${REPLIES["fight-robbed"][0]} (They took ${took === "bandana" ? "your bandana" : `$${took}`}.)`);
    else speak(end === "won" ? "fight-won" : end === "tired-out" ? "fight-tired" : end === "lost" ? "fight-lost" : "fight-ran");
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
        closeIn(who!, TALKING, 1.4, dt);
        const gone = gap(who!) > LEFT + 0.6;
        if (gone || mode.time > ANSWER) {
          if (mode.about === "from") answered("walk-off");
          else if (mode.about === "flag") yielded(gone ? "keep" : "refuse");
          else if (gone) backDown();
          // Standing there saying nothing is an answer too.
          else { clear(); begin(); }
        }
        break;
      }
      case "fighting": fighting(mode.fight, dt); break;
      case "after": {
        mode.time -= dt;
        for (const p of [who, friend]) if (p) { p.push = Math.max(0, p.push - dt * 7); p.speed = 0; }
        if (mode.time <= 0) { mode.done(); if (!who) return; }
        break;
      }
    }
    if (!who) return;
    const m = mode as Mode;
    const act: StreetAct = m.is === "fighting" ? fist(m.fight, "them") : m.is === "after" && beaten ? { kind: "fists", fist: { move: "done", at: 1, side: 1 } }
      : who.speed > 0.2 ? { kind: "listen" } : { kind: "talk", speaks: m.is !== "talking" || m.hush > 0 };
    crowd().hold(who.id, stand(who, act));
    if (friend) crowd().hold(friend.id, stand(friend, m.is === "fighting" && m.fight.friend ? fist(m.fight, "friend") : friend.speed > 0.2 ? { kind: "listen" } : { kind: "talk", speaks: friendIs === "holds-back" }));
    if (m.is !== "fighting") living.setFight(null);
  }
  let beaten = false;

  function idle() {
    const at = you();
    beaten = false;
    if (busy() || onBlock <= 0) return;
    const known = standing(session.state, HOOD).known;
    // The first time through, somebody from the block wants to know who you are. Later, if you claimed something.
    heard = known ? answerFor(session.state, HOOD) : null;
    if ((!known || heard) && onBlock > FIRST_LOOK && askIn <= 0) {
      askIn = 6;
      const w = about(13).find((o) => crew(as(o)) && crowd().canHold(o.id) && sees(o));
      // Nobody from the crew out yet: one comes round the corner.
      const corner = w ? null : crowd().summon("blocks", at, living.inView, session.time.minuteOfDay / 60);
      if (w ? take(w) : corner && hold(corner)) { askIn = ASK_AGAIN; came = heard === "targeted" ? "fight" : set ?? cameFor(roll()); started = false; stopped = true; come("from"); return; }
    }
    if (noticeIn > 0) return;
    noticeIn = 3;
    const w = about(6.5).find((o) => sees(o) && o.kind !== "unhoused");
    if (!w) return;
    const talk = talkOf(session.state, HOOD), name = calledFor(w.kind, womanIn(w.file));
    if (talk) {
      const lines = telling(talk.deed, crew({ kind: w.kind, woman: false, look: w.look }) ? "crew" : w.kind === "elder" ? "elder" : null, talk.grown);
      say(name, lines[Math.floor(roll() * lines.length)]);
      session.street({ told: talk.index });
      noticeIn = NOTICE;
    } else if (known && crew({ kind: w.kind, woman: false, look: w.look }) && standing(session.state, HOOD).foul < 3) { const nick = nickname(session.state, HOOD); if (nick) say(name, REPLIES["from-nickname"][0].replace("{name}", NICKNAMES[nick])); else speak(knowsFamily(as(w), HOOD) ? "from-known-family" : "from-known", name); noticeIn = NOTICE * 2; }
  }

  /** Whoever they are out here with: most watch, some pull them off, some get in it. */
  function friends(f: Fight, p: Someone, dt: number) {
    if (!friendsAsked && f.time > FRIENDS) {
      friendsAsked = true;
      const w = about(12).find((o) => o.kind !== "elder" && (crew(as(o)) === crew(p) || targeting({ who: p, started })) && crowd().canHold(o.id) && sees(o));
      const at = standing(session.state, HOOD), does = w ? friendDoes(p, at, roll(), targeting({ who: p, started })) : "watches";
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
    const beats = stepFight(f, dt, gap(p), roll, friend ? gap(friend) : 99);
    delete pad.dataset.now;
    beats.forEach(show);
    if (f.them.open > 0) pad.dataset.now = "open"; else if ([f.them, f.friend].some((m) => m?.move === "swing" && !m.thrown)) pad.dataset.now = "slip";
    if (at.speed < 0.4) walk.api.square(Math.atan2(p.x - at.x, p.z - at.z));
    walk.api.besideOf(p.x, p.z, dt);
    walk.api.pose(fist(f, "you"));
    living.setFight({ ids: [session.state.playerId, p.id], x: (p.x + at.x) / 2, z: (p.z + at.z) / 2 });
    yours.hurt.style.width = `${Math.max(0, 100 - f.you.hurt)}%`; yours.wind.style.width = `${f.you.wind}%`;
    theirs.hurt.style.width = `${Math.max(0, 100 - (100 * f.them.hurt) / f.heart)}%`; theirs.wind.style.width = `${f.them.wind}%`;
    for (const b of fightKeys) b.classList.toggle("spent", !ready(f));
    const on = mode as Extract<Mode, { is: "fighting" }>;
    if ((on.cheer -= dt) <= 0) { on.cheer = 12 + 8 * roll(); if (about(9).length) speak("fight-crowd", "Somebody watching"); }
    // The police take a moment to notice.
    if (!f.end && f.time > 8 && living.officers().some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 12)) { f.end = "broken-up"; finish("broken-up", "police"); }
    else if (f.end) { beaten = f.end === "won"; finish(f.end, f.end === "broken-up" && friendIs === "holds-back" ? "friend" : null); }
  }

  return {
    update,
    /** On the ground catching their breath. */
    holding: () => down > 0,
    get mode() { return mode.is; },
    get fight() { return mode.is === "fighting" ? mode.fight : null; },
    get person() { return who && { ...who }; },
    get friend() { return friend && { ...friend, does: friendIs }; },
    get came() { return came; },
    /** Sandbox and tests: somebody from the block comes over now. */
    askNow: () => { onBlock = FIRST_LOOK + 1; askIn = 0; },
    press,
    dispose() { letGo(); walk.api.setStranger(null); removeEventListener("keydown", onKey); hush(); card.remove(); bars.remove(); pad.remove(); },
  };
}
