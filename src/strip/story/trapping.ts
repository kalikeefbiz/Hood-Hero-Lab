// Trapping at a spot. Pressing "Start trapping" on a place's card opens a session in the engine
// (systems/StreetSessions.ts): who comes, what they buy, what it pays and what goes wrong are all decided there.
// This brings each buyer up to the player on foot, lets the player serve them, and shows it changing hands.
import { carriedLotQuantity } from "../../systems/Inventory";
import { sessionRunning } from "../../systems/StreetSessions";
import type { StreetTransaction } from "../../systems/StreetTypes";
import { MERCHANDISE } from "../../content/street";
import { locationById } from "../../board/locations";
import type { HeldPerson, StreetAct, StreetPersonKind } from "../../sim/streetTypes";
import { CASH_ICON, ITEM_ICONS } from "../../ui/exchanges";
import { anchorById } from "../anchors";
import { PASSERSBY } from "../crowdLooks";
import type { startLiving } from "../living";
import { edgeBlocked } from "../navMap";
import { el, type PlacePanel } from "../placePanel";
import { MAP_SOLIDS, moveCircle } from "../player/collision";
import type { PreviewSession } from "../previewSession";
import { uiRoot } from "../uiRoot";
import type { startWalk } from "../walk";
import { away, dist, routeBetween, turned, type Point } from "./route";
import { speech } from "./scene";
import { TRAPPING, calledFor } from "./streetLines";

/** ?sandbox&trap starts here: on the sidewalk, looking in at the Lot. */
export const TRAP_START = { x: 98.4, z: 256.6, heading: 0 };
/** Metres: how far from the spot is leaving it, how near a passerby can be called over from, and where they stop. */
const LEAVES = 24, NEAR = 24, TALKING = 1.05;
/** Seconds: a hand-to-hand, how long the spot holds while you decide whether to go after somebody, how long a buyer waits on the player, how long one may take to get here, how long the last word stays. */
const DEAL = 2.2, CHASE = 12, PATIENCE = 14, WALK_UP = 40, LAST_WORD = 8;
/** Grown people with somewhere to be. Never a kid, and never anybody's crew. */
const BUYERS: readonly StreetPersonKind[] = ["unhoused", "resident", "worker", "shopper", "commuter"];

interface Buyer { id: string; kind: StreetPersonKind; name: string; x: number; z: number; heading: number; speed: number; way: Point[]; reroute: number }
type Mode =
  | { is: "waiting"; time: number; tries: number }
  | { is: "coming" | "here"; time: number }
  /** Somebody just ran off with something: the player is free to go after them. */
  | { is: "robbed"; time: number; what: string }
  | { is: "deal"; time: number; settled: boolean; sale: StreetTransaction | null };

export interface TrappingHost {
  session: PreviewSession; living: ReturnType<typeof startLiving>; walk: ReturnType<typeof startWalk>; panel: PlacePanel;
  /** Something else has the player: a story card, the police, a gunfight. Whoever was walking up goes on their way. */
  busy: () => boolean;
  /** The player is looking in their pockets: everybody holds on. */
  reading: () => boolean;
  /** Who the player isn't done with (story/street.ts). Null where there is no street, as in some sandboxes. */
  street: { owe(who: { id: string; name: string }, sale: string): void; idle(): boolean; readonly owing: string | null } | null;
}

export function mountTrapping({ session, living, walk, panel, busy, reading, street }: TrappingHost) {
  const crowd = () => living.sim.getStreetCrowd();
  const { say, dispose: hush } = speech(TRAPPING);
  /** The session on screen, which outlives the engine's by a last word. */
  let on: string | null = null, mode: Mode = { is: "waiting", time: 0, tries: 0 }, who: Buyer | null = null, last = 0;
  const served = new Set<string>();

  // ------------------------------------------------------------ the strip at the top
  const strip = el("div", "trap-strip"), title = el("strong"), says = el("p"), goods = el("span", "goods"), cash = el("span", "cash"), stop = el("button", "", "Wrap up");
  strip.hidden = true;
  says.setAttribute("aria-live", "polite");
  const count = (box: HTMLElement) => { const img = el("img"), n = el("b"); img.alt = ""; box.append(img, n); return { img, n }; };
  const left = count(goods), made = count(cash);
  made.img.src = CASH_ICON;
  stop.type = "button";
  stop.onclick = (e) => { e.stopPropagation(); session.trap({ end: "You called it early." }); };
  const row = el("div", "row");
  row.append(goods, cash);
  strip.append(title, stop, row, says);
  uiRoot().append(strip);
  const put = (n: HTMLElement, text: string) => { if (n.textContent !== text) n.textContent = text; };
  function draw(status: string) {
    const s = session.state, a = s.activeSession!, lot = s.street.lots.find((l) => l.id === a.lotId)!, place = locationById(a.location)?.name ?? "the block";
    const icon = ITEM_ICONS[lot.category] ?? "";
    left.img.hidden = !icon;
    if (icon && left.img.getAttribute("src") !== icon) left.img.src = icon;
    put(title, sessionRunning(s) ? `Trapping · ${place}` : `Done · ${place}`);
    put(left.n, `${carriedLotQuantity(s, s.playerId, a.lotId)} ${MERCHANDISE[lot.category].name}`);
    put(made.n, `${a.totals.gross < a.totals.loss ? "−" : "+"}$${Math.abs(a.totals.gross - a.totals.loss)}`);
    put(says, status);
    stop.hidden = !sessionRunning(s);
  }

  // ------------------------------------------------------------ whoever is buying
  const you = () => walk.api.player();
  const stand = (b: Buyer, act: StreetAct | null): HeldPerson => ({ x: b.x, z: b.z, heading: b.heading, speed: b.speed, act });
  /** Somebody already out here who can get to the player, or somebody who comes round the corner. */
  function find(): Buyer | null {
    const at = you(), spot = anchorById(session.state.activeSession!.location) ?? at;
    const out = (living.crowd?.walkers ?? []).filter((w) => BUYERS.includes(w.kind) && !served.has(w.id) && w.id !== street?.owing && !w.seat && dist(w.at, at) < NEAR && dist(w.at, at) > 2 && crowd().canHold(w.id))
      .sort((a, b) => dist(a.at, at) - dist(b.at, at));
    for (const w of out) {
      const way = wayTo(w.at, at);
      if (way) return { id: w.id, kind: w.kind, name: calledFor(w.kind, ["f1", "f2"].includes(PASSERSBY[w.file]?.kin ?? "")), x: w.at.x, z: w.at.z, heading: w.heading, speed: 0, way, reroute: 1 };
    }
    for (const near of [at, spot]) {
      const p = crowd().summon(BUYERS[Math.floor(Math.random() * 3)], near, living.inView, session.time.minuteOfDay / 60);
      const way = p && wayTo(p, at);
      if (way) return { id: p.id, kind: p.kind, name: calledFor(p.kind, false), x: p.x, z: p.z, heading: p.heading, speed: 0, way, reroute: 1 };
    }
    return null;
  }
  const open = (a: Point, b: Point) => !edgeBlocked(a.x, a.z, b.x, b.z, 0.3);
  /** On foot, straight there when nothing is between; null when it is a long way round. */
  function wayTo(from: Point, to: Point): Point[] | null {
    if (open(from, to)) return [{ x: to.x, z: to.z }];
    const r = routeBetween(from, to);
    return r && r.length < 55 ? r.points.slice(1) : null;
  }
  function goTo(b: Buyer, to: Point, pace: number, dt: number) {
    const d = dist(b, to);
    b.heading = turned(b.heading, away(b, to), dt * 7);
    const step = Math.min(d, pace * dt), next = moveCircle(b.x, b.z, ((to.x - b.x) / (d || 1)) * step, ((to.z - b.z) / (d || 1)) * step, 0.25, MAP_SOLIDS);
    b.speed = dt > 0 ? dist(b, next) / dt : 0;
    b.x = next.x; b.z = next.z;
  }
  /** They go on their way: off down the street, or at a run with what isn't theirs. */
  function letGo(run = false) {
    if (who) crowd().letGo(who.id, you(), run);
    who = null;
    walk.api.pose(null);
  }
  const wait = (time: number): Mode => ({ is: "waiting", time, tries: 0 });

  // ------------------------------------------------------------ the sale
  function serve() {
    if (mode.is !== "here" || !who) return;
    mode = { is: "deal", time: 0, settled: false, sale: null };
  }
  const word = (t: StreetTransaction | null) => (t?.sold ? "bought" : t?.lost ? "snatched" : t?.loss ? "robbed" : "passes");
  function dealing(m: Extract<Mode, { is: "deal" }>, dt: number) {
    m.time += dt;
    const b = who!, at = you(), k = Math.min(1, m.time / DEAL);
    b.speed = 0;
    b.heading = turned(b.heading, away(b, at), dt * 9);
    if (at.speed < 0.4) { walk.api.square(away(at, b)); walk.api.besideOf(b.x, b.z, dt); }
    if (!m.settled && k >= 0.5) {
      m.settled = true;
      m.sale = session.trap("next");
      served.add(b.id);
      say(b.name, word(m.sale));
      // Gone with it before your hand is back.
      if (m.sale && !m.sale.sold && (m.sale.lost || m.sale.loss)) {
        letGo(true);
        mode = wait(3.5);
        if (!street) return;
        street.owe(b, m.sale.id);
        mode = { is: "robbed", time: 0, what: m.sale.lost ? "your product" : `$${m.sale.loss}` };
        walk.api.setTask("trapping", null);
        return;
      }
    }
    const sold = Boolean(m.sale?.sold);
    const deal = (shows: "goods" | "cash" | null): StreetAct => ({ kind: "deal", deal: { at: k, shows } });
    walk.api.pose(deal(sold ? "cash" : "goods"));
    crowd().hold(b.id, stand(b, deal(sold ? "goods" : "cash")));
    if (k >= 1) { letGo(); mode = wait(1.5 + Math.random() * 2); }
  }

  // ------------------------------------------------------------ every frame
  function begin(id: string) {
    on = id;
    served.clear();
    mode = wait(1.2);
    if (panel.open) panel.hide();
    strip.hidden = false;
    document.body.classList.add("trapping");
    work();
  }
  /** The spot is the job: doors, strangers and conversations keep until it is over. */
  function work() {
    walk.api.setTask("trapping", { prompt: () => (mode.is === "here" ? { text: "Serve them", act: serve } : "nothing"), hands: () => null });
  }
  function over() {
    letGo();
    walk.api.setTask("trapping", null);
    last = LAST_WORD;
    on = null;
  }
  function close() {
    strip.hidden = true;
    document.body.classList.remove("trapping");
  }
  function update(dt: number) {
    const a = session.state.activeSession;
    if (!on && a && sessionRunning(session.state)) {
      // A save from the middle of one picks up where it was.
      if (a.status === "paused") session.trap("resume");
      if (sessionRunning(session.state)) begin(a.id);
    }
    if (!on) {
      if (last > 0 && (last -= dt) <= 0) close();
      return;
    }
    // The last sale: let them finish before the spot is done. Not when something worse ended it.
    const finishing = a?.id === on && mode.is === "deal" && Boolean(mode.sale?.sold) && who !== null && session.player.status === "active" && !busy();
    if (finishing && !sessionRunning(session.state)) {
      if (dt > 0) dealing(mode as Extract<Mode, { is: "deal" }>, dt);
      return;
    }
    if (!a || a.id !== on || !sessionRunning(session.state)) {
      over();
      if (!a) { last = 0; close(); return; }
      const { sold, lost, gross } = a.totals;
      draw(`${a.reason} Sold ${sold} for $${gross}${lost ? `, lost ${lost}` : ""}.`);
      return;
    }
    const spot = anchorById(a.location), at = you();
    if (spot && dist(spot, at) > LEAVES) { session.trap({ end: mode.is === "robbed" ? "You went after them." : "You left the spot." }); return; }
    if (dt <= 0 || reading()) return;
    if (mode.is === "robbed") {
      const owes = street!.owing;
      draw(owes ? `They ran off with ${mode.what}. Go get it, or stay and keep working.` : "Back to it.");
      if (busy() || !street!.idle()) return;
      mode.time += dt;
      // Settled, or let go: once you are standing at the spot again, people come back.
      if ((!owes || mode.time > CHASE) && (!spot || dist(spot, at) < 9)) { work(); mode = wait(2); }
      return;
    }
    if (busy()) { if (who) letGo(); mode = wait(2.5); return; }
    // Somebody else took them off the street.
    if (who && !crowd().hold(who.id, stand(who, null))) { who = null; walk.api.pose(null); mode = wait(1); }

    switch (mode.is) {
      case "waiting": {
        draw(a.cursor ? a.lastText : "Stand here. They come to you.");
        if ((mode.time -= dt) > 0) return;
        if (a.beats[a.cursor].kind !== "buyer") { session.trap("next"); mode = wait(3); return; }
        who = find();
        if (!who) {
          // Nobody can get here from where you are standing: that customer went somewhere else.
          if (++mode.tries > 12) { session.trap("miss"); mode = wait(2); } else mode.time = 1;
          return;
        }
        if (!crowd().hold(who.id, stand(who, null))) { who = null; mode.time = 0.5; return; }
        mode = { is: "coming", time: 0 };
        return;
      }
      case "coming": {
        const b = who!;
        mode.time += dt;
        draw("Somebody’s walking up.");
        if ((b.reroute -= dt) <= 0) { b.reroute = 1; if (open(b, at)) b.way = [{ x: at.x, z: at.z }]; else if (dist(b.way[b.way.length - 1], at) > 2) b.way = wayTo(b, at) ?? b.way; }
        if (b.way.length > 1 && dist(b, b.way[0]) < 0.5) b.way.shift();
        const near = dist(b, at);
        if (near > TALKING + 0.1) goTo(b, b.way.length > 1 ? b.way[0] : at, 1.55, dt); else b.speed = 0;
        crowd().hold(b.id, stand(b, b.speed > 0.1 ? null : { kind: "listen" }));
        if (near <= TALKING + 0.15) { mode = { is: "here", time: 0 }; say(b.name, "asks"); }
        else if (mode.time > WALK_UP) { letGo(); session.trap("miss"); mode = wait(1.5); }
        return;
      }
      case "here": {
        const b = who!;
        mode.time += dt;
        draw("They’re waiting on you.");
        // Round to where you can see who it is, then the camera is the player's again.
        if (mode.time < 1.6 && at.speed < 0.4) walk.api.besideOf(b.x, b.z, dt);
        if (dist(b, at) > TALKING + 0.25 && open(b, at)) goTo(b, at, 1.5, dt); else { b.speed = 0; b.heading = turned(b.heading, away(b, at), dt * 7); }
        crowd().hold(b.id, stand(b, b.speed > 0.1 ? null : { kind: "talk", speaks: mode.time < 2 }));
        if (mode.time > PATIENCE || dist(b, at) > 6) { say(b.name, "left"); letGo(); session.trap("miss"); mode = wait(2); }
        return;
      }
      case "deal": draw("Hand to hand."); dealing(mode, dt);
    }
  }

  return {
    update,
    get running() { return on !== null; },
    get mode() { return on ? mode.is : "off"; },
    get buyer() { return who && { id: who.id, kind: who.kind, x: who.x, z: who.z }; },
    serve,
    dispose() { if (on) over(); close(); strip.remove(); hush(); },
  };
}
