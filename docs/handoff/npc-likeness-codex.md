# Codex: Justice and the Blocc Boys (Mookie, Lil Deuce, Quanny) on the likeness pipeline

**Written 2026-12-09 by Claude, on the owner's instruction.** This file holds your work only. Gemini builds three other characters at the same time (`docs/handoff/npc-likeness-gemini.md`); the two of you share garments, as set out below.

**Why this matters:** the owner wants Codex and Gemini producing the NPC cast now. Claude built the method on the MC, and it is written down so you can run it without Claude. Your job is to build three characters that the owner can play in the city. This lifts the pause on Codex asset work recorded in AGENTS.md 000 and `docs/handoff/npc-bodies-codex.md`, for these three characters.

## Read first, in this order

1. `docs/character-foundation/CHARACTER_LIKENESS_PROCESS.md`, the process. Read it whole. It covers:
   - the target look: the character's reference, at the likeness MC's quality;
   - the rules: keep the route, fix defects in the step that causes them, never lower a check;
   - the ten stages, each with its command and gate;
   - the `character.json` fields;
   - how to add a garment;
   - the acceptance criteria and the mobile budgets.
2. `AGENTS.md` 000, 00C and 00J.
3. Each character's reference `README.md` (below), before using its folder.

## Reference images (from the owner, verbatim)

Character reference images are in the Hood-Hero-Lab repo (kalikeefbiz/Hood-Hero-Lab) on main, under:
art/reference/characters/<id>/

Each character folder has:
- <id>-front.png, <id>-side.png, <id>-back.png (full body)
- <id>-head-front.png, <id>-head-side.png (head)
- <id>-garments.png (flat images of each garment, where the sheet had one)
- README.md (the character card: age, faction, look, and what NOT to copy)

Folders available now:
- justice (no garments panel)
- dizzy
- baby-canon
- joker
- mookie
- lil-deuce
- quanny-alt (an alternate look only; Quanny's approved in-game model is unchanged)

(Claude's note, 2026-12-09: the owner has since decided Quanny is rebuilt from `quanny-alt` on the canonical body. Codex builds him: see "Fourth" below.)

How to use them:
- They are references only. Build the 3D model to match, and fix anything off. Do not copy the head tilt or camera angle in the head panels.
- Read each README.md before using a folder, because it lists what not to copy.
- Do not copy the sneakers exactly, because they look like real models. Build generic low-tops or high-tops in the same colours.
- Lil Deuce's cap: swap the small logo on the front for our own "BB" mark.
- Status: these are proposals from Vesper, not final approved canon.

Not done yet (do not start these): Pablo and Loco are deferred.

## Your three characters

Build them in this order. The first needs nothing from Gemini.

| Order | Id | Body (`body.id`) | Garments | Notes from the card |
| --- | --- | --- | --- | --- |
| 1 | `justice` (leader of BS) | `body-male-older-average-v1` | **New, yours:** a black distressed leather bomber (red piping, rib cuffs), cargo pants with cuffed hems, a high-top sneaker. **Existing:** `tee-crew-v1` tinted black, `chain-curb-v1` in silver. | Red gothic "BS" on the left chest and large on the back, and a red cross patch on the left sleeve: these are prints. The cargo pants are black with red stitching and ripped knees. The high-tops are generic, in black and red. Neck and forearm tattoos. A silver watch is optional this round. There is no garments panel, so read the garments from the full-body views. The card asks you to check that the face is not a real person's lookalike. |
| 2 | `mookie` (Blocc Boys, hitter) | `body-male-adult-average-v1` | **New, Gemini's:** the pullover hoodie, in black with a blue "Blocc Boys" script print and blue drawcords. **Yours from character 1:** cargo pants in black. **Existing:** `tee-crew-v1` in white, `sneaker-low-v1` tinted blue and white, `chain-curb-v1` in silver (the flat pendant is optional). | Small neck tattoo. The head-front panel is chin-up, so read the face from the side panel too. |
| 3 | `lil-deuce` (Blocc Boys, runner) | `body-male-young-lean-v1` | **New, yours:** a royal-blue fitted cap, a grey zip hoodie, baggy jeans (blue, distressed). **New, Gemini's:** the paisley bandana, tinted blue and hanging from the pocket. **Existing:** `tee-crew-v1` in white, `sneaker-low-v1` tinted blue and white, `chain-curb-v1` in silver. | The cap carries our own "BB" mark on the front instead of the reference's logo (a print). Twists or locs under the cap: set `head.long_hair` if they hang below the neck. |

Use each body at its own height unless the card gives one.

## Fourth: Quanny, rebuilt from the new reference

The owner wants Quanny rebuilt on the canonical body from the new reference (`art/reference/characters/quanny-alt/`) and put into the city with the shared animations, replacing his legacy model.

| Id | Body | Garments | Notes from the card |
| --- | --- | --- | --- |
| `quanny` (the canonical id; the reference folder is `quanny-alt`) | `body-male-young-lean-v1` (age 18) | **New, yours:** plaid boxers showing above the waistband (blue), and a black belt. **Yours from Lil Deuce:** the baggy jeans, tinted faded black. **Gemini's:** the bandana, worn as a headband and hanging from a pocket. **Existing:** `sneaker-low-v1` tinted blue and white, `chain-curb-v1` (thin). | Shirtless, with heavy chest, torso and arm tattoos, including a "Blocc Boys" script on the chest, plus neck tattoos. Long twists, so set `head.long_hair`. The head-front panel is chin-up, so read the face from the side panel too. |

- **No top:** the driver's config check asks for a top. Quanny is shirtless, so fix that step (allow a declared shirtless outfit) rather than inventing a shirt.
- **Delivery:** deliver him to `art/incoming/quanny/` like the others. Claude swaps him in for the legacy model when wiring him into the city.

Build him after your three, or earlier, once Gemini's bandana and tattoo extension are on main.

## Shared work: build it once, for both agents

| You build (both agents use it) | Gemini builds (both agents use it) |
| --- | --- |
| Cargo pants with cuffed hems (Justice, Mookie and Quanny; Gemini's Baby Canon and Joker) | Pullover hoodie (Mookie; Gemini's Baby Canon) |
| Bomber jacket, high-top sneaker, zip hoodie, baggy jeans, fitted cap | Paisley bandana: over the face, tied at the waist, from a pocket, as a headband (Lil Deuce and Quanny; Gemini's characters) |
| **Prints on garments:** a `character.json` setting that puts a flat graphic on a garment (the BS marks, the Blocc Boys script, the BB cap mark; Gemini's Dizzy skyline tee) | **Tattoos on the skin:** a `character.json` setting that paints flat ink designs onto the body's and head's skin (Justice and Mookie; Gemini's Baby Canon and Joker) |

- **Garments:** add each one to the wardrobe by the process, stage 5. Build it on an approved body, bind it with `wd_extract.py`, add it to `catalog.json`, and prove it on three library bodies.
- **Garment PR first:** put each new garment in its own small PR as soon as it passes; Gemini needs your cargo pants for characters 2 and 3.
- **Extensions:** prints and tattoos are each a pipeline extension built once. They are a new setting and a script step in `art/pipeline/character/`, documented in the process doc in the same PR.
- **Waiting on Gemini:** if a garment you need from Gemini isn't on main yet, build the parts of your character that don't depend on it. If you're blocked, record it in the tracker.

## Meshy credits

- **Approved:** the owner's assignment covers one Meshy multi-image head task per character, four tasks (with Quanny) at about 30 credits each. Meshy's 4 free retries of each task need no approval.
- **Ask first:** any other Meshy task (for example a garment from text-to-3D) needs the owner's approval first, with the exact cost quoted. Scripted garments cost nothing.

## `character.json` notes for these characters

- `"approvedBy": "owner"`: the owner told you to build these from Vesper's proposals on 2026-12-09. Also add `"notes": "Built from Vesper's proposal on the owner's instruction, 2026-12-09; canon not final."`
- **`sourceArt`:** the head panels, the front view and the garments panel you used.

## Branches, PRs and what you may edit

- **Branches:**
  - one branch and one PR per character, `codex/npc-<id>`, from the latest `main`;
  - garment PRs as `codex/wardrobe-<garment>`.
- **What you may edit:**
  - `art/incoming/<id>/`;
  - new garments under `art/wardrobe/` (plus their catalogue entries);
  - fixes and extensions in `art/pipeline/character/` and the process doc.

  Mark the shared changes in the PR. Claude reviews them before merging, because every character depends on them.
- **Never:**
  - `src/**`, `public/assets/**` or `characterAssets.ts`;
  - the approved bodies and library bodies' files.
- **Each PR carries:**
  - the `build_report.json`, and the three.js face and body sheets;
  - the Meshy task id and credits;
  - every defect you fixed, and how (with before and after sheets);
  - anything still wrong, in plain words.

  Say "ready for Claude review". Claude reviews it, wires the character into the city and sends the owner an iPhone preview. A character is not done until the owner has played it. As always, Codex doesn't merge its own PRs.

## Your other work

The owner wants this started now. Bring D1 (Rio Gabriel's gameplay contracts) to a clean stopping point first: open or update its PR with what is done, and note the rest in the tracker. Then start `justice`. Quanny follows your three. Vesper can change the order; follow the tracker if it does.
