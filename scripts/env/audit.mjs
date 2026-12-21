// Runs the environment audit (src/strip/envAudit.ts) on the whole loaded city and writes JSON.
// Usage: node scripts/env/audit.mjs <out.json> [--base http://127.0.0.1:4173/]
// Needs a built site being served (npm run build && npm run preview).
import { chromium } from "playwright";
import fs from "node:fs";
const [out, ...rest] = process.argv.slice(2);
const base = rest.includes("--base") ? rest[rest.indexOf("--base") + 1] : "http://127.0.0.1:4173/";
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM ?? (fs.existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined), args: ["--use-gl=angle", "--use-angle=swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
page.on("pageerror", (e) => console.error("pageerror", e.message));
await page.goto(`${base}strip.html?select&sandbox&full`);
await page.waitForFunction(() => window.__strip && !document.querySelector("#progress"), null, { timeout: 600_000 });
await page.waitForTimeout(2000);
const report = await page.evaluate(() => window.__strip.envAudit());
// Render cost from fixed cameras (draw calls and triangles of one frame). Frame rate in this
// software renderer means nothing; on a phone the owner's iPhone is the judge.
const PERF_VIEWS = {
  "lil-bit-street": { eye: [8, 1.7, 8], look: [-10, 1.6, -2] },
  "lil-bit-overview": { eye: [30, 22, 32], look: [-15, 0, 6] },
  "lil-bit-follow": { eye: [-13.1, 3.18, 1.6], look: [-18, 1.45, 1.6] },
};
report.perf = {};
for (const [id, v] of Object.entries(PERF_VIEWS)) {
  report.perf[id] = await page.evaluate(async ({ eye, look }) => {
    const s = window.__strip;
    s.controls.target.set(...look); s.camera.position.set(...eye); s.controls.update();
    await new Promise((r) => setTimeout(r, 800));
    const i = s.renderer.info;
    return { calls: i.render.calls, triangles: i.render.triangles, textures: i.memory.textures, geometries: i.memory.geometries };
  }, v);
}
report.bytes = await page.evaluate(() => performance.getEntriesByType("resource").filter((e) => /\.(glb|ktx2)$/.test(e.name))
  .reduce((n, e) => n + (e.encodedBodySize || e.transferSize || 0), 0));
fs.writeFileSync(out, JSON.stringify(report, null, 1));
const by = {};
for (const f of report.findings) { const k = `${f.district} ${f.severity} ${f.check}`; by[k] = (by[k] ?? 0) + 1; }
console.log(JSON.stringify(by, null, 1), "\nrender", report.render, "\nperf", JSON.stringify(report.perf), "\nbytes", report.bytes, "\nassets", report.assets.length);
await browser.close();
