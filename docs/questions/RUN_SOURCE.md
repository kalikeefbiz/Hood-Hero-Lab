# Where should the MC's run come from? (for Vesper / the owner)

**Decision needed:** a replacement source for the MC's run loop. The locomotion test (`docs/research/LOCOMOTION_QUALITY_TEST.md`) shows the current run cannot be fixed by clean-up. Meshy's text-to-motion jog skates in its own file (0.9 m/s), and its stride suits about 2.5 m/s, while the game runs at 4.2 m/s.

**Options:**

1. **Moveset Free (Blender extension, procedural).** Free. It needs this environment's network to allow extensions.blender.org, and the licence of what it generates needs checking. Procedural motion is consistent but not automatically realistic.
2. **CC0 mocap clip, retargeted with our existing pass.** For example Quaternius's Universal Animation Library, or another CC0 run. It needs network access to the asset site. CC0 fits the repo's licence rule.
3. **A new Meshy text-to-motion run, re-prompted and judged by the new metrics** (stance slide under 0.15 m/s, feet reaching the floor) before it is built. It costs credits, and the same skating risk applies.
4. **Slow the game's run to the clip** (about 3 m/s, so the clip plays at 1.2×). No new asset, but the run feels slower: a gameplay-feel decision.

**Recommended default:** option 2, with option 1 as the comparison candidate once the network allows it. Until then nothing changes: the MC keeps its current run, the runtime blend fix stays, and the walk plant pass waits for the owner to watch the A/B page.

**Also asked:** should the walk plant pass (B) replace the shipped walk now? It's reversible. Recommended: yes, after the owner has watched the A/B page.
