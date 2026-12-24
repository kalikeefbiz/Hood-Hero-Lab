// strip.html?sandbox&phonetest: finds out what a real phone spends its time on (Claude). It draws the same street in
// a few different ways for some seconds each, then shows one card to read out or screenshot. Nothing is sent anywhere.
export interface PhoneTestHost {
  setSharpness(ratio: number): void;
  setShadows(on: boolean): void;
  setNight(on: boolean): void;
  gpu: string;
  /** False while streets are still arriving, which would spoil the first readings. */
  ready(): boolean;
  signal: AbortSignal;
}
const SETTLE = 1.5, LOOK = 5;

export function startPhoneTest(host: PhoneTestHost) {
  const full = Math.min(window.devicePixelRatio || 1, 2);
  const steps: { name: string; set: () => void }[] = [
    { name: "A · Normal", set: () => {} },
    { name: "B · Less sharp (1.5)", set: () => host.setSharpness(1.5) },
    { name: "C · Least sharp (1)", set: () => host.setSharpness(1) },
    { name: "D · Shadows frozen", set: () => host.setShadows(false) },
    { name: "E · Night", set: () => host.setNight(true) },
    { name: "F · Normal again", set: () => {} },
  ];
  const reset = () => { host.setSharpness(full); host.setShadows(true); host.setNight(false); };
  const card = document.createElement("section");
  card.id = "phonetest";
  card.setAttribute("aria-live", "polite");
  document.body.append(card);
  host.signal.addEventListener("abort", () => card.remove());

  let waiting = true, at = 0, clock = 0, frames = 0, work = 0, slowest = 0, done = false;
  const results: string[][] = [];
  const say = () => { card.textContent = `Speed test ${at + 1} of ${steps.length}. Leave the phone alone for ${Math.ceil((steps.length - at) * (SETTLE + LOOK))} seconds.`; };
  const begin = () => { reset(); steps[at].set(); clock = frames = work = slowest = 0; say(); };
  const finish = () => {
    done = true;
    reset();
    const table = document.createElement("table"), head = document.createElement("h2"), foot = document.createElement("p");
    head.textContent = "Speed test done. Screenshot this card.";
    for (const [i, row] of [["", "fps", "slowest", "work"], ...results].entries()) {
      const tr = table.insertRow();
      for (const text of row) tr.appendChild(Object.assign(document.createElement(i ? "td" : "th"), { textContent: text }));
    }
    const ios = /OS (\d+[_\d]*) like Mac/.exec(navigator.userAgent)?.[1].replace(/_/g, ".");
    foot.textContent = `${host.gpu} · ${ios ? `iOS ${ios} · ` : ""}${screen.width}×${screen.height} at ${window.devicePixelRatio}x`;
    const close = Object.assign(document.createElement("button"), { type: "button", textContent: "Close" });
    close.onclick = () => card.remove();
    card.replaceChildren(head, table, foot, close);
  };
  card.textContent = "Speed test: loading the streets around you first.";
  return {
    get done() { return done; },
    results,
    /** `seconds`: how long the last frame really took; `busy`: how much of it our own code worked. */
    frame(seconds: number, busy: number) {
      if (done) return;
      if (waiting) { if (host.ready()) { waiting = false; begin(); } return; }
      clock += seconds;
      if (clock < SETTLE) return;
      frames++; work += busy; slowest = Math.max(slowest, seconds);
      if (clock < SETTLE + LOOK) return;
      results.push([steps[at].name, (frames / (clock - SETTLE)).toFixed(1), `${Math.round(slowest * 1000)} ms`, `${((work / frames) * 1000).toFixed(1)} ms`]);
      if (++at < steps.length) begin(); else finish();
    },
  };
}
