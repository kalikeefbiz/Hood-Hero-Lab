// What the hands-on jobs in the city share (moving.ts, stock.ts): somebody's words
// passing by over the street, and a card with a choice on it.
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { startLiving } from "../living";
import { el } from "../placePanel";
import type { PreviewSession } from "../previewSession";
import type { CitySound } from "../sound/mixer";
import { uiRoot } from "../uiRoot";
import type { startWalk } from "../walk";

export interface SceneHost {
  sound: CitySound;
  session: PreviewSession; scene: THREE.Scene; living: ReturnType<typeof startLiving>; walk: ReturnType<typeof startWalk>;
  loader: GLTFLoader; url: (p: string) => string;
  /** This street, by name, has arrived and is standing. */
  streetReady: (name: string) => boolean;
}

/** Said over the street, one line at a time. A key of `lines` takes its next line in turn. */
export function speech<K extends string>(lines: Record<K, readonly string[]>, /** Last word on a line before it is shown. */ fill: (text: string) => string = (t) => t) {
  const turns: Partial<Record<K, number>> = {};
  let caption: HTMLElement | null = null;
  return {
    say(who: string, line: K | (string & {})) {
      const some = (lines as Record<string, readonly string[] | undefined>)[line], k = line as K;
      const text = some ? some[(turns[k] = (turns[k] ?? -1) + 1) % some.length] : line;
      caption?.remove();
      const n = (caption = el("div", "story-say"));
      n.setAttribute("role", "status");
      n.append(el("strong", "", who), el("span", "", fill(text)));
      n.addEventListener("animationend", () => { n.remove(); if (caption === n) caption = null; });
      uiRoot().append(n);
    },
    dispose() { caption?.remove(); caption = null; },
  };
}

export interface Choice { text: string; act: () => void; /** The one that only leaves. */ quiet?: boolean }
/** Somebody is talking to you and waiting on an answer. The city stands still while it is up. */
export function choices() {
  let card: HTMLElement | null = null;
  const close = () => { card?.remove(); card = null; };
  return {
    get open() { return card !== null; },
    ask(who: string, text: string, options: Choice[]) {
      close();
      card = el("div", "story story-sheet story-talk");
      card.setAttribute("role", "dialog");
      card.setAttribute("aria-modal", "true");
      card.setAttribute("aria-label", who);
      const box = el("div", "box"), list = el("div", "choices");
      for (const o of options) {
        const b = el("button", o.quiet ? "ghost" : "go", o.text);
        b.type = "button";
        b.onclick = () => { close(); o.act(); };
        list.append(b);
      }
      box.append(el("h2", "", who), el("p", "", text), list);
      card.append(box);
      uiRoot().append(card);
      list.querySelector("button")?.focus({ preventScroll: true });
    },
    close,
  };
}
