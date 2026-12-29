// The memorial as marks on a wall: what has been scrubbed, what has been painted and with what. Pure, no drawing
// (muralArt.ts does that), so the same strokes always give the same wall, in the save and after it.
//
// A mark is a string: what made it, how wide (a letter), then points, two characters for each of x and y.
import { GRID, TAGGED, WALL_PX } from "./muralMap";

/** What he was painted with. Any of them can go anywhere; only one is right in each place. */
export const REPAIR = { g: "#8f8a88", b: "#7c4a24", w: "#d9c4b2" } as const;
/** For what you add of your own. */
export const OWN = { "1": "#f3ead9", "2": "#e2b23c", "3": "#c23a2f", "4": "#3f77b5", "5": "#4f8f58", "6": "#17151a" } as const;
export type RepairColor = keyof typeof REPAIR;
export type OwnColor = keyof typeof OWN;
/** s scrubs down to the wall. t is somebody putting the tag back. */
export type Tool = "s" | "t" | RepairColor | OwnColor;
export const isRepair = (t: string): t is RepairColor => t in REPAIR;
export const isOwn = (t: string): t is OwnColor => t in OWN;

/** Characters of paint for one wall: a few minutes of steady painting, and light in the save. */
export const MARKS_MAX = 60_000;
const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_";
const WIDTHS = { a: 22, c: 34, e: 58 } as const;
export type Width = keyof typeof WIDTHS;
export const widthOf = (mark: string) => WIDTHS[mark[1] as Width];
export const MARK = /^[stgbw1-6][ace](?:[0-9A-Za-z_-]{4})+$/;

const two = (n: number) => DIGITS[n >> 6] + DIGITS[n & 63];
export function point(x: number, y: number) {
  const inside = (v: number, most: number) => Math.round(Math.min(most - 1, Math.max(0, v)));
  return two(inside(x, WALL_PX.w)) + two(inside(y, WALL_PX.h));
}
export function pointsOf(mark: string): { x: number; y: number }[] {
  const out = [], at = (i: number) => DIGITS.indexOf(mark[i]) * 64 + DIGITS.indexOf(mark[i + 1]);
  for (let i = 2; i < mark.length; i += 4) out.push({ x: at(i), y: at(i + 2) });
  return out;
}

/** What belongs in each square of the grid under the tag. */
export const UNDER: readonly string[] = [...TAGGED.matchAll(/(\d+)(\D)/g)].flatMap(([, n, c]) => Array<string>(Number(n)).fill(c));
/** The nearest of those from anywhere on the wall: slopping over the line, or going over what was never tagged, is still the right colour. */
export const AROUND: readonly string[] = (() => {
  const out = [...UNDER], queue = out.flatMap((c, i) => (c === "." ? [] : [i]));
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k], x = i % GRID.w;
    for (const o of [x > 0 ? i - 1 : -1, x < GRID.w - 1 ? i + 1 : -1, i - GRID.w, i + GRID.w])
      if (out[o] === ".") { out[o] = out[i]; queue.push(o); }
  }
  return out;
})();

type Cell = "tag" | "bare" | "right" | "wrong" | "fine";
export class Mural {
  readonly cells: Cell[] = UNDER.map((c) => (c === "." ? "fine" : "tag"));
  constructor(marks: readonly string[] = []) { for (const m of marks) this.add(m); }
  add(mark: string) {
    const tool = mark[0] as Tool, r = widthOf(mark) / 2, all = pointsOf(mark);
    all.forEach((p, i) => this.stroke(tool, all[Math.max(0, i - 1)], p, r));
  }
  stroke(tool: Tool, a: { x: number; y: number }, b: { x: number; y: number }, r: number) {
    const { w, h, cell } = GRID, reach = r + 1;
    const x0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - reach) / cell)), x1 = Math.min(w - 1, Math.floor((Math.max(a.x, b.x) + reach) / cell));
    const y0 = Math.max(0, Math.floor((Math.min(a.y, b.y) - reach) / cell)), y1 = Math.min(h - 1, Math.floor((Math.max(a.y, b.y) + reach) / cell));
    const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const cx = (x + 0.5) * cell, cy = (y + 0.5) * cell, t = len ? Math.min(1, Math.max(0, ((cx - a.x) * dx + (cy - a.y) * dy) / len)) : 0;
      if (Math.hypot(a.x + dx * t - cx, a.y + dy * t - cy) > reach) continue;
      const i = y * w + x, under = UNDER[i];
      if (tool === "t") this.cells[i] = "tag";
      else if (tool === "s") this.cells[i] = under === "." ? "fine" : "bare";
      else if (isRepair(tool)) this.cells[i] = AROUND[i] === tool ? (under === "." ? "fine" : "right") : "wrong";
    }
  }
  private share(...of: Cell[]) { const total = UNDER.filter((c) => c !== ".").length; return this.cells.filter((c) => of.includes(c)).length / total; }
  /** How much of the tag is off, 0 to 1. Paint would cover it, but it goes on once this is most of the way. */
  get scrubbed() { return Math.max(0, 1 - this.share("tag")); }
  /** How much of what was under it is back, 0 to 1, less what is the wrong colour. */
  get restored() { return Math.max(0, this.share("right") - this.share("wrong") * 0.5); }
}

/** Somebody saw you, and put it back: a slash and a scrawl across his chest. */
export const TAG_AGAIN: readonly string[] = [
  "te" + [[120, 560], [260, 500], [420, 452], [600, 420], [760, 380], [900, 352]].map(([x, y]) => point(x, y)).join(""),
  "tc" + [[640, 540], [690, 440], [730, 540], [770, 440], [820, 540], [860, 440]].map(([x, y]) => point(x, y)).join(""),
];
