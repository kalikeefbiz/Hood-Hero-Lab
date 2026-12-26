// strip.html's application shell: the main menu, the loading screen and the move into the city.
//
// Launch shows Hood Hero's existing main menu (src/ui/NewRun.tsx, the same component the board's
// landing uses). Nothing 3D loads until the player chooses: three.js, the city map, the renderer and
// the simulation are in the city module, imported on New Game or Continue. Loading then runs in
// real stages (loading.ts) behind a loading screen; gameplay, its clock and its input start only
// when every stage is done. The HUD's Menu button saves, disposes the city and returns here.
//
// Developer URLs skip the menu and start a throwaway campaign: ?sandbox, ?select, ?hood=<name>
// (and the neighborhood preview build).
import { createElement, useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { NewRun } from "../ui/NewRun";
import { AUTO_KEY, SAVE_KEY } from "../persistence/saveKeys";
import { STAGES, LoadError, type CityHandle, type LoadReport, type StageId, type StartChoice } from "./loading";
import { createSound, type CitySound } from "./sound/mixer";
import { mountSoundSettings } from "./sound/settings";
import menuCss from "../ui/style.css?inline";
import menuArtCss from "../ui/art-direction.css?inline";
import gameCss from "./strip.css?inline";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/barlow-condensed/700-italic.css";
import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/600.css";
import "./app.css";

type Phase = "menu" | "loading" | "playing" | "error";
type CityModule = typeof import("./city");

const params = new URLSearchParams(location.search);
const devStart =
  ["sandbox", "select", "hood", "fly"].some((k) => params.has(k)) ||
  ["#sandbox", "#select"].includes(location.hash) ||
  !!import.meta.env.VITE_NEIGHBORHOOD_PREVIEW;

// ---------------------------------------------------------------- styles
// The menu's stylesheet (the board landing's) and the city's are both global, and they disagree
// (body scrolling, buttons, headings), so only the current phase's sheet is in the document.
const sheet = (css: string, id: string) => { const s = document.createElement("style"); s.id = id; s.textContent = css; return s; };
const menuStyle = sheet(menuCss + "\n" + menuArtCss, "menu-style");
const gameStyle = sheet(gameCss, "game-style");
function applyStyles(which: "menu" | "game") {
  (which === "menu" ? gameStyle : menuStyle).remove();
  document.head.append(which === "menu" ? menuStyle : gameStyle);
}

// ---------------------------------------------------------------- state
let phase: Phase = "menu";
let city: CityHandle | null = null;
let sound: CitySound | null = null;
const soundSettings = mountSoundSettings(() => sound);
let cityModule: CityModule | null = null;
let lastChoice: StartChoice | null = null;
let notice: string | null = null;
const metrics: {
  menu: { interactiveMs: number; loadedMs: number | null; bytes: number; files: number } | null;
  plays: { choice: StartChoice["kind"]; totalMs: number; stages: Partial<Record<StageId, number>>; envFiles?: number; envBytes?: number }[];
} = { menu: null, plays: [] };
const setPhase = (p: Phase) => { phase = p; document.body.dataset.phase = p; };

const hasSave = () => {
  try { return !!(localStorage.getItem(SAVE_KEY) || localStorage.getItem(AUTO_KEY)); } catch { return false; }
};

// While loading, the city's own key listeners must not see keys (they'd move the player the moment
// play starts). The capture listener runs before them on the same target and stops the event.
for (const type of ["keydown", "keyup"]) addEventListener(type, (e) => { if (phase === "loading") e.stopImmediatePropagation(); }, { capture: true });

// ---------------------------------------------------------------- menu
const menuEl = document.querySelector<HTMLElement>("#menu")!;
let menuRoot: Root | null = null;
function Menu() {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (metrics.menu) return;
    const measure = () => {
      const res = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
      const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      const size = (e: PerformanceResourceTiming) => e.transferSize || e.encodedBodySize || 0;
      return { bytes: res.reduce((n, e) => n + size(e), nav ? size(nav) : 0), files: res.length + 1 };
    };
    metrics.menu = { interactiveMs: Math.round(performance.now()), loadedMs: null, ...measure() };
    const done = () => { if (metrics.menu) Object.assign(metrics.menu, { loadedMs: Math.round(performance.now()) }, measure()); };
    if (document.readyState === "complete") done(); else addEventListener("load", done, { once: true });
  }, []);
  const go = (choice: StartChoice) => { if (busy) return; setBusy(true); void begin(choice); };
  return createElement(NewRun, {
    name,
    setName,
    start: () => go({ kind: "new", name }),
    load: () => go({ kind: "continue" }),
    hasSave: hasSave(),
    feedback: notice ? createElement("p", { className: "notice", role: "status" }, notice) : null,
  });
}
function showMenu() {
  setPhase("menu");
  soundSettings.place();
  applyStyles("menu");
  document.title = "Hood Hero · BLACKHOUSE";
  menuEl.hidden = false;
  menuRoot = createRoot(menuEl);
  menuRoot.render(createElement(Menu));
  scrollTo(0, 0);
}
function hideMenu() {
  menuRoot?.unmount();
  menuRoot = null;
  menuEl.hidden = true;
}

// ---------------------------------------------------------------- loading screen
const boot = document.querySelector<HTMLElement>("#boot")!;
// The menu's own Reservoir illustration (already in the cache once the menu has shown).
boot.style.setProperty("--boot-art", `url("${import.meta.env.BASE_URL}assets/neighborhoods/reservoir.webp")`);
const stageList = boot.querySelector<HTMLOListElement>(".boot-stages")!;
const bar = boot.querySelector<HTMLElement>(".boot-bar i")!;
const line = boot.querySelector<HTMLElement>(".boot-line")!;
const errorBox = boot.querySelector<HTMLElement>(".boot-error")!;
/** How much of the bar each stage fills. Only the shape is fixed; the fill inside a stage is real work done. */
const WEIGHT: Record<StageId, number> = { code: 8, renderer: 4, campaign: 4, simulation: 6, environment: 60, characters: 12, shaders: 6 };
const mb = (b: number) => `${(b / 1048576).toFixed(1)} MB`;
let current: StageId = "code";
let stageStart = 0, playStart = 0;
let stageTimes: Partial<Record<StageId, number>> = {};
let lastEnv: LoadReport | null = null;
function resetBoot(choice: StartChoice) {
  stageList.replaceChildren(...STAGES.map((s) => {
    const li = document.createElement("li");
    li.dataset.stage = s.id;
    li.dataset.state = "pending";
    li.innerHTML = `<span class="mark" aria-hidden="true"></span><span class="label"></span><span class="detail"></span>`;
    li.querySelector(".label")!.textContent = s.label;
    return li;
  }));
  boot.querySelector(".boot-kicker")!.textContent = choice.kind === "continue" ? "Continuing your story" : choice.kind === "new" ? "A new life in Stixx City" : "Test campaign · not saved";
  errorBox.hidden = true;
  bar.style.width = "0%";
  line.textContent = "";
  current = "code";
  stageTimes = {};
  lastEnv = null;
  playStart = stageStart = performance.now();
}
function onReport(r: LoadReport) {
  if (r.stage !== current) {
    stageTimes[current] = Math.round(performance.now() - stageStart);
    stageStart = performance.now();
    current = r.stage;
  }
  const idx = STAGES.findIndex((s) => s.id === r.stage);
  for (const [i, li] of [...stageList.children].entries()) (li as HTMLElement).dataset.state = i < idx ? "done" : i === idx ? "active" : "pending";
  const li = stageList.children[idx] as HTMLElement;
  const parts: string[] = [];
  if (r.detail) parts.push(r.detail);
  if (r.total) parts.push(`${r.done ?? 0} / ${r.total}`);
  if (r.bytes) parts.push(mb(r.bytes));
  li.querySelector(".detail")!.textContent = parts.join(" · ");
  if (r.stage === "environment") lastEnv = r;
  const before = STAGES.slice(0, idx).reduce((n, s) => n + WEIGHT[s.id], 0);
  const within = r.total ? (r.done ?? 0) / r.total : 0;
  bar.style.width = `${Math.min(100, before + WEIGHT[r.stage] * within)}%`;
  line.textContent = `${STAGES[idx].label}${parts.length ? " · " + parts.join(" · ") : "…"}`;
}

async function begin(choice: StartChoice) {
  if (phase === "loading" || phase === "playing") return; // one city at a time
  setPhase("loading");
  lastChoice = choice;
  notice = null;
  hideMenu();
  applyStyles("game");
  document.title = "Hood Hero · Stixx City";
  resetBoot(choice);
  boot.hidden = false;
  try {
    sound = createSound(soundSettings.levels, soundSettings.sync);
    if (choice.kind !== "sandbox") sound.unlock(); // still inside the menu tap
    onReport({ stage: "code" });
    cityModule ??= await import("./city");
    (window as unknown as { __app: typeof app }).__app.stats = cityModule.cityStats;
    city = await cityModule.startCity({ choice, sound, onMenu: backToMenu }, onReport);
    soundSettings.place();
    stageTimes[current] = Math.round(performance.now() - stageStart);
    metrics.plays.push({
      choice: choice.kind, totalMs: Math.round(performance.now() - playStart), stages: stageTimes,
      envFiles: lastEnv?.total, envBytes: lastEnv?.bytes,
    });
    bar.style.width = "100%";
    boot.hidden = true;
    setPhase("playing");
  } catch (e) {
    sound?.dispose();
    sound = null;
    city = null;
    showError(e);
  }
}

function showError(e: unknown) {
  setPhase("error");
  console.error("Couldn't start the city", e);
  const msg = e instanceof Error ? e.message : String(e);
  errorBox.querySelector(".msg")!.textContent = msg;
  const files = e instanceof LoadError ? e.files : [];
  const list = errorBox.querySelector<HTMLElement>(".files")!;
  list.hidden = !files.length;
  list.textContent = files.length ? `Missing: ${files.slice(0, 3).join(", ")}${files.length > 3 ? ` and ${files.length - 3} more` : ""}` : "";
  // A failed download can succeed on another try; a missing or unreadable save can't.
  errorBox.querySelector<HTMLButtonElement>(".retry")!.hidden = lastChoice?.kind === "continue" && !(e instanceof LoadError);
  errorBox.hidden = false;
  errorBox.querySelector<HTMLButtonElement>(".retry:not([hidden]), .tomenu")?.focus();
}
errorBox.querySelector(".retry")!.addEventListener("click", () => { if (phase === "error" && lastChoice) void begin(lastChoice); });
errorBox.querySelector(".tomenu")!.addEventListener("click", () => {
  if (phase !== "error") return;
  boot.hidden = true;
  notice = lastChoice?.kind === "continue" ? errorBox.querySelector(".msg")!.textContent : null;
  showMenu();
});

function backToMenu() {
  if (phase !== "playing" || !city) return;
  city.save();
  city.dispose();
  sound?.dispose();
  sound = null;
  city = null;
  showMenu();
}

const app = {
  get phase() { return phase; },
  metrics,
  stats: null as CityModule["cityStats"] | null,
  begin,
  backToMenu,
};
(window as unknown as { __app: typeof app }).__app = app;

boot.hidden = true;
if (devStart) void begin({ kind: "sandbox" });
else showMenu();
