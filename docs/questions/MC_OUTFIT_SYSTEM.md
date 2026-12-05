# MC outfit: one fixed look, or wardrobe on the new model?

**For:** owner, or Vesper on the owner's behalf. **From:** Claude, 2026-12-05.

## Context

The new playable MC (built from the approved A-pose) is one complete character: body, hair, hoodie, tee, denim, sneakers, chain and earrings are a single mesh. Gameplay already has a wardrobe (`src/systems/Wardrobe.ts`: equipped items, a starter outfit). The earlier Round 5 prototype drew that wardrobe by fitting separate garments onto a headless body. The new MC does not draw it.

## Decision needed

Should the MC's clothes change with gameplay's wardrobe?

## Options

1. **One fixed look for now (recommended default).** The MC always wears the approved outfit. The wardrobe stays as game data (inventory, prices, stats) but is not drawn on the avatar. No extra art cost.
2. **Re-make the MC as a modular body.** Separate the head and hair, a base body, and each garment, and fit wardrobe items to this body the way Round 5 worked. That means a new body, a refit of every wardrobe item, and re-running `check-character`: a large art task.
3. **Swap whole outfits.** Generate a few complete variants of the MC (same face and hair, different clothes) and pick one from the equipped outfit. It's cheaper than option 2 but coarse: outfits change, not single items.

## What happens meanwhile

Claude continues on option 1: it's safe and reversible, and Round 5 stays available with `strip.html?avatar=round5` for the wardrobe work.
