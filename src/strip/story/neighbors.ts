// Stopping to talk to somebody on the street who isn't in the simulation yet (living.ts BYSTANDERS): they turn to
// you and say something, a different thing each time. Presentation only; what they say is in neighborLines.ts.
import { officerName } from "../../systems/PoliceState";
import { BYSTANDERS } from "../living";
import { NEIGHBOR_LINES, neighborNews } from "./neighborLines";
import { away, dist, turned } from "./route";
import { speech, type SceneHost } from "./scene";

const TALK = 1.9, LEAVE = 5;

export function mountNeighbors({ session, living, walk }: SceneHost) {
  const { say, dispose: hush } = speech({});
  const turns: Record<string, number> = {}, told: Record<string, string> = {};
  let facing: { id: string; x: number; z: number; home: number; heading: number } | null = null;
  const me = () => walk.api.player();
  const outside = (id: string) => (session.state.characters[id]?.status ?? "active") === "active" && !living.sim.getNpc(id);

  function next(id: string) {
    const news = neighborNews(session.state, id);
    if (news && told[id] !== news) { told[id] = news; return news; }
    const lines = NEIGHBOR_LINES[id];
    return lines[(turns[id] = (turns[id] ?? -1) + 1) % lines.length];
  }
  function talkTo(b: (typeof BYSTANDERS)[number]) {
    if (facing && facing.id !== b.id) living.stage(facing.id, null);
    if (facing?.id !== b.id) facing = { id: b.id, x: b.x, z: b.z, home: b.facing, heading: b.facing };
    say(b.name, next(b.id));
  }
  walk.api.setTask("neighbors", {
    last: true,
    prompt() {
      const p = me();
      let who: { name: string; talk: () => void } | null = null, near = TALK;
      for (const b of BYSTANDERS) {
        const d = dist(p, b);
        if (d < near && NEIGHBOR_LINES[b.id] && outside(b.id)) { who = { name: b.name, talk: () => talkTo(b) }; near = d; }
      }
      // An officer on the beat answers without breaking stride; one on a call doesn't answer.
      for (const o of living.officers()) {
        const d = dist(p, o);
        if (d < near && NEIGHBOR_LINES[o.appearance]) { const name = officerName(o); who = { name, talk: () => say(name, next(o.appearance)) }; near = d; }
      }
      // Anyone the game has more for comes first, and so does a door you are closer to.
      if (!who || living.peopleNear(p.x, p.z, TALK).length || p.nearby.some((a) => a.kind !== "npc" && dist(p, a) < near)) return null;
      const b = who;
      return { text: `Talk · ${b.name}`, act: b.talk };
    },
    hands: () => null,
  });

  return {
    update(dt: number) {
      if (!facing) return;
      const p = me(), leaving = dist(p, facing) > LEAVE;
      facing.heading = turned(facing.heading, leaving ? facing.home : away(facing, p), dt * 5);
      const back = Math.abs(Math.sin((facing.heading - facing.home) / 2)) < 0.01;
      if ((leaving && back) || !outside(facing.id)) { living.stage(facing.id, null); facing = null; return; }
      living.stage(facing.id, { x: facing.x, z: facing.z, heading: facing.heading, speed: 0 });
    },
    dispose() { walk.api.setTask("neighbors", null); if (facing) living.stage(facing.id, null); hush(); },
  };
}
