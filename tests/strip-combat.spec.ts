import { test, expect, type Page } from "@playwright/test";

/**
 * Opens a sandbox scenario and returns as soon as it is playable. Not when "#progress" goes: it
 * stays as "Loading more of the city…" while you already play, and the fight can be over by then.
 */
async function ready(page: Page, query: string) {
  await page.goto("strip.html" + query);
  await page.waitForFunction(
    () => (window as any).__app?.phase === "playing" && (window as any).__strip?.walk?.avatarLoaded(),
    null,
    { timeout: 180_000, polling: 50 },
  );
}

test("Scenario A (Offensive): free-roam carry, gear panel, 1 AP engage, fire/reload, autonomous Set ally, and clean return", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await ready(page, "?sandbox&scenario=offensive");

  const storageBefore = await page.evaluate(() => JSON.stringify(Object.keys(localStorage).sort()));

  // Free-roam carry: weapon is drawn, no unauthorized FIRE button outside combat.
  await expect(page.locator(".combat-hud")).toBeHidden();
  const initialState = await page.evaluate(() => {
    const s = (window as any).__strip.session;
    return { ap: s.state.ap, fs: s.firearmOf(), crew: s.state.crew.members };
  });
  expect(initialState.ap).toBe(2);
  expect(initialState.fs.equipped).toBe("law-19");
  expect(initialState.fs.drawn).toBe(true);
  expect(initialState.fs.loaded).toBe(6);
  expect(initialState.crew).toContain("mookie");

  // Gear sheet works in free-roam: holster and draw back.
  await page.locator("#gear").click();
  await expect(page.locator(".place.gear")).toBeVisible();
  await page.locator('[data-gear="holster"]').click();
  expect(await page.evaluate(() => (window as any).__strip.session.firearmOf().drawn)).toBe(false);
  await page.locator('[data-gear="draw"]').click();
  expect(await page.evaluate(() => (window as any).__strip.session.firearmOf().drawn)).toBe(true);
  await page.locator(".place.gear .close").click();

  // Initiate offensive encounter against Quanny (1 AP).
  const started = await page.evaluate(() => (window as any).__strip.combat.startOffensiveEncounter("quanny"));
  expect(started.ok).toBe(true);

  await expect(page.locator(".combat-hud")).toBeVisible();
  await expect(page.locator(".combat-mode")).toContainText("OFFENSE");
  await expect(page.locator("#gear")).toBeHidden();
  await expect(page.locator("#prompt")).toBeHidden();

  // Verify 1 AP spent and Mookie joined autonomously as attacker.
  const mid = await page.evaluate(() => {
    const s = (window as any).__strip.session;
    const act = s.activeCombat();
    return { ap: s.state.ap, attackers: act?.encounter.attackers ?? [], defenders: act?.encounter.defenders ?? [] };
  });
  expect(mid.ap).toBe(1);
  expect(mid.attackers).toContain("mookie");
  expect(mid.defenders).toContain("quanny");

  // The MC shows it with his own clips: the Law-19 in hand and the one-hand draw's end pose held
  // as the aim while he stands. Checked straight away: Mookie fires on his own about a second
  // into the encounter and can end it.
  await page.waitForFunction(() => {
    const w = (window as any).__strip.walk;
    return w.avatarArmed() && w.avatarOneShot() === "act:drawOneHand";
  }, null, { timeout: 10_000, polling: 50 });
  await page.locator('[data-combat="fire"]').click();
  // Shots leave from the gun in his hand, not from his chest.
  const mc = await page.evaluate(() => {
    const w = (window as any).__strip.walk;
    return { m: w.avatarMuzzle(), p: w.player() };
  });
  expect(Math.hypot(mc.m.x - mc.p.x, mc.m.z - mc.p.z)).toBeLessThan(1.2);
  expect(mc.m.y).toBeGreaterThan(0.6);
  expect(mc.m.y).toBeLessThan(1.9);
  await page.screenshot({ path: "test-results/ccj01-scenario-a-offensive.png" });

  const afterShot = await page.evaluate(() => {
    const s = (window as any).__strip.session;
    return { loaded: s.firearmOf().loaded, active: Boolean(s.activeCombat()) };
  });
  expect(afterShot.loaded).toBeLessThan(6);

  // Measure pure JS combat host step cost (avg & p95 over 50 iterations) + browser frame interval.
  const perf = await page.evaluate(() => {
    const combat = (window as any).__strip.combat;
    const jsSamples: number[] = [];
    for (let i = 0; i < 50; i++) {
      const t0 = performance.now();
      combat.update(0.016);
      jsSamples.push(performance.now() - t0);
    }
    jsSamples.sort((a, b) => a - b);
    const avgJsMs = jsSamples.reduce((a, b) => a + b, 0) / jsSamples.length;
    const p95JsMs = jsSamples[Math.floor(jsSamples.length * 0.95)]!;
    return {
      avgJsMs: Number(avgJsMs.toFixed(3)),
      p95JsMs: Number(p95JsMs.toFixed(3)),
      samples: jsSamples.length,
    };
  });
  console.log("CCJ01_COMBAT_HOST_JS_PERF", JSON.stringify(perf));
  expect(perf.samples).toBe(50);

  // If the encounter is still live, test reload after the 400 ms interval and then expire cleanly.
  if (afterShot.active) {
    await page.waitForTimeout(500);
    const stillActive = await page.evaluate(() => Boolean((window as any).__strip.session.activeCombat()));
    if (stillActive) {
      await page.locator('[data-combat="reload"]').click();
      const reloaded = await page.evaluate(() => (window as any).__strip.session.firearmOf());
      expect(reloaded.loaded).toBe(6);
      expect(reloaded.reserve).toBeLessThan(12);
    }
    // Fast-forward remaining window via authoritative World Clock V3 advance.
    await page.evaluate(() => (window as any).__strip.session.advance(31_000));
  }

  // Outcome overlay appears and dismisses back to normal city exploration.
  await expect(page.locator(".combat-outcome")).toBeVisible();
  const continueBtn = page.locator('[data-outcome="continue"]');
  if (await continueBtn.isVisible()) {
    await continueBtn.click();
    await expect(page.locator(".combat-outcome")).toBeHidden();
    await expect(page.locator(".combat-hud")).toBeHidden();
    await expect(page.locator("#gear")).toBeVisible();
  }

  // Sandbox never touches localStorage.
  expect(await page.evaluate(() => JSON.stringify(Object.keys(localStorage).sort()))).toBe(storageBefore);
});

/** Stop or restart the GPU's drawing. Everything else in the frame (input, the clock, the fight) keeps running. */
const drawing = (page: Page, on: boolean) => page.evaluate((on) => {
  const gl = (window as any).__strip.renderer.getContext();
  for (const k of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) {
    if (on) delete gl[k]; else gl[k] = () => {};
  }
}, on);

test("Scenario B (Defensive): NPC-initiated ambush costs 0 AP, starts holstered, armed draw+fire and unarmed escape", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await ready(page, "?sandbox&scenario=defensive");

  // Wait for Quanny to autonomously initiate the defensive ambush.
  await expect(page.locator(".combat-hud")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(".combat-mode")).toContainText("AMBUSH");

  // Verify 0 AP cost and forced holster.
  const ambushState = await page.evaluate(() => {
    const s = (window as any).__strip.session;
    return { ap: s.state.ap, drawn: s.firearmOf().drawn };
  });
  expect(ambushState.ap).toBe(0);
  expect(ambushState.drawn).toBe(false);
  await expect(page.locator('[data-combat="fire"]')).toBeDisabled();


  // Draw and fire back with real taps. On the software renderer a frame takes most of a second and a tap
  // times out before it lands, so the same game loop runs here with nothing drawn until the shot is away.
  await drawing(page, false);
  await page.locator('[data-combat="draw"]').tap();
  const fire = page.locator('[data-combat="fire"]');
  await expect(fire).toBeEnabled();
  expect(await page.evaluate(() => (window as any).__strip.session.firearmOf())).toMatchObject({ drawn: true, loaded: 6 });
  await fire.tap();
  await expect.poll(() => page.evaluate(() => (window as any).__strip.session.firearmOf().loaded)).toBe(5);
  // Quanny shoots too, and the fight goes on or ends with somebody down.
  await page.waitForFunction(() => {
    const s = (window as any).__strip.session.state;
    return s.combat.encounters.at(-1).actions.some((a: any) => a.actorId === "quanny" && a.kind === "fire");
  }, null, { timeout: 30_000 });
  await drawing(page, true);
  // Screenshots are slow on the test machine's software renderer: taken after the taps, not before.
  await page.screenshot({ path: "test-results/ccj01-scenario-b-defensive.png" });

  // Now test unarmed defensive scenario: no FIRE button, unarmed survival text shown.
  await ready(page, "?sandbox&scenario=defensive&unarmed=1");
  await expect(page.locator(".combat-hud")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(".combat-ammo")).toContainText("UNARMED");
  await expect(page.locator('[data-combat="fire"]')).toBeHidden();
});
