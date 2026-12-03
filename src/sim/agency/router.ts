import type {
  BehavioralProfile,
  ControllerKind,
  NpcBehaviorController,
} from "./types";

/**
 * Authoritative Classification Router.
 *
 * Strictly consumes Codex's authoritative `classification` (`"hero" | "steward" | "ordinary"`)
 * to determine which behavioral controller governs each character:
 * - `"hero"` -> `HeroNpcController`
 * - `"steward"` -> `OrdinaryNpcController` (with occupational stewardship policies; no third controller)
 * - `"ordinary"` or `"unclassified"` -> `OrdinaryNpcController`
 *
 * Never infers classification from faction rank, occupation, visual assets,
 * Set membership, or player relationship. Guarantees exactly one controller
 * governs any character at any point in time.
 */
export class ClassificationRouter {
  readonly ordinaryController: NpcBehaviorController;
  readonly heroController: NpcBehaviorController;

  constructor(
    ordinaryController: NpcBehaviorController,
    heroController: NpcBehaviorController,
  ) {
    this.ordinaryController = ordinaryController;
    this.heroController = heroController;
  }

  controllerKindFor(
    profile: Pick<BehavioralProfile, "classification">,
  ): ControllerKind {
    return profile.classification === "hero" ? "hero" : "ordinary";
  }

  controllerFor(
    profile: Pick<BehavioralProfile, "classification">,
  ): NpcBehaviorController {
    return profile.classification === "hero"
      ? this.heroController
      : this.ordinaryController;
  }
}
