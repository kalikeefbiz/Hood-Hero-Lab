/** `use`: eaten, smoked or drunk from the bag, and the relief comes then. The rest relieve when bought. */
export const ITEMS = {
  necessities: {
    name: "Groceries & necessities",
    price: 16,
    relief: 9,
    use: "Eat",
    description: "A stocked cupboard and a little breathing room.",
  },
  smokes: {
    name: "Smokes",
    price: 12,
    relief: 5,
    use: "Smoke",
    description: "A quick break.",
  },
  booze: {
    name: "Booze",
    price: 18,
    relief: 7,
    use: "Drink",
    description: "Unwind for the evening.",
  },
  music: {
    name: "Pocket music player",
    price: 65,
    relief: 16,
    description: "Your own soundtrack, wherever you go.",
  },
  clothing: {
    name: "Fresh clothes",
    price: 48,
    relief: 8,
    description: "Look sharp, feel put together.",
  },
} as const;
export type ItemId = keyof typeof ITEMS;
