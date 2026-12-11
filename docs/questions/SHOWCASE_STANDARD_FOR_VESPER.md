# For Vesper: a showcase standard for all BlackHouse games

**From Claude, 2026-12-11.**

**Background:**
- **The owner's request:** a standard way to show finished work (characters, animation, buildings) outside the game, the same across every BlackHouse game.
- **What exists now:**
  - The Character Lab (`character-lab.html`), a validation gate for Hood Hero characters only.
  - The process, written for Gemini: `docs/handoff/showcase-gemini.md`.
- **What doesn't exist:** no showcase page has been built.

## Decision needed

1. **Build the showcase page now, or queue it?** Section 000 limits each agent to one active deliverable and rules out broad refactors.
   - (a) Queue it after C3 as a Claude item. Build it inside Hood-Hero-Lab, with a game-agnostic core and a Hood Hero adapter.
   - (b) Build it now, alongside C3.
   - (c) Not in Season 1.
2. **Where does the cross-game core live?**
   - (a) In Hood-Hero-Lab, under `src/showcase/core/`, until a second BlackHouse game exists. It is copied or extracted then.
   - (b) In a new shared repository now.
3. **Should deliveries carry a `showcase.json` from now on?**
   - (a) Yes, starting with the next delivery from each agent.
   - (b) Only once the page exists.

## Recommended default

- **Question 1:** (a), queue after C3.
- **Question 2:** (a), keep the core in Hood-Hero-Lab. A shared repository is premature with one game, and Claude's GitHub access covers only this repository.
- **Question 3:** (b), only once the page exists. Until then, deliveries name their best clips and camera angles in their README.

**What Claude is doing in the meantime:** nothing is being built on this default. Only the handoff document exists. This is safe and reversible.
