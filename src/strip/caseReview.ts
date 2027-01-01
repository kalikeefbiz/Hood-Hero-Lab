import type { PreviewSession } from "./previewSession";
import { observeEvents } from "../sim/police";
import type { NavGraphIndex } from "../sim/pathfinding";

/** Sandbox starts one block after a street assault. Supply an incident-time
 * snapshot, not a report, detective, timer or disposition. In the campaign
 * stepPatrol supplies the actual crowd to the very same observation path. */
export function caseReview(session: PreviewSession, graph: NavGraphIndex, witnessed: boolean) {
  if (session.mode !== "sandbox" || !session.state.police) return;
  const scene = { x: -11, z: 2.05 };
  const victim = { id: "street:fixture-victim", kind: "resident" as const, look: 8, woman: false };
  const bystander = { id: "street:fixture-neighbor", x: -9, z: scene.z, heading: -Math.PI / 2 };
  // Both officers start facing away, exactly as in the empty-street control.
  for (const o of session.state.police.officers) {
    if (o.district === "reservoir") o.heading = Math.PI / 2;
  }
  session.streetFight(
    { who: victim, started: true, came: null, end: "bolted", jumped: false, hood: "reservoir" },
    () => 0.9,
  );
  const witnesses = [{ id: victim.id, x: -12, z: scene.z }];
  if (witnessed) witnesses.push(bystander);
  observeEvents(session.state, session.state.police!, graph, scene, witnesses);
  return { x: -29, z: 2.05, heading: Math.PI / 2 };
}
