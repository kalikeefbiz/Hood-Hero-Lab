// How sharply the city is drawn (Claude). A phone that can't keep up is given fewer pixels, a step at a time, and
// gets them back when it can. A step that didn't make the picture smoother is taken back: then pixels are not what
// is holding the phone up (Low Power Mode draws 30 frames whatever there is to do).

/** Parts of full sharpness, best first. */
export const STEPS = [1, 0.875, 0.75] as const;
/** Seconds each judgement looks at; the first moments after a change are not counted. */
const LOOK = 3, SETTLE = 0.6;
const SLOW = 1 / 45, SMOOTH = 1 / 57;
/** A step has to make frames this much shorter to be worth it. */
const WORTH = 1.06;
/** Seconds before trying again after a step that didn't help, and of smooth running before going back up. */
const REST = 60, CALM = 15;

export function createSharpness(full: number, apply: (ratio: number) => void) {
  let step = 0, time = 0, frames = 0, settle = SETTLE, rest = 0, calm = 0, patience = CALM;
  let before: number | null = null;
  const go = (to: number) => {
    step = to; settle = SETTLE; time = frames = calm = 0;
    apply(Math.max(1, full * STEPS[step]));
  };
  return {
    get ratio() { return Math.max(1, full * STEPS[step]); },
    /** `seconds`: how long the last frame really took. */
    frame(seconds: number) {
      if (full <= 1 || seconds > 0.25) return; // a pause or a loading hitch says nothing about drawing
      if (settle > 0) { settle -= seconds; return; }
      time += seconds; frames++;
      if (time < LOOK) return;
      const average = time / frames;
      time = frames = 0;
      rest -= LOOK;
      if (before !== null) {
        const helped = before / average > WORTH;
        before = null;
        if (!helped) { rest = REST; go(step - 1); return; }
      }
      if (average > SLOW) {
        calm = 0;
        if (rest <= 0 && step < STEPS.length - 1) { before = average; go(step + 1); }
      } else if (average < SMOOTH && step > 0) {
        calm += LOOK;
        // Each time it goes back up it waits twice as long, so a phone on the edge doesn't keep switching.
        if (calm >= patience) { patience = Math.min(240, patience * 2); go(step - 1); }
      } else calm = 0;
    },
  };
}
