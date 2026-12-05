#!/usr/bin/env node
// Renders animation strips (or a frame sequence for video) of a rigged character in three.js with
// the city's lighting, for reviewing motion: foot slide, stiffness, snapping, clipping.
//
//   node scripts/render-clips.mjs <model.glb> --clip Walk [--frames 8] [--cols 8] [--yaw 90]
//        [--mode day|night] [--cell 300] [--start s] [--span s] [--out file.png]
//   node scripts/render-clips.mjs <model.glb> --clip Walk --video 2 --fps 30 --out dir/   frames → dir/0000.png …
//
// Same requirements as scripts/review-character.mjs (npm ci, a Chromium for Playwright).
import { createServer } from "vite";
import { chromium } from "@playwright/test";
import { existsSync, mkdirSync } from "node:fs";
import { resolve, dirname, join, basename } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opt = (name, d) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : d; };
const clip = opt("--clip"), frames = opt("--frames", "8"), cols = opt("--cols"), yaw = opt("--yaw", "90");
const mode = opt("--mode", "day"), cell = opt("--cell", "300"), video = opt("--video"), fps = +opt("--fps", "30");
const dist = opt("--dist", "2.4"), start = opt("--start", "0"), span = opt("--span", "0");
const model = args[0] && resolve(args[0]);
if (!model) { console.error("usage: node scripts/render-clips.mjs <model.glb> --clip <name> [options]"); process.exit(2); }
const out = resolve(opt("--out", join(dirname(model), `${basename(model, ".glb")}_${clip ?? "rest"}${video ? "" : ".png"}`)));

const server = await createServer({ root: repo, configFile: false, logLevel: "error", server: { port: 0, fs: { strict: false } } });
await server.listen();
const { port } = server.httpServer.address();
const launchArgs = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
let browser;
try {
  browser = await chromium.launch({ args: launchArgs, executablePath: process.env.CHROMIUM_PATH || undefined });
} catch (e) {
  if (!existsSync("/opt/pw-browsers/chromium")) throw e;
  browser = await chromium.launch({ args: launchArgs, executablePath: "/opt/pw-browsers/chromium" });
}
const base = `model=${encodeURIComponent(`/@fs${model}`)}${clip ? `&clip=${encodeURIComponent(clip)}` : ""}&yaw=${yaw}&mode=${mode}&cell=${cell}&dist=${dist}&start=${start}&span=${span}`;
let failed = 0;
try {
  const page = await browser.newPage({ viewport: { width: 2400, height: 1800 } });
  const shoot = async (qs, file) => {
    await page.goto(`http://localhost:${port}/scripts/render-clips.html?${qs}`);
    await page.waitForFunction("window.renderDone || window.renderError", null, { timeout: 240_000 });
    const err = await page.evaluate("window.renderError || null");
    if (err) { console.log(`FAIL ${err}`); failed++; return; }
    const [w, h] = await page.evaluate("window.renderSize");
    mkdirSync(dirname(file), { recursive: true });
    await page.screenshot({ path: file, clip: { x: 0, y: 0, width: w, height: h } });
  };
  if (video) {
    const n = Math.round(+video * fps);
    for (let i = 0; i < n; i++) await shoot(`${base}&t=${(i / fps).toFixed(4)}`, join(out, `${String(i).padStart(4, "0")}.png`));
    console.log(`wrote ${n} frames to ${out}`);
  } else {
    await shoot(`${base}&frames=${frames}${cols ? `&cols=${cols}` : ""}`, out);
    console.log(`wrote ${out}`);
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
