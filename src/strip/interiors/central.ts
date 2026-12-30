import type { GameState } from "../../core/GameState";
import type { PlayerView } from "../player/controller";

// Central is part of the streamed Downtown mesh. Its ground-floor solids come
// from art/streets/central.py, just like the rest of the block.
export const inCentral = (x: number, z: number) =>
  x >= 116 &&
  x <= 142 &&
  z <= 41 &&
  (z >= 21 || (z >= 20.2 && x >= 126 && x <= 132));

export const booking = { x: 120, z: 30.75, heading: 0 };
export const cells = [126, 130, 122, 118].map((x) => ({
  x,
  z: 38.6,
  heading: Math.PI,
}));
export const motorPool = { x: 120, z: 18.4 };

export interface StationPost extends PlayerView {
  speed: number;
  motion: "idle" | "walk";
  key: string;
  look: string;
  radio?: boolean;
}

/** Only people currently held. Reserve the camera cell for the protagonist.
 * No synthetic arrests, extra dispatch units or changes to the public roster. */
export function cellAssignments(s: GameState) {
  const occupants = new Set<string>();
  for (const record of s.street.custody)
    if (record.status === "held" && record.character !== s.playerId)
      occupants.add(record.character);
  return [...occupants]
    .slice(0, cells.length - 1)
    .map((id, i) => ({ id, ...cells[i + 1] }));
}

/** Anonymous desk shifts use the same wardrobe and animation budget as the
 * street. They are scenery, never eligible to take a call or make an arrest. */
export function stationPosts(
  s: GameState,
  x: number,
  z: number,
  t: number,
): StationPost[] {
  if (x < 111 || x > 147 || z < 14 || z > 44) return [];
  const posts: StationPost[] = [];
  function post(
    key: string,
    look: string,
    px: number,
    pz: number,
    heading: number,
    street?: PlayerView["street"],
  ) {
    const p: StationPost = {
      key: "central:" + key,
      look,
      x: px,
      z: pz,
      heading,
      speed: 0,
      motion: "idle",
      nearby: [],
      street,
    };
    posts.push(p);
    return p;
  }
  post("records", "police-patrol-4", 126, 26.91, Math.PI, { browse: true });
  post("dispatch", "police-patrol-2", 132, 26.91, Math.PI).radio = t % 13 < 3;
  if (z < 20) return posts;
  post("booking", "police-patrol", 120, 32.89, Math.PI, {
    does: { kind: "talk", speaks: t % 8 < 4 },
  });
  if (x < 127)
    post("chief", "police-detective", 119, 26.1, Math.PI, {
      seat: 0.55,
      does: { kind: "phone" },
    });
  if (z > 26) {
    // The clear aisle between the bars and booking, pausing at each end.
    const cycle = t % 22,
      returning = cycle >= 11,
      leg = cycle % 11;
    const guard = post(
      "guard",
      "police-tactical",
      returning ? 131 - Math.min(leg, 8) : 123 + Math.min(leg, 8),
      34.6,
      leg >= 8 ? 0 : returning ? -Math.PI / 2 : Math.PI / 2,
    );
    if (leg < 8) {
      guard.speed = 1;
      guard.motion = "walk";
    } else guard.radio = leg < 10;
    for (const { id, x: cx, z: cz, heading } of cellAssignments(s))
      post("held:" + id, id, cx, cz, heading);
  }
  return posts;
}
