// Checks a character GLB against the Hood Hero humanoid skeleton standard
// (docs/character-foundation/HUMANOID_SKELETON_STANDARD.md).
//
//   node --experimental-strip-types scripts/check-skeleton.ts <file.glb> [--variant variant.json] [--tol 25]
//   node --experimental-strip-types scripts/check-skeleton.ts --inventory <dir>    every GLB with a skin, one line each
//   node --experimental-strip-types scripts/check-skeleton.ts --write-spec          regenerate the spec from Body V1
//
// Exit code 1 when a checked file fails.
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { glbJson, readSkeleton, buildSpec, checkSkeleton, type SkeletonSpec, type Variant } from "../src/strip/skeleton/humanoidSkeleton.ts";

const SPEC = "src/strip/skeleton/humanoid_v1.json";
const REFERENCE = "public/assets/models/characters/body-male-v1/body_male_v1.glb";
const args = process.argv.slice(2);
const opt = (k: string) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
const load = (p: string) => readSkeleton(glbJson(new Uint8Array(readFileSync(p))));

if (args.includes("--write-spec")) {
  const spec = buildSpec(load(REFERENCE), REFERENCE);
  writeFileSync(SPEC, JSON.stringify(spec, null, 1) + "\n");
  console.log(`wrote ${SPEC}: ${spec.bones.length} bones, ${spec.droppable.length} droppable subtrees`);
  process.exit(0);
}

const spec: SkeletonSpec = JSON.parse(readFileSync(SPEC, "utf8"));
const tol = Number(opt("--tol") ?? 25);

if (args.includes("--inventory")) {
  const dir = opt("--inventory")!;
  const walk = (d: string): string[] => readdirSync(d).flatMap((f) => {
    const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : f.endsWith(".glb") ? [p] : [];
  });
  for (const f of walk(dir).sort()) {
    let line: string;
    try {
      const sk = load(f); const r = checkSkeleton(sk, spec, undefined, tol);
      line = `${r.ok ? "PASS" : "FAIL"}  ${sk.bones.size} bones  ${r.ok ? "" : r.errors[0]}`;
    } catch (e) { line = `skip  ${(e as Error).message}`; }
    console.log(`${relative(dir, f).padEnd(58)} ${line}`);
  }
  process.exit(0);
}

const file = args.find((a) => a.endsWith(".glb"));
if (!file) { console.error("usage: check-skeleton.ts <file.glb> [--variant variant.json] [--tol deg]"); process.exit(2); }
const variant: Variant | undefined = opt("--variant") ? JSON.parse(readFileSync(opt("--variant")!, "utf8")) : undefined;
const r = checkSkeleton(load(file), spec, variant, tol);
for (const m of r.info) console.log(`  info  ${m}`);
for (const m of r.warnings) console.log(`  warn  ${m}`);
for (const m of r.errors) console.log(`  FAIL  ${m}`);
console.log(r.ok ? `PASS ${file}: Hood Hero humanoid skeleton v${spec.version}` : `FAIL ${file}: ${r.errors.length} problem(s)`);
process.exit(r.ok ? 0 : 1);
