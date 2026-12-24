// The hands-on part of each step, played on a small card over the work: stirring (hold to keep the
// needle in the green), printing and sealing (tap when the marker is in the green). It only measures how
// well the player did; what that is worth is the engine's business (systems/Workshop.ts).
import { el } from "../placePanel";
import { uiRoot } from "../uiRoot";

export type Craft = "stir" | "stamp" | "seal";
export interface HandsOnJob {
  craft: Craft;
  title: string;
  /** Things to stamp or bags to seal. */
  count: number;
  /** 1 for a beginner on used equipment; lower is quicker. */
  pace: number;
  /** 1 to 4: practised hands get a wider green. */
  rank: number;
  onDone: (how: number, spilled: number) => void;
  onLeave: () => void;
}
const COPY: Record<Craft, { how: string; button: string }> = {
  stir: { how: "Hold to stir. Let go to slow down. Keep it in the green.", button: "Hold to stir" },
  stamp: { how: "Bring the screen down when the marker hits the green.", button: "Print" },
  seal: { how: "Seal each bag while the fill is in the green. Too late and it spills.", button: "Seal" },
};
const STIR_SECONDS = 11;

export class HandsOn {
  readonly root = el("section", "handson");
  private bar = el("div", "bar");
  private green = el("div", "green");
  private marker = el("div", "marker");
  private fill = el("div", "fill");
  private done = el("div", "done");
  private word = el("p", "word");
  private button = el("button", "work");
  private pressed = false;
  private t = 0;
  private value = 0;
  private speed = 0;
  private inside = 0;
  private outside = 0;
  private work = 0;
  private hits = 0;
  private made = 0;
  private spilled = 0;
  private pause = 0;
  private centre = 0.6;
  private half = 0.12;
  /** 0..1 pose for the station's moving part this frame, and how far along the whole job is. */
  motion = 0;
  get progress() { return this.job.craft === "stir" ? Math.min(1, this.work / (STIR_SECONDS * this.job.pace)) : this.made / this.job.count; }
  get finished() { return this.made; }
  get craft() { return this.job.craft; }
  /** Where the marker and the green are, for the browser tests. */
  get gauge() { return { value: this.value, centre: this.centre, half: this.half, waiting: this.pause > 0 }; }

  constructor(private job: HandsOnJob) {
    const copy = COPY[job.craft], head = el("header"), leave = el("button", "close", "✕");
    leave.type = this.button.type = "button";
    leave.setAttribute("aria-label", "Step back");
    leave.onclick = () => job.onLeave();
    const titles = el("div", "titles");
    titles.append(el("h2", "", job.title), el("small", "", copy.how));
    head.append(titles, leave);
    this.bar.append(this.fill, this.green, this.marker);
    this.bar.classList.add(job.craft);
    this.button.textContent = copy.button;
    this.word.setAttribute("aria-live", "polite");
    const down = (e: Event) => { e.preventDefault(); this.press(); };
    this.button.addEventListener("pointerdown", (e) => { if (e.isTrusted) this.button.setPointerCapture(e.pointerId); down(e); });
    for (const up of ["pointerup", "pointercancel", "lostpointercapture"]) this.button.addEventListener(up, () => { this.pressed = false; });
    this.button.addEventListener("keydown", (e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) down(e); });
    this.button.addEventListener("keyup", () => { this.pressed = false; });
    this.button.addEventListener("contextmenu", (e) => e.preventDefault());
    this.root.append(head, this.bar, this.word, this.button, this.done);
    this.half = (job.craft === "stir" ? 0.13 : 0.085) + (job.rank - 1) * 0.015;
    if (job.craft === "seal") this.centre = 0.8;
    if (job.craft === "stamp") this.centre = 0.5;
    this.say(job.craft === "stir" ? "" : `0 of ${job.count}`);
    uiRoot().append(this.root);
    this.draw();
  }
  private say(text: string, tone = "") { this.word.textContent = text; this.word.dataset.tone = tone; }

  private press() {
    this.pressed = true;
    if (this.job.craft === "stir" || this.pause > 0) return;
    const off = Math.abs(this.value - this.centre) / this.half;
    this.finishOne(off <= 1 ? 1 - off * 0.35 : Math.max(0, 0.45 - (off - 1) * 0.3), off <= 1 || this.value < this.centre);
  }
  /** One shirt printed or one bag sealed. */
  private finishOne(how: number, kept: boolean) {
    this.hits += how;
    this.made++;
    const sealing = this.job.craft === "seal";
    // An underfilled bag is only a sloppy one; an overfilled bag bursts.
    if (sealing && !kept) this.spilled++;
    const text = how > 0.85 ? "Clean" : how >= 0.6 ? "Good" : sealing ? (kept ? "Loose seal" : "Burst") : "Crooked";
    this.say(`${text} · ${this.made} of ${this.job.count}`, how >= 0.6 ? "good" : "bad");
    this.pause = 0.38;
  }

  /** Returns true when the job is finished. */
  update(dt: number): boolean {
    const { craft, pace, count } = this.job;
    this.t += dt;
    if (craft === "stir") {
      this.centre = 0.58 + Math.sin(this.t * 0.9) * 0.16 + Math.sin(this.t * 2.1 + 1) * 0.05;
      this.speed += ((this.pressed ? 0.85 : -0.75) - this.speed) * Math.min(1, dt * 5);
      this.value = Math.min(1, Math.max(0, this.value + this.speed * dt));
      if (this.value === 0 || this.value === 1) this.speed = 0;
      const good = Math.abs(this.value - this.centre) <= this.half;
      this.bar.classList.toggle("on", good);
      if (this.t > 1.2) { if (good) this.inside += dt; else this.outside += dt; }
      this.work += dt * (good ? 1 : 0.3);
      this.motion = this.value;
      this.say(this.t < 1.2 ? "" : good ? "Smooth" : this.value > this.centre ? "Too fast" : "Too slow", good ? "good" : "bad");
    } else if (this.pause > 0) {
      this.pause -= dt;
      this.motion = Math.sin(Math.min(1, Math.max(0, this.pause / 0.38)) * Math.PI);
      if (this.pause <= 0) { this.t = 0; this.motion = 0; if (this.made >= count) { this.draw(); this.end(); return true; } }
    } else if (craft === "stamp") {
      // Back and forth.
      const u = (this.t / (1.9 * Math.max(0.7, pace))) % 2;
      this.value = u < 1 ? u : 2 - u;
    } else {
      this.value = Math.min(1, this.t / (1.7 * Math.max(0.65, pace)));
      if (this.value >= 1) this.finishOne(0, false);
    }
    this.draw();
    if (craft === "stir" && this.progress >= 1) { this.end(); return true; }
    return false;
  }
  private end() {
    const how = this.job.craft === "stir" ? Math.min(1, this.inside / Math.max(0.1, this.inside + this.outside) / 0.9) : this.hits / this.job.count;
    this.job.onDone(Math.min(1, how / (this.job.craft === "stir" ? 1 : 0.9)), this.spilled);
  }
  private draw() {
    this.green.style.left = `${(this.centre - this.half) * 100}%`;
    this.green.style.width = `${this.half * 200}%`;
    this.marker.style.left = `${this.value * 100}%`;
    this.fill.style.width = this.job.craft === "seal" ? `${this.value * 100}%` : "0";
    this.done.style.transform = `scaleX(${this.progress})`;
  }
  dispose() { this.root.remove(); }
}
