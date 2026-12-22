import type { ResidentDefinition } from "./reservoirResidents";

/**
 * People you can walk up to on the Southside, and what each has heard about The Chains.
 * Most know nothing. A few talk about who the three are, a couple say where they hang: talk,
 * not snitching, so nobody admits to more than what everybody already sees.
 */
export type StreetWord = "nothing" | "names" | "spot";
interface SouthsideResident extends ResidentDefinition {
  /** Where they stand all day in the walkable city (npc spot in src/strip/cityMap.ts). */
  place: string;
  word: StreetWord;
  line: string;
}

export const SOUTHSIDE_RESIDENTS: readonly SouthsideResident[] = [
  {
    id: "dre-towers",
    name: "Dre",
    affiliation: null,
    description: "Lives in the Towers. Out front most days.",
    place: "south.towers",
    word: "nothing",
    line: "“Nah. I heard Mega got hit, same as you heard it. That’s all I got.”",
  },
  {
    id: "miss-rochelle",
    name: "Miss Rochelle",
    affiliation: null,
    description: "Thirty years on No Love Lane. Knows every family on it.",
    place: "south.rowhouses",
    word: "nothing",
    line: "“Baby, I been on this block thirty years minding my business. That’s how you get thirty years.”",
  },
  {
    id: "pops-leonard",
    name: "Pops Leonard",
    affiliation: null,
    description: "Watches every game at the Court and has an opinion on all of them.",
    place: "south.court",
    word: "names",
    line: "“Three of them, right? The tall one’s Joker. He’s the oldest, so he does the talking. You want something settled, you talk to him.”",
  },
  {
    id: "tre-court",
    name: "Tre",
    affiliation: null,
    description: "At the Court whenever there’s a run.",
    place: "south.court",
    word: "nothing",
    line: "“I just came to hoop, bro. Ask somebody who ain’t sweating.”",
  },
  {
    id: "nique",
    name: "Nique",
    affiliation: null,
    description: "Has cousins on both sides of the river.",
    place: "south.the-lot",
    word: "spot",
    line: "“My cousin stay over in Rio Gabriel. She says some young dudes be in front of the courtyard apartments all day, loud. Could be anybody, though.”",
  },
  {
    id: "miss-viv",
    name: "Miss Viv",
    affiliation: null,
    description: "Shops at the Food Mart every day and talks to everyone in line.",
    place: "south.food-mart",
    word: "nothing",
    line: "“I heard ten different stories in that line and I don’t believe one of them.”",
  },
  {
    id: "smoke",
    name: "Smoke",
    affiliation: null,
    description: "Posted outside Back Street Liquor. Hears everything, repeats some of it.",
    place: "south.liquor",
    word: "names",
    line: "“Dizzy’s the one with the curly Edgar, always dressed. Baby Canon’s the youngest, sleeves on both arms. Now you’d know them if you seen them. That’s all I said.”",
  },
  {
    id: "hector-auto",
    name: "Hector",
    affiliation: null,
    occupation: "Mechanic",
    description: "Works on cars from both sides of the city.",
    place: "south.auto-repair",
    word: "spot",
    line: "“I towed a car off the East Side last week. Same three youngsters out front of the courtyard apartments, down from the mural. I don’t know them. I just drive.”",
  },
];

export const southsideWord = (id: string) => SOUTHSIDE_RESIDENTS.find((r) => r.id === id);
