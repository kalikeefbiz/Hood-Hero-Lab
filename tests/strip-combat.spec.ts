import { test, expect, type Page } from "@playwright/test";

async function ready(page: Page, query: string) {
  await page.goto("strip.html" + query);
  await page.waitForFunction(
    () => !document.querySelector("#progress") && (window as any).__strip?.walk?.avatarLoaded(),
    null,
    { timeout: 180_000 },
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

  // Fire a shot immediately via the touch button and capture active Scenario A screenshot.
  await page.screenshot({ path: "test-results/ccj01-scenario-a-offensive.png" });
  await page.locator('[data-combat="fire"]').click();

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
    await page.evaluate(() => (window as any).__strip.session.advance(13_000));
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

  await page.screenshot({ path: "test-results/ccj01-scenario-b-defensive.png" });

  // Draw firearm and fire back.
  await page.locator('[data-combat="draw"]').click();
  expect(await page.evaluate(() => (window as any).__strip.session.firearmOf().drawn)).toBe(true);
  await expect(page.locator('[data-combat="fire"]')).toBeEnabled();
  await page.locator('[data-combat="fire"]').click();

  // Now test unarmed defensive scenario: no FIRE button, unarmed survival text shown.
  await ready(page, "?sandbox&scenario=defensive&unarmed=1");
  await expect(page.locator(".combat-hud")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(".combat-ammo")).toContainText("UNARMED");
  await expect(page.locator('[data-combat="fire"]')).toBeHidden();
});
