# Gemini: three Gabriel's Angels NPCs and Quanny's rebuild on the likeness pipeline

**Written 2026-12-09 by Claude, on the owner's instruction.** This file holds your work only. Codex builds three other characters at the same time (`docs/handoff/npc-likeness-codex.md`); the two of you share garments, as set out below.

**Why this matters:** the owner wants Gemini and Codex producing the NPC cast now. Claude built the method on the MC, and it is written down so you can run it without Claude. Your job is to build three characters that the owner can play in the city.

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

(Claude's note, 2026-12-09: the owner has since decided Quanny is rebuilt from `quanny-alt` on the canonical body. Gemini builds him; see `npc-likeness-gemini.md`.)

How to use them:
- They are references only. Build the 3D model to match, and fix anything off. Do not copy the head tilt or camera angle in the head panels.
- Read each README.md before using a folder, because it lists what not to copy.
- Do not copy the sneakers exactly, because they look like real models. Build generic low-tops or high-tops in the same colours.
- Lil Deuce's cap: swap the small logo on the front for our own "BB" mark.
- Status: these are proposals from Vesper, not final approved canon.

Not done yet (do not start these): Pablo and Loco are deferred.

## Your three characters (Gabriel's Angels, faction colour yellow)

Build them in this order. The first needs nothing from Codex.

| Order | Id | Body (`body.id`) | Garments | Notes from the card |
| --- | --- | --- | --- | --- |
| 1 | `dizzy` | `body-male-young-lean-v1` | **New, yours:** a hooded windbreaker (mustard yellow, black side stripes, rib hem). **Existing:** `tee-crew-v1` in white with a skyline print, `jeans-straight-v1` tinted black, `sneaker-low-v1` tinted yellow, black and white, `chain-curb-v1` in gold. | The tee graphic is a flat print with no lettering. Stud earring and facial hair come with the head. |
| 2 | `baby-canon` | `body-male-young-lean-v1` | **New, yours:** a black pullover hoodie, and a yellow paisley bandana worn over the nose and mouth. **New, Codex's:** cargo pants with cuffed hems. **Existing:** `sneaker-low-v1` tinted black. | Hood up in the full-body views, so read the hair from the head panels. Face, neck, hand and forearm tattoos. Rings and bracelets are optional this round. |
| 3 | `joker` | `body-male-young-athletic-v1` | **New, yours:** a white ribbed tank top. **New, Codex's:** cargo pants (tinted khaki). **Yours from character 2:** the bandana, tied at the waist. **Existing:** `sneaker-low-v1` tinted yellow and white, `chain-curb-v1` in gold. | Heavy sleeve tattoos on both arms, and a neck tattoo. The head-front panel is chin-up, so read the face from the side panel too. |

Use each body at its own height unless the card gives one. Read the hair under Baby Canon's hood from his head panels.

## Fourth: Quanny, rebuilt from the new reference

The owner wants Quanny rebuilt on the canonical body from the new reference (`art/reference/characters/quanny-alt/`) and put into the city with the shared animations, replacing his legacy model.

| Id | Body | Garments | Notes from the card |
| --- | --- | --- | --- |
| `quanny` (the canonical id; the reference folder is `quanny-alt`) | `body-male-young-lean-v1` (age 18) | **New, yours:** plaid boxers showing above the waistband (blue), baggy faded black jeans with a black belt (or Codex's baggy jeans tinted black, if they land first). **Yours from Baby Canon:** the bandana, worn as a headband and hanging from a pocket. **Existing:** `sneaker-low-v1` tinted blue and white, `chain-curb-v1` (thin). | Shirtless, with heavy chest, torso and arm tattoos, including a "Blocc Boys" script on the chest, plus neck tattoos. Long twists, so set `head.long_hair`. The head-front panel is chin-up, so read the face from the side panel too. |

- **No top:** the driver's config check asks for a top. Quanny is shirtless, so fix that step (allow a declared shirtless outfit) rather than inventing a shirt.
- **Delivery:** deliver him to `art/incoming/quanny/` like the others. Claude swaps him in for the legacy model when wiring him into the city.

Build him after your three, or earlier, once the bandana and the tattoo extension exist.

## Shared work: build it once, for both agents

| You build (both agents use it) | Codex builds (both agents use it) |
| --- | --- |
| Pullover hoodie (Baby Canon; Codex's Mookie) | Cargo pants with cuffed hems (Codex's Justice and Mookie; your Baby Canon and Joker) |
| Paisley bandana: worn over the face, tied at the waist, hanging from a pocket (Baby Canon and Joker; Codex's Lil Deuce) | Bomber jacket, high-top sneaker, zip hoodie, baggy jeans, fitted cap (Codex's own) |
| **Tattoos on the skin:** a `character.json` setting that paints flat ink designs onto the body's and head's skin (Baby Canon and Joker; Codex's Justice and Mookie) | **Prints on garments:** a `character.json` setting that puts a flat graphic on a garment (Codex's BS, Blocc Boys and BB marks; your Dizzy's skyline tee) |

- **Garments:** add each one to the wardrobe by the process, stage 5. Build it on an approved body, bind it with `wd_extract.py`, add it to `catalog.json`, and prove it on three library bodies.
- **Garment PR first:** put each new garment in its own small PR as soon as it passes, so the other agent can use it without waiting for your characters.
- **Extensions:** tattoos and prints are each a pipeline extension built once. They are a new setting and a script step in `art/pipeline/character/`, documented in the process doc in the same PR.
- **Waiting on Codex:** if a garment you need from Codex isn't on main yet, build the parts of your character that don't depend on it. If you're blocked, record it in the tracker.

## Meshy credits

- **Approved:** the owner's assignment covers one Meshy multi-image head task per character, four tasks (with Quanny) at about 30 credits each. Meshy's 4 free retries of each task need no approval.
- **Ask first:** any other Meshy task (for example a garment from text-to-3D) needs the owner's approval first, with the exact cost quoted. Scripted garments cost nothing.

## `character.json` notes for these characters

- `"approvedBy": "owner"`: the owner told you to build these from Vesper's proposals on 2026-12-09. Also add `"notes": "Built from Vesper's proposal on the owner's instruction, 2026-12-09; canon not final."`
- **`sourceArt`:** the head panels, the front view and the garments panel you used.

## Branches, PRs and what you may edit

- **Branches:**
  - one branch and one PR per character, `gemini/npc-<id>`, from the latest `main`;
  - garment PRs as `gemini/wardrobe-<garment>`.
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

  Say "ready for Claude review". Claude reviews it, wires the character into the city and sends the owner an iPhone preview. A character is not done until the owner has played it.

## Your other work

The owner wants this started now. Bring G1 (the body library) to a clean stopping point first: open or update its PR with what is done, and note the rest in the tracker. Then start `dizzy`. Quanny follows your three. Vesper can change the order; follow the tracker if it does.
