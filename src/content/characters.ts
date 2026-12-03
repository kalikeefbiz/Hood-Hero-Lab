import type { Character, FactionId, ZoneId } from "../core/GameState";
export function character(
  id: string,
  name: string,
  home: ZoneId,
  affiliation: FactionId | null,
  description: string,
  overrides: Partial<Character> = {},
): Character {
  return {
    id,
    name,
    home,
    affiliation,
    description,
    status: "active",
    availableDay: 1,
    lastActionDay: 0,
    traits: { loyalty: 60, ambition: 50, risk: 35, lawful: 50 },
    skills: { social: 40, work: 45, recovery: 30 },
    agency: {
      lastAssignmentDay: 0,
      lastOfferDay: 0,
      lastRequestDay: 0,
      unreasonableRequests: 0,
    },
    goals: ["income"],
    wallet: { clean: 80, illicit: 0 },
    relationships: {},
    memories: [],
    known: [],
    connections: [],
    stress: 10,
    notoriety: 0,
    police: 0,
    influence: 5,
    legitimacy: 10,
    neighborhoodStanding: {
      downtown: 0,
      rio: 0,
      south: 0,
      reservoir: 0,
      nawf: 0,
    },
    organizationStanding: {
      angels: 0,
      backstreet: 0,
      blocks: 0,
      blips: 0,
      muds: 0,
    },
    possessions: [],
    recurringLawfulIncome: 0,
    authority: 0,
    rivalThreat: 0,
    ...overrides,
  };
}
export function canonicalCharacters(): Character[] {
  return [
    character(
      "quanny",
      "Quanny",
      "reservoir",
      "blocks",
      "18. A certified Blocc Boys hitter from the Reservoir, Westside. His twin brother is Ty Ty. His own set, Splash Gang, is all Blocc Boys. Hotheaded, calculating, unforgiving, ambitious and about his money. Knows Cuzzo and Panic (Rick/Ricky) by reputation: cordial, not close, not intimidated. Panic is locked up for murder.",
      {
        traits: { loyalty: 90, ambition: 90, risk: 92, lawful: 8 },
        skills: { social: 65, work: 45, recovery: 92 },
        notoriety: 72,
        influence: 55,
        authority: 45,
        wallet: { clean: 80, illicit: 800 },
        organizationStanding: {
          angels: 0,
          backstreet: 0,
          blocks: 70,
          blips: 0,
          muds: 0,
        },
        neighborhoodStanding: {
          downtown: 0,
          rio: 0,
          south: 0,
          reservoir: 65,
          nawf: 0,
        },
        goals: ["income", "status", "loyalty"],
      },
    ),
    character(
      "mr-lewis",
      "Mr. Lewis",
      "reservoir",
      null,
      "Respected lifelong Westside resident. Owns Lil Jay's Market, purchased after its previous owners left Stixx City.",
      {
        traits: { loyalty: 80, ambition: 40, risk: 15, lawful: 90 },
        influence: 50,
        goals: ["stability", "income"],
      },
    ),
    character(
      "loco",
      "Cristian Santiago",
      "rio",
      "angels",
      "The Angels’ leader. He’s locked up, but his word still carries.",
      {
        alias: "Loco",
        status: "arrested",
        influence: 90,
        authority: 95,
        goals: ["loyalty", "stability"],
      },
    ),
    character(
      "pablo",
      "Pablo",
      "rio",
      "angels",
      "Runs things for the Angels on the outside. Cold and vindictive; loyalty and respect come first.",
      {
        authority: 80,
        influence: 80,
        traits: { loyalty: 95, ambition: 60, risk: 45, lawful: 15 },
        goals: ["loyalty", "stability"],
      },
    ),
    ...["Dizzy", "Baby Canon", "Joker"].map((name, i) =>
      character(
        ["dizzy", "babycanon", "joker"][i],
        name,
        "rio",
        "angels",
        [
          "19. Fashionable Hispanic man with a curly Edgar haircut. One of the young Angels who took Cuzzo’s chains.",
          "18. Light-skinned Hispanic man with sleeve tattoos. One of the young Angels who took Cuzzo’s chains.",
          "21. Dark-skinned Hispanic man, tall and athletic. One of the young Angels who took Cuzzo’s chains.",
        ][i],
        {
          traits: {
            loyalty: 50 + i * 7,
            ambition: 85 - i * 6,
            risk: 75 - i * 8,
            lawful: 15,
          },
          goals: ["status", "income"],
          skills: { social: 25 + i * 5, work: 30, recovery: 45 + i * 5 },
          notoriety: 20,
        },
      ),
    ),
    character(
      "justice",
      "Justice",
      "south",
      "backstreet",
      "Respected older Back Street leader and former high-level dealer. Moving toward legitimate business through his nightclubs.",
      {
        authority: 90,
        influence: 85,
        legitimacy: 65,
        goals: ["stability", "loyalty"],
        traits: { loyalty: 85, ambition: 45, risk: 25, lawful: 75 },
      },
    ),
    character(
      "mega",
      "Mega",
      "south",
      "backstreet",
      "Your cousin, Cuzzo. A known Southside figure and aspiring musician. His chains got taken while he was out with his girl.",
      {
        alias: "Cuzzo",
        notoriety: 65,
        influence: 55,
        skills: { social: 55, work: 40, recovery: 80 },
        traits: { loyalty: 85, ambition: 50, risk: 70, lawful: 25 },
        goals: ["loyalty", "status"],
      },
    ),
    character(
      "flacco",
      "Flacco",
      "south",
      null,
      "Your best friend since you were kids. Inexperienced but ambitious.",
      {
        skills: { social: 35, work: 30, recovery: 20 },
        goals: ["loyalty", "income"],
        traits: { loyalty: 85, ambition: 45, risk: 35, lawful: 55 },
      },
    ),
  ];
}
// Ordinary residents and membership contacts, never additional major leaders.
export function residents(): Character[] {
  return (
    ["downtown", "rio", "south", "reservoir", "nawf"] as ZoneId[]
  ).flatMap((zone, i) => [
    character(
      `resident-${zone}`,
      ["Alex", "Sam", "Robin", "Drew", "Taylor"][i],
      zone,
      null,
      "Lives around here. Looking for steady work and people they can count on.",
      {
        skills: { social: 45, work: 60, recovery: 15 },
        traits: { loyalty: 65, ambition: 35, risk: 20, lawful: 80 },
      },
    ),
    ...(zone === "nawf" || zone === "rio"
      ? [
          (zone === "rio" ? "angels" : "blips") as FactionId,
          ...(zone === "nawf" ? ["muds" as FactionId] : []),
        ].map((f) =>
          character(
            `contact-${f}`,
            `${f === "angels" ? "Angels street" : f === "blips" ? "Blips" : "Mudgang"} contact`,
            zone,
            f,
            "A regular member. Could vouch for you if you want in.",
            { goals: ["loyalty", "income"] },
          ),
        )
      : []),
  ]);
}
