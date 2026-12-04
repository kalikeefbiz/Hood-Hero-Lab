// Where the city's panels, sheets and prompts are mounted: the #game container, which is emptied
// when you leave for the main menu, so nothing a session created outlives it.
export const uiRoot = (): HTMLElement => document.querySelector<HTMLElement>("#game") ?? document.body;
