// Environment review captures: renders strip.html from fixed camera positions so before/after shots
// match exactly. Usage:
//   node scripts/env/capture-views.mjs <views.json> <outDir> [--base http://127.0.0.1:4173/] [--only id1,id2] [--map]
// views.json: [{ "id": "lbl-ped-01", "eye": [x,y,z], "look": [x,y,z], "note": "..." }]
// A view with "follow": { "at": [x,z], "yaw": deg } is placed as the walking camera would be:
// 5.2 m behind a 1.45 m head height at a 0.34 rad pitch (src/strip/player/followCamera.ts).
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const [viewsFile, outDir, ...rest] = process.argv.slice(2);
const opt = (k) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : undefined; };
const base = opt("--base") ?? "http://127.0.0.1:4173/";
const only = opt("--only")?.split(",");
const mode = opt("--mode") ?? "dusk";
let views = JSON.parse(fs.readFileSync(viewsFile, "utf8"));
if (only) views = views.filter((v) => only.includes(v.id));
fs.mkdirSync(outDir, { recursive: true });

function resolve(v) {
  if (!v.follow) return v;
  const [x, z] = v.follow.at, yaw = (v.follow.yaw * Math.PI) / 180, pitch = 0.34, d = 5.2, head = 1.45;
  // yaw: direction the player looks, degrees from +X toward +Z.
  const fx = Math.cos(yaw), fz = Math.sin(yaw);
  return { ...v, eye: [x - fx * d * Math.cos(pitch), head + d * Math.sin(pitch), z - fz * d * Math.cos(pitch)], look: [x, head, z] };
}

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM ?? (fs.existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined), args: ["--use-gl=angle", "--use-angle=swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
page.on("pageerror", (e) => console.error("pageerror", e.message));
// The city's frames are stepped by hand: this machine draws them in software, and drawing all the time slows loading.
await page.addInitScript(() => {
  let waiting = new Map(), n = 0;
  window.requestAnimationFrame = (f) => { waiting.set(++n, f); return n; };
  window.cancelAnimationFrame = (id) => { waiting.delete(id); };
  window.__step = () => { const now = [...waiting.values()]; waiting = new Map(); for (const f of now) f(performance.now()); };
  setInterval(() => { if (!window.__hold) window.__step(); }, 1500);
});
const first = resolve(views[0]);
await page.goto(`${base}strip.html?select&sandbox&full&eye=${first.eye.join(",")}&look=${first.look.join(",")}${rest.includes("--map") ? "&map" : ""}`);
await page.waitForFunction(() => (window).__strip && !document.querySelector("#progress"), null, { timeout: 600_000 });
await page.evaluate((m) => (window).__strip.setMode(m), mode);
// Hide every overlay: the review is of the world only.
await page.addStyleTag({ content: "#game > :not(canvas){display:none!important} .pin,.pins,.label,.tag{display:none!important}" });
// Freeze the NPC simulation so people don't wander through shots, and hide them.
await page.evaluate(() => { const s = (window).__strip; s.setSpeed?.(0); window.__hold = true; });
for (const raw of views) {
  const v = resolve(raw);
  await page.evaluate(({ eye, look, hidePeople }) => {
    const s = (window).__strip;
    s.controls.target.set(...look);
    s.camera.position.set(...eye);
    s.controls.update();
    // People, name tags and place pins are not environment: pin them invisible (the simulation sets
    // visibility every frame, so the property itself is overridden).
    if (hidePeople) s.scene.traverse((o) => {
      if (/^(npc|tag):/.test(o.name ?? "") || o.isSprite) Object.defineProperty(o, "visible", { get: () => false, set: () => {}, configurable: true });
    });
  }, { eye: v.eye, look: v.look, hidePeople: true });
  const file = path.join(outDir, `${v.id}.jpg`);
  const shot = await page.evaluate(() => {
    for (let i = 0; i < 3; i++) window.__step();
    const s = window.__strip;
    s.renderer.render(s.scene, s.camera);
    return s.renderer.domElement.toDataURL("image/jpeg", 0.86);
  });
  fs.writeFileSync(file, Buffer.from(shot.split(",")[1], "base64"));
  console.log("captured", file);
}
await browser.close();
