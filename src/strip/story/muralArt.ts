// Draws the memorial from its marks (mural.ts) onto one picture, which is both what you paint on up close and what
// hangs in the street. Each tool shows a different version of the same wall through the stroke, so paint in the
// right place brings back the feathers and folds, not a flat patch.
import { AROUND, OWN, REPAIR, UNDER, isOwn, isRepair, pointsOf, widthOf, type Tool } from "./mural";
import { GRID, WALL_PX } from "./muralMap";

const load = (src: string) => new Promise<HTMLImageElement>((done, fail) => { const i = new Image(); i.onload = () => done(i); i.onerror = () => fail(new Error(`${src} didn’t load`)); i.src = src; });
const sheet = (w: number = WALL_PX.w, h: number = WALL_PX.h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")!] as const; };
/** One letter after another, each a few strokes, on a unit square. */
const LETTERS: Record<string, readonly (readonly [number, number])[][]> = {
  R: [[[0.1, 1], [0.12, 0.02], [0.62, 0.06], [0.68, 0.32], [0.14, 0.5], [0.74, 1]]],
  E: [[[0.7, 0.03], [0.12, 0.05], [0.1, 0.98], [0.74, 0.95]], [[0.12, 0.5], [0.58, 0.47]]],
  M: [[[0.05, 1], [0.12, 0.03], [0.45, 0.6], [0.8, 0], [0.9, 1]]],
};

export class MuralArt {
  readonly canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private layers = new Map<string, CanvasPattern>();
  private sheets: HTMLCanvasElement[] = [];
  private constructor(private tagged: HTMLImageElement, private clean: HTMLImageElement) { [this.canvas, this.g] = sheet(); }
  static async open(url: (p: string) => string) {
    const [tagged, clean] = await Promise.all(["tagged", "clean"].map((n) => load(url(`assets/strip/wall/${n}.webp`))));
    return new MuralArt(tagged, clean);
  }
  /** `color` over the wall wherever the grid says so, soft at the edges. */
  private wash(g: CanvasRenderingContext2D, color: string, alpha: number, where: (i: number) => boolean) {
    const [small, s] = sheet(GRID.w, GRID.h), [big, b] = sheet();
    s.fillStyle = "#fff";
    for (let i = 0; i < GRID.w * GRID.h; i++) if (where(i)) s.fillRect(i % GRID.w, Math.floor(i / GRID.w), 1, 1);
    b.imageSmoothingEnabled = true;
    b.drawImage(small, 0, 0, GRID.w * GRID.cell, GRID.h * GRID.cell);
    b.globalCompositeOperation = "source-in";
    b.fillStyle = color;
    b.fillRect(0, 0, WALL_PX.w, WALL_PX.h);
    g.globalAlpha = alpha;
    g.drawImage(big, 0, 0);
    g.globalAlpha = 1;
    big.width = small.width = 0;
  }
  /** The wall as this tool leaves it. */
  private layer(tool: Tool) {
    let p = this.layers.get(tool);
    if (p) return p;
    const [c, g] = sheet();
    if (isOwn(tool) || tool === "t") {
      g.fillStyle = tool === "t" ? "#56247c" : OWN[tool];
      g.fillRect(0, 0, WALL_PX.w, WALL_PX.h);
      g.globalAlpha = tool === "t" ? 0.35 : 0.16; g.globalCompositeOperation = "luminosity";
      g.drawImage(this.clean, 0, 0);
    } else {
      g.drawImage(this.clean, 0, 0);
      // Scrubbed down, what is left in the brick still says what was there.
      if (tool === "s") for (const [under, stain] of [["w", "#cfc6bd"], ["g", "#767c86"], ["b", "#a0714a"]]) this.wash(g, stain, 0.82, (i) => UNDER[i] === under);
      else if (isRepair(tool)) this.wash(g, REPAIR[tool], 0.92, (i) => AROUND[i] !== tool);
    }
    p = this.g.createPattern(c, "no-repeat")!;
    this.sheets.push(c); this.layers.set(tool, p);
    return p;
  }
  stroke(tool: Tool, a: { x: number; y: number }, b: { x: number; y: number }, width: number) {
    const g = this.g;
    g.strokeStyle = this.layer(tool); g.lineWidth = width; g.lineCap = g.lineJoin = "round";
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x + 0.01, b.y); g.stroke();
  }
  private mark(m: string) {
    const all = pointsOf(m), g = this.g;
    g.strokeStyle = this.layer(m[0] as Tool); g.lineWidth = widthOf(m); g.lineCap = g.lineJoin = "round";
    g.beginPath(); g.moveTo(all[0].x, all[0].y);
    for (const p of all) g.lineTo(p.x + 0.01, p.y);
    g.stroke();
  }
  /** The whole wall again: the tag, everything done to it, the name if it went up, then what is the player's own. */
  draw(marks: readonly string[], name: string | null) {
    this.g.drawImage(this.tagged, 0, 0);
    for (const m of marks) if (!isOwn(m[0])) this.mark(m);
    if (name) this.letter(name, 792, 488, 52);
    for (const m of marks) if (isOwn(m[0])) this.mark(m);
  }
  private letter(name: string, x: number, y: number, tall: number) {
    const g = this.g;
    g.lineCap = g.lineJoin = "round"; g.strokeStyle = "#1d1a1f"; g.lineWidth = tall * 0.15;
    [...name].forEach((ch, i) => {
      for (const line of LETTERS[ch] ?? []) {
        g.beginPath();
        line.forEach(([u, v], k) => g[k ? "lineTo" : "moveTo"](x + i * tall * 0.84 + u * tall * 0.7, y + v * tall - i * 3));
        g.stroke();
      }
    });
    g.lineWidth = tall * 0.08;
    g.beginPath(); g.moveTo(x, y + tall * 1.25); g.lineTo(x + name.length * tall * 0.8, y + tall * 1.06); g.stroke();
  }
  /** Let go of everything but the picture. */
  rest() { this.layers.clear(); for (const c of this.sheets) c.width = 0; this.sheets = []; }
  dispose() { this.rest(); this.canvas.width = 0; }
}
