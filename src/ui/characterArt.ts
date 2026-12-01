import type { GameState } from "../core/GameState";
export type Expression =
  | "neutral"
  | "concerned"
  | "confident"
  | "proposing"
  | "strategizing"
  | "skeptical"
  | "confident-closeup"
  | "pleased"
  | "upset";
export interface Illustration {
  path: string;
  alt: string;
  width: number;
  height: number;
}
const mega = (
  name: string,
  alt: string,
  width: number,
  height = 1280,
): Illustration => ({
  path: `assets/characters/mega/${name}.webp`,
  alt,
  width,
  height,
});
const quanny = (
  name: string,
  alt: string,
  width: number,
  height = 581,
): Illustration => ({
  path: `assets/characters/quanny/quanny-${name}.webp`,
  alt,
  width,
  height,
});
const flacco = (name: string, alt: string): Illustration => ({
  path: `assets/characters/flacco/flacco-${name}.webp`,
  alt,
  width: 379,
  height: 506,
});
// Explicit canonical mapping: manifest baby-canon is the simulation's stable babycanon ID.
export const CHARACTER_ART = {
  quanny: {
    neutral: quanny("neutral", "Quanny, neutral", 370),
    proposing: quanny("talking", "Quanny, talking and explaining", 374),
    concerned: quanny("disappointed", "Quanny, disappointed", 372),
    confident: quanny("pleased", "Quanny, confident and pleased", 374, 580),
    strategizing: quanny(
      "thinking",
      "Quanny, thinking and calculating",
      371,
      580,
    ),
  },
  flacco: {
    neutral: flacco("neutral", "Flacco, neutral"),
    proposing: flacco("talking", "Flacco, talking with his hand out"),
    confident: flacco("pleased", "Flacco, smirking and pleased"),
    strategizing: flacco("thinking", "Flacco, hand on his chin, thinking"),
    concerned: flacco("disappointed", "Flacco, looking down, disappointed"),
    skeptical: flacco("sideeye", "Flacco, giving a skeptical side-eye"),
  },
  mega: {
    "confident-closeup": mega(
      "mega-confident",
      "Cuzzo, confident close-up",
      198,
      301,
    ),
    pleased: mega("mega-pleased", "Cuzzo, smiling", 191, 307),
    upset: mega("mega-upset", "Cuzzo, upset", 198, 307),
    concerned: mega(
      "mega-concerned-no-chain",
      "Cuzzo, concerned, without his chain",
      853,
    ),
    missing: mega(
      "mega-confident-no-chain",
      "Cuzzo, confident, without his chain",
      960,
    ),
    confident: mega(
      "mega-confident-with-chain",
      "Cuzzo, confident, wearing his returned chain",
      960,
    ),
    proposing: mega(
      "mega-proposing-with-chain",
      "Cuzzo proposing an idea, wearing his chain",
      1024,
    ),
    strategizing: mega(
      "mega-strategizing-with-chain",
      "Cuzzo strategizing, wearing his chain",
      1169,
    ),
  },
  babycanon: {
    path: "assets/characters/angels/baby-canon-portrait.webp",
    alt: "Baby Canon in a black hoodie and yellow face covering",
    width: 720,
    height: 1280,
  },
  joker: {
    path: "assets/characters/angels/joker-portrait.webp",
    alt: "Joker in a white tank top with yellow accessories",
    width: 720,
    height: 1280,
  },
  dizzy: {
    path: "assets/characters/angels/dizzy-portrait.webp",
    alt: "Dizzy in a yellow windbreaker",
    width: 720,
    height: 1280,
  },
} satisfies Record<string, Illustration | Record<string, Illustration>>;
export const CHAIN_EVIDENCE: Illustration = {
  path: "assets/incidents/the-chains/mega-stolen-chain-evidence.webp",
  alt: "Cuzzo’s diamond pendant",
  width: 1280,
  height: 961,
};
export const ANGELS_TRIO: Illustration = {
  path: "assets/characters/angels/gabriels-angels-trio.webp",
  alt: "Baby Canon, Joker, and Dizzy, from left to right",
  width: 1280,
  height: 853,
};
export const defaultExpression = (id: string): Expression =>
  id === "mega" ? "confident" : "neutral";
export const artURL = (path: string, base = import.meta.env.BASE_URL) =>
  `${base.replace(/\/$/, "")}/${path.replace(/^\//, "")}`;
export function characterArt(
  s: GameState,
  id: string,
  expression: Expression = defaultExpression(id),
): Illustration | null {
  const pose =
    expression === "skeptical" && id !== "flacco" ? "concerned" : expression;
  if (id === "mega") {
    const possession = s.properties.chains?.possession;
    const hasChain =
      possession?.kind === "character" && possession.id === "mega";
    // The alternate portraits include the chain too.
    if (!hasChain)
      return pose === "concerned" || pose === "upset"
        ? CHARACTER_ART.mega.concerned
        : CHARACTER_ART.mega.missing;
    if (pose === "concerned") return CHARACTER_ART.mega.confident;
    const poses: Partial<Record<Expression, Illustration>> = CHARACTER_ART.mega;
    return poses[pose] ?? CHARACTER_ART.mega.confident;
  }
  if (id === "quanny" || id === "flacco") {
    const poses: Partial<Record<Expression, Illustration>> = CHARACTER_ART[id];
    return poses[pose] ?? CHARACTER_ART[id].neutral;
  }
  if (id === "babycanon" || id === "joker" || id === "dizzy")
    return CHARACTER_ART[id];
  return null;
}
