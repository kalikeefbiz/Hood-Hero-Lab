// Somebody's head up close, and the clippers in your hand. You drag; the blade rides just ahead of your finger and
// takes off whatever is under it, right or wrong. The head is a picture (chairHeads.ts), so the whole thing is one
// small canvas and the city behind it isn't drawn meanwhile. What a cut is worth is not decided here.
import type { CustomerId } from "../../systems/SidewalkCuts";
import { el } from "../placePanel";
import { uiRoot } from "../uiRoot";
import { HEADS, TALL, WIDE } from "./chairHeads";
import { BLADE, Lineup, STEADY, type Edge } from "./clippers";

/** Said once this much of the line is done. `moves` is what their head does right after. */
export interface ChairLine { at: number; text: string; moves?: "laugh" | "turn" }
export interface ChairJob {
  id: CustomerId; name: string; lines: ChairLine[];
  url: (p: string) => string;
  /** They get up: what the player's cut scored. Returns how it came out and what they say about it. */
  finish: (score: number) => { title: string; says: string };
  close: () => void;
}
/** The blade sits this far ahead of the finger, so the line stays in view. */
const AHEAD = 118;
/** Enough of the line cut to call it finished. */
const ENOUGH = 0.93;
/** They speak, and this long after it their head moves; then for how long. Seconds. */
const NOTICE = 1.1, MOVING = 1.5;

const sheet = (w = WIDE, h = TALL) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")!] as const; };
const picture = (src: string) => new Promise<HTMLImageElement>((done, fail) => { const i = new Image(); i.onload = () => done(i); i.onerror = () => fail(new Error(`${src} didn’t load`)); i.src = src; });

/** What has grown past the line: short coils, thick at the line and thinning out. */
function grow(line: Lineup, { color, light, reach }: (typeof HEADS)[CustomerId]["fuzz"]) {
  const [c, g] = sheet();
  let seed = 11;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  g.lineCap = "round";
  line.spots.forEach((s, i) => {
    const far = reach * (0.6 + 0.4 * Math.sin(i * 0.9) * Math.sin(i * 0.37 + 1));
    for (let k = 0; k < 17; k++) {
      const d = far * rnd() ** 1.35 - 4, side = (rnd() - 0.5) * 9, a = rnd() * 6.3;
      g.strokeStyle = rnd() > 0.8 ? light : color;
      g.globalAlpha = 0.95 - 0.5 * Math.max(0, d / reach);
      g.lineWidth = 1.2 + rnd() * 1.3;
      g.beginPath();
      g.arc(s.x - s.nx * d - s.ny * side, s.y - s.ny * d + s.nx * side, 1.8 + rnd() * 3.2, a, a + 2.4 + rnd() * 2.2);
      g.stroke();
    }
  });
  return [c, g] as const;
}

function cape(g: CanvasRenderingContext2D, y: number, H: number) {
  // Low enough at the shoulders to look like one, and always over the bottom edge of the picture.
  const fall = Math.min(190, TALL - 45 - y), mid = fall * 0.55;
  const shape = (d: number) => {
    g.beginPath();
    g.moveTo(-20, H + 20); g.lineTo(-20, y + fall + d);
    g.bezierCurveTo(70, y + mid + d, 170, y + mid * 0.9 + d, 208, y + 14 + d);
    g.bezierCurveTo(270, y + 84 + d, 510, y + 84 + d, 572, y + 14 + d);
    g.bezierCurveTo(610, y + mid * 0.9 + d, 710, y + mid + d, WIDE + 20, y + fall + d);
    g.lineTo(WIDE + 20, H + 20); g.closePath();
  };
  g.fillStyle = "#eee9df"; shape(-17); g.fill();
  const cloth = g.createLinearGradient(0, 0, WIDE, 0);
  for (const [t, c] of [[0, "#15161b"], [0.22, "#30323b"], [0.36, "#1a1b21"], [0.54, "#3a3c46"], [0.7, "#1c1d24"], [0.86, "#2c2e37"], [1, "#121317"]] as const) cloth.addColorStop(t, c);
  g.fillStyle = cloth; shape(0); g.fill();
  g.strokeStyle = "#c79a3b"; g.lineWidth = 4; g.stroke();
}
/** The clippers, blade up at the origin, body down +Y. */
function clippers(g: CanvasRenderingContext2D) {
  g.save();
  g.shadowColor = "#0009"; g.shadowBlur = 18; g.shadowOffsetY = 9;
  const body = g.createLinearGradient(-36, 0, 36, 0);
  for (const [t, c] of [[0, "#6d5314"], [0.3, "#e9c765"], [0.5, "#fff0bd"], [0.7, "#cf9f35"], [1, "#5d450e"]] as const) body.addColorStop(t, c);
  g.fillStyle = body;
  g.beginPath(); g.moveTo(-31, 24); g.bezierCurveTo(-44, 90, -30, 150, -34, 300); g.quadraticCurveTo(0, 326, 34, 300); g.bezierCurveTo(30, 150, 44, 90, 31, 24); g.closePath(); g.fill();
  g.shadowColor = "transparent";
  g.fillStyle = "#17181c"; g.beginPath(); g.roundRect(-9, 108, 18, 48, 9); g.fill();
  g.fillStyle = "#d8453a"; g.beginPath(); g.roundRect(-6, 112, 12, 18, 6); g.fill();
  const steel = g.createLinearGradient(0, 0, 0, 34);
  steel.addColorStop(0, "#f7f9fb"); steel.addColorStop(0.5, "#aeb5bd"); steel.addColorStop(1, "#6b7178");
  g.fillStyle = steel; g.beginPath(); g.roundRect(-BLADE, 9, BLADE * 2, 25, 4); g.fill();
  for (let x = -BLADE + 1; x < BLADE - 2; x += 5.4) g.fillRect(x, 0, 3.1, 11);
  g.restore();
}

export async function openChair(job: ChairJob) {
  const head = HEADS[job.id], line = new Lineup(head.lines, head.fuzz.reach), up = head.lines[0].side === 1;
  const root = el("div", "chair-view"), view = el("canvas"), who = el("div", "who", job.name), panel = el("div", "panel");
  const title = el("h2"), says = el("p", "says"), cue = el("p", "cue", "Getting the chair ready…"), bar = el("div", "line"), fill = el("i"), button = el("button", "", "All done");
  root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true"); root.setAttribute("aria-label", `Cutting ${job.name}’s hair`);
  says.setAttribute("role", "status");
  button.type = "button"; button.disabled = true; title.hidden = true;
  bar.append(fill); panel.append(title, says, cue, bar, button); root.append(view, who, panel);
  uiRoot().append(root);

  let gone = false, raf = 0;
  const listen = new AbortController();
  const dispose = () => { gone = true; cancelAnimationFrame(raf); listen.abort(); root.remove(); };
  const at = (name: string) => job.url(`assets/strip/chair/${name}.webp`);
  let base: HTMLImageElement, bare: HTMLImageElement, front: HTMLImageElement | null, shop: HTMLImageElement;
  try {
    [base, bare, front, shop] = await Promise.all([picture(at(job.id)), picture(at(`${job.id}-bare`)), head.front ? picture(at(`${job.id}-front`)) : null, picture(at("shop"))]);
  } catch (e) {
    console.error(e);
    if (gone) return { dispose, line };
    cue.textContent = "The picture didn’t load. Check your signal and try again.";
    button.disabled = false; button.textContent = "Step back";
    button.onclick = () => { dispose(); job.close(); };
    return { dispose, line };
  }
  if (gone) return { dispose, line };

  const g = view.getContext("2d")!, [fuzz, f] = grow(line, head.fuzz), [shown, s] = sheet();
  let H = 1300, scale = 1;
  function size() {
    const wide = Math.min(innerWidth, innerHeight * 0.75);
    scale = wide / WIDE;
    H = Math.round(innerHeight / scale);
    view.width = WIDE; view.height = H;
    view.style.width = `${wide}px`; view.style.height = `${innerHeight}px`;
  }
  size();
  addEventListener("resize", size, { signal: listen.signal });

  const hand = { down: false, x: WIDE / 2, y: up ? 640 : 40 };
  let edge: Edge = line.edge(hand.x, hand.y + (up ? -AHEAD : AHEAD), 0), speed = 0, shake = 0, wasDown = false;
  const point = (e: PointerEvent) => { const r = view.getBoundingClientRect(); hand.x = (e.clientX - r.left) / scale; hand.y = (e.clientY - r.top) / scale; };
  let finger: number | null = null;
  view.addEventListener("pointerdown", (e) => { if (finger !== null) return; finger = e.pointerId; view.setPointerCapture(e.pointerId); point(e); hand.down = true; }, { signal: listen.signal });
  view.addEventListener("pointermove", (e) => { if (e.pointerId === finger) point(e); }, { signal: listen.signal });
  for (const end of ["pointerup", "pointercancel"] as const) view.addEventListener(end, (e) => { if (e.pointerId === finger) { finger = null; hand.down = false; } }, { signal: listen.signal });

  /** Take off what is under the blade: what had grown, and past the line his own hair, down to the skin. */
  function shave(e: Edge) {
    const fell = line.cut(e);
    for (const c of [f, s]) {
      c.save();
      c.translate(e.x, e.y); c.rotate(Math.atan2(e.nx, -e.ny));
      c.beginPath(); c.rect(-BLADE, 0, BLADE * 2, 92);
      if (c === f) { c.globalCompositeOperation = "destination-out"; c.fill(); }
      else { c.clip(); c.rotate(-Math.atan2(e.nx, -e.ny)); c.translate(-e.x, -e.y); c.drawImage(bare, 0, 0); }
      c.restore();
    }
    return fell;
  }

  const bits: { x: number; y: number; vx: number; vy: number; a: number; r: number }[] = [];
  const queue = [...job.lines];
  let clock = 0, move: { kind: "laugh" | "turn"; t: number } | null = null, quiet = 0, finished = false, slips = 0;
  const lean = { x: 0, y: 0 };

  function talk(dt: number) {
    quiet += dt;
    if (!move && quiet > 2.6 && queue.length && line.done >= queue[0].at) {
      const next = queue.shift()!;
      says.textContent = next.text;
      quiet = 0;
      if (next.moves) move = { kind: next.moves, t: -NOTICE };
    }
    lean.x = lean.y = 0;
    if (!move) return;
    move.t += dt;
    if (move.t > MOVING) { move = null; return; }
    if (move.t <= 0) return;
    const swell = Math.sin((move.t / MOVING) * Math.PI);
    // Towards the blade: his head comes to meet it.
    if (move.kind === "laugh") { lean.y = (up ? 1 : -1) * swell * (20 + 12 * Math.sin(move.t * 17)); lean.x = Math.sin(move.t * 9) * 5 * swell; }
    else { lean.x = swell * 34; lean.y = (up ? 1 : -1) * swell * 10; }
  }
  function step(dt: number) {
    clock += dt;
    if (finished) return;
    talk(dt);
    const last = edge, bx = hand.x - lean.x, by = hand.y + (up ? -AHEAD : AHEAD) - lean.y;
    if (!hand.down || !wasDown) { speed = 0; edge = line.edge(bx, by, 0); }
    else {
      const now = Math.hypot(bx - last.x, by - last.y) / Math.max(dt, 1e-3);
      speed += (now - speed) * Math.min(1, dt * 9);
      edge = line.edge(bx, by, speed);
    }
    if (hand.down) {
      const worst = line.worst, from = wasDown ? last : edge, steps = Math.max(1, Math.ceil(Math.hypot(edge.x - from.x, edge.y - from.y) / 7));
      let fell = 0;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps, nx = from.nx + (edge.nx - from.nx) * t, ny = from.ny + (edge.ny - from.ny) * t, n = Math.hypot(nx, ny) || 1;
        fell += shave({ x: from.x + (edge.x - from.x) * t, y: from.y + (edge.y - from.y) * t, nx: nx / n, ny: ny / n });
      }
      shake = fell > 0 ? 1 : 0.4;
      if (line.worst > Math.max(16, worst + 5)) slips = 1.4;
      for (let i = 0; i < Math.min(5, fell / 20) && bits.length < 90; i++)
        bits.push({ x: edge.x + lean.x + (Math.random() - 0.5) * 60, y: edge.y + lean.y, vx: (Math.random() - 0.5) * 130, vy: -50 - Math.random() * 90, a: Math.random() * 6, r: 2 + Math.random() * 4 });
    } else shake = 0;
    wasDown = hand.down;
    slips = Math.max(0, slips - dt);
    for (const b of bits) { b.vy += 900 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.a += dt * 7; }
    while (bits.length && bits[0].y > H) bits.shift();

    const done = line.done, [text, tone] = slips > 0 ? ["That went past the line", "bad"]
      : move ? [move.kind === "laugh" ? "They’re laughing. Lift up" : "They’re moving. Lift up", "warn"]
      : hand.down && speed > STEADY ? ["Slow down", "warn"]
      : done >= ENOUGH ? ["That’s the whole line", ""]
      : done > 0.02 ? ["Follow the edge, slow and steady", ""]
      : [up ? "Put your finger under the hairline and drag along it" : "Put your finger above the beard and drag along it", ""];
    if (cue.textContent !== text) { cue.textContent = text; cue.className = `cue ${tone}`; }
    fill.style.transform = `scaleX(${Math.min(1, done / ENOUGH).toFixed(3)})`;
    button.disabled = done < ENOUGH;
  }
  function draw() {
    // The shop front behind them, out of focus.
    g.drawImage(shop, 0, 0, WIDE, H);
    g.save();
    g.translate(lean.x, lean.y);
    for (const layer of [base, shown, fuzz, front]) if (layer) g.drawImage(layer, 0, 0);
    g.restore();
    cape(g, head.cape, H);
    g.strokeStyle = head.fuzz.color; g.lineWidth = 2.4;
    for (const b of bits) { g.beginPath(); g.arc(b.x, b.y, b.r, b.a, b.a + 3.4); g.stroke(); }
    if (finished) return;
    g.save();
    g.translate(edge.x + lean.x, edge.y + lean.y);
    g.rotate(Math.atan2(edge.nx, -edge.ny));
    if (!hand.down) { g.globalAlpha = 0.82; g.translate(0, 12); }
    else g.translate(Math.sin(clock * 190) * shake * 1.6, 0);
    clippers(g);
    g.restore();
  }
  button.onclick = () => {
    if (button.disabled) return;
    finished = true; hand.down = false;
    bits.length = 0; lean.x = lean.y = 0;
    const end = job.finish(line.score);
    title.textContent = end.title; title.hidden = false;
    says.textContent = end.says; cue.textContent = ""; bar.hidden = true;
    button.textContent = "Take the cape off";
    button.onclick = () => { dispose(); job.close(); };
  };
  says.textContent = "";
  quiet = 2;
  let before = performance.now();
  const frame = (now: number) => {
    if (gone) return;
    raf = requestAnimationFrame(frame);
    step(Math.min(0.05, (now - before) / 1000));
    before = now;
    draw();
  };
  raf = requestAnimationFrame(frame);
  return { dispose, line };
}
