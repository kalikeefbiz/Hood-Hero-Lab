// The switch box under your thumbs: three switches, what is coming down to each, and how high she got. It reads the
// round's clock and says what happened; the car and the street answer in cruise.ts.
import { el } from "../placePanel";
import { uiRoot } from "../uiRoot";
import type { Groove } from "./groove";
import { BEAT, CLOSE, Hitter, SWITCHES, type Hit, type Round, type Switch, type Turn } from "./switches";

export interface SwitchEvents {
  hit(kind: Switch, how: Hit, power: number, air: number): void;
  missed(): void;
  slam(): void;
  /** One of Ramirez's hops, this high, in inches. */
  theirs(inches: number): void;
  turn(turn: Turn): void;
  done(hitter: Hitter): void;
}
const COLOR: Record<Switch, string> = { front: "#f0c24b", back: "#ff7a59", side: "#5fd0c5" };
const NAME: Record<Switch, string> = { front: "Front", back: "Back", side: "Side" };
const KEYS: Record<string, Switch> = { a: "front", s: "back", d: "side", arrowup: "front", arrowdown: "back", arrowleft: "side", arrowright: "side" };
/** Seconds of road ahead shown over the switches. */
const AHEAD = 1.75;
const WIDE = 360, TALL = 178, LINE = TALL - 24;

export function openSwitches(round: Round, groove: Groove, on: SwitchEvents) {
  const hitter = new Hitter(round), root = el("div", "switch-view");
  root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true"); root.setAttribute("aria-label", round.title);
  const top = el("div", "top"), who = el("small", "", round.title), inches = el("div", "inches"), cue = el("p"), number = document.createTextNode("0");
  cue.setAttribute("role", "status");
  inches.append(number, el("span", "", "inches")); inches.hidden = round.turns.length < 2;
  top.append(who, inches, cue);
  const deck = el("div", "deck"), lanes = el("canvas"), box = el("div", "box");
  const sharp = Math.min(2, devicePixelRatio || 1);
  lanes.width = WIDE * sharp; lanes.height = TALL * sharp;
  const g = lanes.getContext("2d")!;
  const flash: Record<Switch, { t: number; how: Hit }> = { front: { t: 9, how: "clean" }, back: { t: 9, how: "clean" }, side: { t: 9, how: "clean" } };
  const listen = new AbortController(), opts = { signal: listen.signal };
  let time = -1, over = false, theirBeat = -1, turn: Turn | undefined, shown = -1;

  const tapped = (kind: Switch, e: Event) => {
    // The tap happened when it happened, not when a busy phone got round to it.
    press(kind, groove.now() - Math.min(0.6, Math.max(0, (performance.now() - e.timeStamp) / 1000)));
  };
  function press(kind: Switch, t: number) {
    if (over || !yours(t)) { groove.stray(); return; }
    const how = hitter.press(kind, t);
    flash[kind] = { t: 0, how };
    if (how === "slam") { groove.slam(); on.slam(); return; }
    if (how === "stray") { groove.stray(); on.hit(kind, how, 0.02, BEAT / 2); return; }
    const next = round.notes.find((n) => n.kind === kind && n.t > t + CLOSE);
    const air = next && next.t - t < BEAT * 0.75 ? BEAT / 2 : BEAT;
    groove.hit(kind, hitter.power);
    on.hit(kind, how, hitter.power, air);
  }
  const yours = (t: number) => round.turns.some((x) => x.who === "you" && t >= x.from - CLOSE * 2 && t < x.to);
  for (const kind of SWITCHES) {
    const b = el("button", "", NAME[kind]);
    b.type = "button"; b.style.setProperty("--on", COLOR[kind]); b.dataset.kind = kind;
    b.append(el("kbd", "", { front: "A", back: "S", side: "D" }[kind]));
    b.addEventListener("pointerdown", (e) => { e.preventDefault(); b.classList.add("down"); tapped(kind, e); }, opts);
    for (const end of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(end, () => b.classList.remove("down"), opts);
    box.append(b);
  }
  const button = (kind: Switch) => box.querySelector<HTMLElement>(`[data-kind=${kind}]`)!;
  // The keyboard walks the player everywhere else; here it is the switch box.
  addEventListener("keydown", (e) => {
    const kind = KEYS[e.key.toLowerCase()];
    if (!kind) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat) return;
    button(kind).classList.add("down"); tapped(kind, e);
  }, { ...opts, capture: true });
  addEventListener("keyup", (e) => { const kind = KEYS[e.key.toLowerCase()]; if (kind) button(kind).classList.remove("down"); }, { ...opts, capture: true });
  root.addEventListener("contextmenu", (e) => e.preventDefault(), opts);
  deck.append(lanes, box); root.append(top, deck); uiRoot().append(root);

  function arrow(kind: Switch, x: number, y: number, r: number) {
    g.beginPath();
    if (kind === "side") for (const d of [-1, 1]) { g.moveTo(x + d * r, y); g.lineTo(x + d * r * 0.2, y - r * 0.7); g.lineTo(x + d * r * 0.2, y + r * 0.7); g.closePath(); }
    else { const d = kind === "front" ? -1 : 1; g.moveTo(x, y + d * r * 0.8); g.lineTo(x - r * 0.9, y - d * r * 0.55); g.lineTo(x + r * 0.9, y - d * r * 0.55); g.closePath(); }
    g.fill();
  }
  function draw() {
    g.setTransform(sharp, 0, 0, sharp, 0, 0);
    g.clearRect(0, 0, WIDE, TALL);
    const lane = WIDE / 3, live = yours(time + 0.6);
    // The beat itself, as lines coming down.
    g.lineWidth = 1;
    for (let b = Math.ceil(time / BEAT); b * BEAT < time + AHEAD; b++) {
      const y = LINE - ((b * BEAT - time) / AHEAD) * LINE;
      g.strokeStyle = b % 4 ? "#ffffff1c" : "#ffffff4a"; g.beginPath(); g.moveTo(6, y); g.lineTo(WIDE - 6, y); g.stroke();
    }
    SWITCHES.forEach((kind, i) => {
      const x = lane * (i + 0.5), f = flash[kind], hot = Math.max(0, 1 - f.t / 0.28), good = f.how === "clean" || f.how === "close";
      g.globalAlpha = live ? 1 : 0.4;
      g.lineWidth = 3; g.strokeStyle = COLOR[kind];
      g.beginPath(); g.roundRect(x - 40, LINE - 17, 80, 34, 17); g.stroke();
      if (hot) {
        g.globalAlpha = hot; g.fillStyle = good ? COLOR[kind] : "#d23c30"; g.fill();
        g.fillStyle = "#fff"; g.font = "700 15px system-ui"; g.textAlign = "center";
        g.fillText(good ? (f.how === "clean" ? "Clean" : "Close") : "Off", x, LINE - 26 - (1 - hot) * 10);
      }
      g.globalAlpha = 1;
    });
    round.notes.forEach((n, i) => {
      const away = n.t - time;
      if (!hitter.due(i) || away > AHEAD || away < -CLOSE) return;
      const x = lane * (SWITCHES.indexOf(n.kind) + 0.5), y = LINE - (away / AHEAD) * LINE;
      g.globalAlpha = Math.min(1, (AHEAD - away) / 0.25);
      g.fillStyle = COLOR[n.kind]; g.beginPath(); g.roundRect(x - 36, y - 14, 72, 28, 14); g.fill();
      g.fillStyle = "#14110a"; arrow(n.kind, x, y, 9);
    });
    g.globalAlpha = 1;
  }
  function words() {
    const now = round.turns.find((x) => time >= x.from - 0.01 && time < x.to), next = round.turns.find((x) => time < x.from);
    if (now && now !== turn) { turn = now; on.turn(now); }
    let text = "";
    if (now?.who === "ramirez") text = "Watch his front end";
    else if (now) text = hitter.power > 0.75 ? "She’s flying" : hitter.power > 0.4 ? "Stay on it" : "On the beat";
    else if (next) {
      const beats = Math.ceil((next.from - time) / BEAT - 0.02);
      text = time < 0 ? "Listen…" : next.who === "you" ? (beats > 3 ? "Your turn. Listen…" : `${beats}`) : "Ramirez is up first";
    }
    if (cue.textContent !== text) cue.textContent = text;
    const title = now?.who === "ramirez" ? "Ramirez" : round.title;
    if (who.textContent !== title) who.textContent = title;
  }
  function theirs() {
    const x = turn;
    if (x?.who !== "ramirez" || time >= x.to) { theirBeat = -1; return; }
    const n = Math.floor((time - x.from) / BEAT), all = Math.round((x.to - x.from) / BEAT);
    if (n <= theirBeat || n < 0) return;
    theirBeat = n;
    const h = Math.round(12 + ((x.inches ?? 0) - 12) * Math.min(1, (n + 1) / (all - 1)));
    show(h); groove.hit("front", h / 60); on.theirs(h);
  }
  function show(n: number) { if (n !== shown) { shown = n; number.data = String(n); } }
  return {
    hitter, get time() { return time; },
    /** Throw a switch at a moment of the round (tests). */
    press,
    update(dt: number) {
      if (over) return;
      // Taps made while a busy phone drew the last frame are only heard after it, so nothing counts as missed until then.
      const settled = time;
      time = groove.now();
      for (const k of SWITCHES) flash[k].t += dt;
      const { missed, slam } = hitter.tick(settled);
      words(); theirs();
      if (slam) { groove.slam(); on.slam(); } else if (missed) on.missed();
      if (turn?.who === "you") show(hitter.best);
      draw();
      if (time >= round.length) { over = true; on.done(hitter); }
    },
    dispose() { over = true; listen.abort(); root.remove(); },
  };
}
export type SwitchBox = ReturnType<typeof openSwitches>;
