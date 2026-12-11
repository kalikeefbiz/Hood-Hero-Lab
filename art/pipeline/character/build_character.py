"""Build one likeness character from its character.json, every step in order, stopping at the first failed gate.

Usage (from the repository root):
  python art/pipeline/character/build_character.py art/incoming/<id>/character.json [--from STEP] [--only STEP]

Runs the Blender steps with a bpy-enabled Python (this interpreter, or $BLENDER_PY), or with Blender itself
when $BLENDER is set (blender -b --python <step> -- <args>). Needs `npm ci` at the root (check scripts,
review-character.mjs) and `npm ci --prefix art/pipeline/character` (compress.mjs).

The steps and their gates (docs/character-foundation/CHARACTER_LIKENESS_PROCESS.md, stages 4 to 9):
  config   character.json is complete; the body is a library body; every garment is in the catalogue;
           the references and the Meshy head exist                                     gate: no errors
  body     ch0_body.py: the character's copy of its library body, at its height        gate: height within 1 cm
  head     ch1_head_align.py then ch1_head_graft.py: the Meshy head lined up and grafted gate: alignment residual
  fit      wd_fit.py: the outfit fitted from the wardrobe                             gate: 0 too close, 0 inside the body
  prints   wd_print.py: optional flat graphics baked into garment textures            gate: every print applied
  tattoos  ch2_tattoos.py: optional flat ink tattoos baked onto body/head skin        gate: every tattoo applied
  deform   check_deform.py against art/wardrobe/benchmark_deform.json                  gate: PASS
  export   ch3_export.py: regions, hidden skin removed, budget, clips, manifest        gate: within budget
  compress compress.mjs: KTX2 textures, meshopt geometry -> <id>.glb                   gate: file written
  skeleton scripts/check-skeleton.ts                                                    gate: PASS
  previews ch4_previews.py (Blender sheets) and scripts/review-character.mjs (three.js) gate: sheets written
  check    scripts/check-character.mjs                                                  gate: PASS
Working files go to art/incoming/<id>/work/ (not committed). The report of every step is written to
art/incoming/<id>/previews/build_report.json. When a step gives a wrong result, fix that step (its script or a
character.json setting) and run again, so the next character gets the fix; list the change in your PR. Never loosen a gate."""
import sys, os, json, subprocess, re, time
from wd_print import validate_prints
from ch2_tattoos import validate_tattoos

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
STEPS = ["config", "body", "head", "fit", "prints", "tattoos", "deform", "export", "compress", "skeleton", "previews", "check"]
LIBRARY = os.path.join(ROOT, "docs/character-foundation/NPC_BODY_LIBRARY.md")
APPROVED = {"body-male-v1": "art/source/hood-hero/body-male-v1/approved", "body-female-v1": "art/source/hood-hero/body-female-v1/approved"}

args = sys.argv[1:]
if not args or args[0].startswith("-"): print(__doc__); sys.exit(2)
cj = os.path.abspath(args[0]); C = json.load(open(cj)); CID = C.get("id", "")
DIR = os.path.dirname(cj); WORK = os.path.join(DIR, "work"); PREV = os.path.join(DIR, "previews")
os.makedirs(WORK, exist_ok=True); os.makedirs(PREV, exist_ok=True)
opt = lambda k: args[args.index(k) + 1] if k in args else None
first = STEPS.index(opt("--from")) if opt("--from") else 0
only = opt("--only")
REPORT_P = os.path.join(PREV, "build_report.json")
report = json.load(open(REPORT_P)) if os.path.exists(REPORT_P) and (first or only) else {}
f = lambda name: os.path.join(WORK, f"{CID}_{name}.blend")
has_prints = any(item.get("prints") for item in C.get("outfit") or [])
has_tattoos = bool(C.get("tattoos"))
after_prints = f("printed" if has_prints else "dressed")
dressed = f("tattooed") if has_tattoos else after_prints

def fail(step, msg):
    report[step] = {"ok": False, "error": msg}; save(); print(f"FAIL  {step}: {msg}"); sys.exit(1)
def save(): json.dump(report, open(REPORT_P, "w"), indent=2)

def run(cmd, step, tag=None, ok_codes=(0,)):
    t = time.time(); p = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
    log = p.stdout + p.stderr
    open(os.path.join(WORK, f"{step}.log"), "a").write(f"$ {' '.join(cmd)}\n{log}\n")
    if p.returncode not in ok_codes: fail(step, f"exit {p.returncode}; last lines:\n" + "\n".join(log.strip().splitlines()[-12:]))
    out = None
    if tag:
        m = [l for l in log.splitlines() if l.startswith(tag + " ")]
        if not m: fail(step, f"no {tag} line in the output (see work/{step}.log)")
        out = json.loads(m[-1][len(tag) + 1:])
    return out, log, round(time.time() - t, 1), p.returncode

def bpy(script, *a):
    s = os.path.join(HERE, script)
    if os.environ.get("BLENDER"): return [os.environ["BLENDER"], "-b", "--factory-startup", "--python", s, "--", *a]
    return [os.environ.get("BLENDER_PY", sys.executable), s, "--", *a]

def step_config():
    e = []
    if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", CID): e.append("id must be a lower-case canonical id (a-z, 0-9, hyphens)")
    if os.path.basename(DIR) != CID: e.append(f"character.json must live in art/incoming/{CID}/")
    b = C.get("body", {})
    lib = open(LIBRARY).read() if os.path.exists(LIBRARY) else ""
    if not b.get("id") or (b["id"] not in APPROVED and f"`{b['id']}`" not in lib): e.append(f"body.id {b.get('id')!r} is not an approved or library body")
    if not b.get("file") or not os.path.exists(os.path.join(ROOT, b["file"])): e.append(f"body.file {b.get('file')!r} not found")
    elif "/approved/" not in b["file"] and not b["file"].startswith("art/incoming/body-"): e.append("body.file must be the library body's own game .blend, never a copy")
    if b.get("height_m") is not None and not (1.4 <= b["height_m"] <= 2.1): e.append("body.height_m must be 1.4..2.1")
    cat = json.load(open(os.path.join(ROOT, "art/wardrobe/catalog.json")))["garments"]
    out = C.get("outfit") or []
    if not out: e.append("outfit is empty")
    for g in out:
        if g.get("garment") not in cat: e.append(f"garment {g.get('garment')!r} is not in art/wardrobe/catalog.json (add it by the process, stage 5, or ask Claude)")
        if g.get("tint") and not re.fullmatch(r"#[0-9a-fA-F]{6}", g["tint"]): e.append(f"tint {g['tint']!r} must be #rrggbb")
        extra = set(g) - {"garment", "tint", "hem_follow_foot", "note", "prints"}
        if extra: e.append(f"garment {g.get('garment')}: unknown fields {sorted(extra)}")
        if "prints" in g: e.extend(validate_prints(g["prints"], f"garment {g.get('garment')}"))
    kinds = [cat[g["garment"]]["kind"] for g in out if g.get("garment") in cat]
    for k in ("shoes", "bottoms"):
        if k not in kinds: e.append(f"outfit has no {k}")
    # A shirtless character (Quanny) declares it, rather than being handed an invented shirt (Codex, a5f2789).
    shirtless = C.get("shirtless", False)
    if type(shirtless) is not bool:
        e.append("shirtless must be a boolean")
    elif shirtless:
        if any(kind in kinds for kind in ("top", "outer")):
            e.append("shirtless outfit cannot contain a top or outer garment")
    elif "top" not in kinds:
        e.append("outfit has no top")
    if not C.get("sourceArt"): e.append("sourceArt must list the approved reference images used")
    for s in C.get("sourceArt", []):
        if not os.path.exists(os.path.join(ROOT, s)): e.append(f"sourceArt {s!r} not found")
    if C.get("approvedBy") != "owner": e.append('approvedBy must be "owner" (the references are owner-approved canon)')
    h = C.get("head", {})
    if not h.get("scan") or not os.path.exists(os.path.join(ROOT, h["scan"])): e.append(f"head.scan {h.get('scan')!r} not found (the Meshy head GLB)")
    # A head is a Meshy task, or a head the project already owns (`reused_from`: the repository file it was cut
    # from, credits 0), such as a character's earlier approved model. No new spend either way is hidden.
    if not h.get("meshyTaskIds") and not h.get("reused_from"): e.append("head.meshyTaskIds must record the Meshy task (or head.reused_from the owned asset)")
    if h.get("reused_from") and not os.path.exists(os.path.join(ROOT, h["reused_from"])): e.append(f"head.reused_from {h['reused_from']!r} not found")
    if C.get("profile", "npc") not in ("npc", "hero"): e.append('profile must be "npc" or "hero"')
    if "tattoos" in C: e.extend(validate_tattoos(C["tattoos"]))
    if b.get("clips_from", "library") not in ("library", "body"): e.append('body.clips_from must be "library" or "body"')
    if b.get("walk", "library") not in ("library", "v2"): e.append('body.walk must be "library" or "v2"')
    ia = C.get("idle_arms_deg", 9)
    if not isinstance(ia, (int, float)) or not (0 <= ia <= 20): e.append("idle_arms_deg must be 0..20")
    fa = C.get("idle_arms_fwd_deg", 8)
    if not isinstance(fa, (int, float)) or not (0 <= fa <= 20): e.append("idle_arms_fwd_deg must be 0..20")
    known = {"id", "displayName", "profile", "body", "head", "outfit", "shirtless", "tattoos", "sourceArt", "approvedBy", "budget", "fit", "thirdParty", "notes", "idle_arms_deg", "idle_arms_fwd_deg"}
    if set(C) - known: e.append(f"unknown top-level fields {sorted(set(C) - known)}")
    if e: fail("config", "; ".join(e))
    return {"garments": [g["garment"] for g in out]}

def step_body():
    o, *_ = run(bpy("ch0_body.py", cj, f("body")), "body", "BODY")
    if C["body"].get("height_m") and abs(o["to_m"] - C["body"]["height_m"]) > 0.01: fail("body", f"height {o['to_m']} != {C['body']['height_m']}")
    return o

def step_head():
    # `head.align_scale` (body metres per scan unit, as ALIGN reports it): narrows the ICP scale search to
    # +-15% around it, for a scan whose smooth skull fits the face at a wrong scale (Mookie's retry: 0.148)
    if C["head"].get("align_scale"): os.environ["HEAD_ALIGN_SCALE"] = str(C["head"]["align_scale"])
    else: os.environ.pop("HEAD_ALIGN_SCALE", None)
    al, *_ = run(bpy("ch1_head_align.py", f("body"), os.path.join(ROOT, C["head"]["scan"]), f("scan")), "head", "ALIGN")
    lim = C.get("head", {}).get("max_residual_mm", 4.0)
    if al.get("median_residual_mm", 0) > lim: fail("head", f"alignment residual {al['median_residual_mm']} mm > {lim} mm: check the Meshy head faces front and is a head, not a bust")
    gr, *_ = run(bpy("ch1_head_graft.py", f("body"), f("scan"), f("head"), cj), "head", "HEAD")
    return {"align": al, "graft": gr}

def step_fit():
    o, *_ = run(bpy("wd_fit.py", f("head"), cj, f("dressed")), "fit", "FIT")
    bad = {g: r["too_close_after"] for g, r in o.items() if isinstance(r, dict) and r.get("too_close_after")}
    if bad: fail("fit", f"vertices still too close after clearing: {bad}")
    inside = {g: r["inside_body"] for g, r in o.items() if isinstance(r, dict) and r.get("inside_body")}
    if inside: fail("fit", f"garment vertices inside the body: {inside}")
    return o

def step_prints():
    if not has_prints:
        return {"garments": {}}
    o, *_ = run(bpy("wd_print.py", f("dressed"), cj, after_prints), "prints", "PRINTS")
    return {"garments": o}

def step_tattoos():
    if not has_tattoos:
        return {"applied": 0}
    o, *_ = run(bpy("ch2_tattoos.py", after_prints, cj, dressed), "tattoos", "TATTOOS")
    return o

def step_deform():
    j = os.path.join(PREV, "deform.json")
    _, log, t, code = run(bpy("check_deform.py", dressed, "--json", j, "--baseline", os.path.join(ROOT, "art/wardrobe/benchmark_deform.json")), "deform", ok_codes=(0, 1))
    d = json.load(open(j))
    if code != 0 or d.get("fails"): fail("deform", "poke-through over the limit: " + "; ".join(d.get("fails", [])) + " (previews/deform.json)")
    return {"clips": d.get("clips"), "seconds": t}

def step_export():
    o, *_ = run(bpy("ch3_export.py", dressed, cj, DIR), "export", "EXPORT")
    return o

def step_compress():
    src = os.path.join(DIR, f"{CID}_uncompressed.glb"); dst = os.path.join(DIR, f"{CID}.glb")
    if not os.path.exists(src): fail("compress", "no uncompressed export (it is deleted after compressing): run with --from export")
    _, log, t, _ = run(["node", os.path.join(HERE, "compress.mjs"), src, dst, "1024"], "compress")
    if not os.path.exists(dst): fail("compress", "no output")
    os.remove(src)
    # the library's Idle hangs the arms as authored on the bare base body: in trousers or a jacket the hands
    # sit inside the thighs (the MC and Justice, owner playtest 2026-12-10). Swung out `idle_arms_deg`
    # (default 9; 0 leaves the Idle as it is).
    deg = float(C.get("idle_arms_deg", 9))
    # and forward `idle_arms_fwd_deg` (default 8): the library Idle hangs the hands behind the thighs
    fwd = float(C.get("idle_arms_fwd_deg", 8))
    arms = None
    if deg or fwd:
        _, alog, *_ = run(["node", os.path.join(HERE, "idle_arms.mjs"), dst, dst, str(deg), str(fwd)], "compress")
        arms = next((l for l in alog.splitlines() if l.startswith("IDLE_ARMS")), alog.strip().splitlines()[0])
    return {"bytes": os.path.getsize(dst), "materials": [l for l in log.splitlines() if l.startswith(("material", "skins"))], "idle_arms": arms}

def step_skeleton():
    _, log, *_ = run(["node", "--experimental-strip-types", "scripts/check-skeleton.ts", os.path.join(DIR, f"{CID}.glb")], "skeleton")
    return {"result": log.strip().splitlines()[-1]}

def step_previews():
    o, *_ = run(bpy("ch4_previews.py", os.path.join(DIR, "source", f"{CID}_source.blend"), PREV), "previews", "PREVIEWS")
    run(["node", "scripts/review-character.mjs", DIR], "previews")
    return {"sheets": o}

def step_check():
    _, log, *_ = run(["node", "scripts/check-character.mjs", DIR], "check")
    return {"result": log.strip().splitlines()[-1]}

for i, s in enumerate(STEPS):
    if i < first or (only and s != only): continue
    if os.path.exists(os.path.join(WORK, f"{s}.log")): os.remove(os.path.join(WORK, f"{s}.log"))
    print(f"..    {s}", flush=True)
    r = globals()[f"step_{s}"]()
    report[s] = {"ok": True, **(r or {})}; save(); print(f"ok    {s}")
print(f"PASS  {CID}: delivery in art/incoming/{CID}/ (report: previews/build_report.json)")
