// You at the wall: a sponge, the paint he was done in, and your finger. Imani is watching the street behind you, so
// this can be cut short. What any of it means to anybody is not decided here.
import { el } from "../placePanel";
import { uiRoot } from "../uiRoot";
import { MARKS_MAX, Mural, OWN, REPAIR, isOwn, point, type Tool, type Width } from "./mural";
import type { MuralArt } from "./muralArt";
import { WALL_PX } from "./muralMap";

export interface WallJob {
  art: MuralArt;
  marks: readonly string[];
  name: string | null;
  /** fix: get the tag off and put him back. own: whatever you want to add. */
  phase: "fix" | "own";
  /** Somebody comes down the street once this much is done, or null when nobody else will. */
  alarm: { of: "scrubbed" | "restored"; at: number } | null;
  /** How much has to be back before you can call it fixed, 0 to 1. */
  enough: number;
  keep: (marks: string[], restored: number) => void;
  /** Off the wall: finished, stepping away because somebody is coming, too late for that, or just leaving. */
  close: (why: "done" | "away" | "caught" | "left") => void;
}
const WIDE: Record<Width, number> = { a: 22, c: 34, e: 58 };
/** Seconds to get off the wall once Imani says so. */
const MOVE = 6;
/** The tag is off, near enough, and paint will hold. */
const BARE = 0.95;
const COUNT_MAX = 3_900;
const NAMES: Record<string, string> = { s: "Sponge", g: "Grey", b: "Brown", w: "White", "1": "Cream", "2": "Gold", "3": "Red", "4": "Blue", "5": "Green", "6": "Black" };

export function openWall(job: WallJob) {
  const { art } = job, marks = [...job.marks], mural = new Mural(marks), own = job.phase === "own";
  const root = el("div", "wall-view"), view = el("canvas"), panel = el("div", "panel"), cue = el("p", "cue"), tools = el("div", "tools"), bar = el("div", "line"), fill = el("i"), ends = el("div", "ends");
  const left = el("button", "side left", "‹ His side"), right = el("button", "side right", "The wing ›"), leave = el("button", "quiet", own ? "Undo" : "Step back"), done = el("button", "", own ? "Leave it like that" : "That’s him");
  root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true"); root.setAttribute("aria-label", "The memorial wall");
  cue.setAttribute("role", "status");
  for (const b of [left, right, leave, done]) b.type = "button";
  bar.append(fill); bar.hidden = own; ends.append(leave, done); panel.append(cue, tools, bar, ends); root.append(view, left, right, panel);
  uiRoot().append(root);
  art.draw(marks, job.name);

  let tool: Tool = own ? "2" : mural.scrubbed < BARE ? "s" : "g";
  const buttons = (own ? Object.keys(OWN) : ["s", ...Object.keys(REPAIR)]).map((t) => {
    const b = el("button", "", t === "s" ? "Scrub" : "");
    b.type = "button"; b.setAttribute("aria-label", NAMES[t]);
    b.style.background = t === "s" ? "#e8d27a" : t in OWN ? OWN[t as keyof typeof OWN] : REPAIR[t as keyof typeof REPAIR];
    b.onclick = () => { tool = t as Tool; show(); };
    tools.append(b);
    return [t, b] as const;
  });

  const g = view.getContext("2d")!, listen = new AbortController(), on = { signal: listen.signal };
  let zoom = 1, across: number = WALL_PX.w, pan = 0, to = 0, gone = false, raf = 0, sharp = 1, alarm: number | null = null;
  function size() {
    const w = innerWidth, h = Math.max(260, innerHeight - 226);
    zoom = Math.max(h / WALL_PX.h, w / WALL_PX.w);
    if (WALL_PX.h * zoom > h) zoom = h / WALL_PX.h;
    across = Math.min(WALL_PX.w, w / zoom);
    sharp = Math.min(2, devicePixelRatio || 1);
    const cw = across * zoom, ch = WALL_PX.h * zoom;
    view.width = Math.round(cw * sharp); view.height = Math.round(ch * sharp);
    view.style.width = `${cw}px`; view.style.height = `${ch}px`; view.style.alignSelf = "center";
    to = Math.min(to, WALL_PX.w - across); pan = to;
    sides();
  }
  const sides = () => { left.hidden = to <= 1; right.hidden = to >= WALL_PX.w - across - 1; };
  left.onclick = () => { to = 0; sides(); };
  right.onclick = () => { to = WALL_PX.w - across; sides(); };

  let finger: number | null = null, last: { x: number; y: number } | null = null, mark = "", at = { x: 0, y: 0 };
  const full = () => marks.length >= COUNT_MAX || marks.reduce((n, m) => n + m.length, mark.length) >= MARKS_MAX;
  const where = (e: PointerEvent) => { const r = view.getBoundingClientRect(); return { x: pan + (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom }; };
  const width = (): Width => (tool === "s" ? "e" : isOwn(tool) ? "a" : "c");
  function press(p: { x: number; y: number }) {
    if (full()) return;
    const w = width();
    if (!last) mark = tool + w;
    else if (Math.hypot(p.x - last.x, p.y - last.y) < 7) return;
    const from = last ?? p;
    art.stroke(tool, from, p, WIDE[w]);
    mural.stroke(tool, from, p, WIDE[w] / 2);
    mark += point(p.x, p.y);
    last = p;
  }
  function lift() {
    finger = null; last = null;
    if (mark.length > 2) marks.push(mark);
    mark = "";
    show();
  }
  view.addEventListener("pointerdown", (e) => { if (finger !== null) return; finger = e.pointerId; try { view.setPointerCapture(e.pointerId); } catch { /* already up again */ } at = where(e); press(at); }, on);
  view.addEventListener("pointermove", (e) => { if (e.pointerId === finger) { at = where(e); press(at); } }, on);
  for (const end of ["pointerup", "pointercancel"] as const) view.addEventListener(end, (e) => { if (e.pointerId === finger) lift(); }, on);
  addEventListener("resize", size, on);
  document.addEventListener("visibilitychange", () => { if (document.hidden) { lift(); job.keep([...marks], own ? 0 : mural.restored); } }, on);

  const ready = () => own || mural.restored >= job.enough || full();
  function show() {
    const bare = mural.scrubbed >= BARE;
    if (!own && !bare) tool = "s";
    for (const [t, b] of buttons) { b.disabled = !own && t !== "s" && !bare; b.setAttribute("aria-pressed", String(t === tool)); }
    const [text, tone] = alarm !== null ? ["Imani: “Somebody’s coming. Get off the wall.”", "warn"]
      : own ? [full() ? "The can is empty." : "Add something of your own, or leave it.", ""]
      : ready() ? ["He’s back. Fix what you want, or call it.", ""]
      : !bare ? ["Scrub the purple off. Get into the letters.", ""]
      : tool === "s" ? ["Pick a color. White for the wing, grey for the hoodie, brown for his neck.", ""]
      : [`Paint the bare spots. ${tool === "g" ? "Grey is the hoodie." : tool === "b" ? "Brown is his neck." : "White is the wing."}`, ""];
    if (cue.textContent !== text) cue.textContent = text;
    cue.className = `cue ${tone}`;
    fill.style.transform = `scaleX(${(bare ? Math.min(1, mural.restored / job.enough) : Math.min(1, mural.scrubbed / BARE)).toFixed(3)})`;
    root.classList.toggle("alarm", alarm !== null);
    done.textContent = alarm !== null ? "Step off the wall" : own ? "Leave it like that" : "That’s him";
    done.disabled = alarm === null && !ready();
    leave.disabled = alarm !== null || (own && !marks.some((m) => isOwn(m[0])));
  }
  function off(why: "done" | "away" | "caught" | "left") {
    if (gone) return;
    lift();
    dispose();
    // Paint running out can't leave you stuck: that much work counts.
    job.keep([...marks], own ? 0 : why === "done" ? Math.max(job.enough, mural.restored) : Math.min(mural.restored, job.enough - 0.01));
    job.close(why);
  }
  done.onclick = () => off(alarm !== null ? "away" : "done");
  leave.onclick = () => {
    if (!own) return off("left");
    for (let i = marks.length - 1; i >= 0; i--) if (isOwn(marks[i][0])) { marks.splice(i, 1); break; }
    art.draw(marks, job.name);
    show();
  };
  function dispose() { gone = true; cancelAnimationFrame(raf); listen.abort(); root.remove(); }

  size(); show();
  let before = performance.now(), told = 0;
  const frame = (now: number) => {
    if (gone) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - before) / 1000);
    before = now;
    pan += (to - pan) * Math.min(1, dt * 9);
    if (alarm !== null) { if ((alarm -= dt) <= 0) return off("caught"); }
    else if (job.alarm && mural[job.alarm.of] >= job.alarm.at) { alarm = MOVE; navigator.vibrate?.(120); show(); }
    if ((told += dt) > 0.25) { told = 0; show(); }
    g.setTransform(sharp * zoom, 0, 0, sharp * zoom, 0, 0);
    g.drawImage(art.canvas, -pan, 0);
    if (finger !== null) { g.strokeStyle = "#fff"; g.lineWidth = 2 / zoom; g.beginPath(); g.arc(at.x - pan, at.y, WIDE[width()] / 2, 0, Math.PI * 2); g.stroke(); }
  };
  raf = requestAnimationFrame(frame);
  return { dispose, mural };
}
