// How long somebody the player isn't done with keeps a place on the screen. Walking off from it is an answer too: what
// is left of a fight must never be in the way of what the player went on to do.
/** Metres: past this it is behind you. Within it of who the story sent you to, only somebody right here still counts. */
export const BEHIND_YOU = 45, ON_STORY = 12;
/** Seconds that far off before it is over. */
export const WALKED_OFF = 20;

/** `gap`: metres to them. `owes`: they ran off with something of yours, which you can chase as far as you like. */
export function unfinished(gap: number, owes: boolean, onStory: boolean): { tag: boolean; call: boolean } {
  const here = gap <= (onStory ? ON_STORY : BEHIND_YOU);
  return { tag: here || (owes && !onStory), call: here };
}
/** How long they have been behind you, a frame on. */
export const behindFor = (was: number, gap: number, owes: boolean, dt: number) => (owes || gap <= BEHIND_YOU ? 0 : was + dt);
