import { test, expect, type Page } from "@playwright/test";

// combat.html: the combat test range, driven through the real CCJ API on a throwaway fixture.
const C = (page: Page) => page.evaluate(() => (window as any).__combat.range());
const call = <T>(page: Page, f: string) => page.evaluate((f) => (window as any).__combat[f](), f) as Promise<T>;
const open = async (page: Page) => {
  await page.goto("combat.html");
  await page.waitForFunction(() => (window as any).__combat?.loaded(), null, { timeout: 120_000 });
};

test("combat range: weapon, draw, load, drill, aim, fire, reload, holster — all through CCJ, nothing saved", async ({ page }) => {
  test.setTimeout(240_000);
  // Seed Lab save keys; the range must leave storage exactly as it found it.
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("blackhouse.hoodhero-lab.v3", "manual-save-sentinel");
      localStorage.setItem("blackhouse.hoodhero-lab.v3.auto", "auto-save-sentinel");
      sessionStorage.setItem("seeded", "1");
    }
  });
  await open(page);
  const before = await page.evaluate(() => JSON.stringify({ ...localStorage }));

  // 1. Weapon selection (setCombatCarry equip).
  await expect(page.locator("#carry")).toBeDisabled();
  await page.locator('[data-weapon="law-19-switch"]').click();
  await expect(page.locator('[data-weapon="law-19-switch"]')).toHaveAttribute("aria-pressed", "true");
  expect((await C(page)).firearm).toMatchObject({ equipped: "law-19-switch", capacity: 18, loaded: 0, reserve: 36 });
  await page.locator('[data-weapon="law-19"]').click();
  expect((await C(page)).firearm.equipped).toBe("law-19");

  // 2. Draw with the one-hand draw clip; CCJ marks it drawn.
  await page.locator("#carry").click();
  expect(await call(page, "oneShot")).toBe("act:drawOneHand");
  expect((await C(page)).firearm.drawn).toBe(true);
  await page.waitForFunction(() => (window as any).__combat.oneShot() === null, null, { timeout: 15_000 });
  expect(await call(page, "armed")).toBe(true);

  // Fire without a drill: CCJ refuses and spends nothing.
  await page.locator("#reload").click(); // between encounters: CCJ's load
  await expect(page.locator("#ammo b")).toHaveText("6");
  await page.locator("#fire").click();
  expect((await C(page)).firearm.loaded).toBe(6);
  await expect(page.locator("#feed")).toHaveClass(/no/);
  expect(await call(page, "aiming")).toBe(true); // Fire raises the aim
  await page.locator("#aim").click(); // lower it again
  expect(await call(page, "aiming")).toBe(false);

  // Drill against the figure in front (CCJ's startCombat authorization, 1 AP).
  await page.evaluate(() => (window as any).__combat.faceFigure("contact-blips"));
  await page.locator("#start").click();
  await expect(page.locator("#status")).toHaveClass(/live/);
  const drill = await C(page);
  expect(drill.live).toBe(true);
  expect(drill.ap).toBe(5);
  const opp = drill.opponent as string;

  // 3. Aim with the touch button; the crosshair ray finds the drill figure.
  await page.evaluate((id) => (window as any).__combat.faceFigure(id), opp);
  await page.locator("#aim").click();
  await expect(page.locator("#aim")).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(600); // camera eases to the shoulder
  expect(await call(page, "aimTarget")).toBe(opp);

  // 3/4/6. Fire: a round is spent; CCJ decides hit or miss.
  let fired = 0, hit = false;
  while (fired < 4 && (await C(page)).live) {
    await page.locator("#fire").click();
    fired++;
    const s = await C(page);
    expect(s.firearm.loaded).toBe(6 - fired);
    if (s.log[0] === "Hit.") { hit = true; break; }
    expect(s.log[0]).toBe("Missed.");
    await page.waitForTimeout(450); // CCJ's action spacing
  }
  // One round to the body hurts; it doesn't put anybody down.
  if (hit) {
    expect((await C(page)).standing).toContain(opp);
    expect((await C(page)).live).toBe(true);
  }

  // 5. Reload through CCJ (live drill: reload intent; otherwise the between-encounter load).
  await page.waitForTimeout(450);
  await page.locator("#reload").click();
  const after = await C(page);
  expect(after.firearm.loaded).toBe(6);
  expect(after.firearm.reserve).toBe(30 - fired);

  // 2. Holster with the one-hand holster clip.
  await page.locator("#carry").click();
  expect(await call(page, "oneShot")).toBe("act:holster");
  expect((await C(page)).firearm.drawn).toBe(false);
  await page.waitForFunction(() => (window as any).__combat.oneShot() === null, null, { timeout: 30_000 });
  expect(await call(page, "armed")).toBe(false);

  // 8. Leave: storage untouched, and a reload starts a fresh fixture.
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).toBe(before);
  await page.reload();
  await page.waitForFunction(() => (window as any).__combat?.loaded(), null, { timeout: 120_000 });
  expect((await C(page)).firearm).toMatchObject({ equipped: null, loaded: 0, reserve: 36 });
  expect(await page.evaluate(() => localStorage.getItem("blackhouse.hoodhero-lab.v3.auto"))).toBe("auto-save-sentinel");
});

// 7. Running and stopping with the gun out keeps the armed carry; aim drops on moving; ARP draws two-handed.
test("combat range: armed run and stop, two-hand draw for the ARP", async ({ page }) => {
  test.setTimeout(180_000);
  await open(page);
  await page.locator('[data-weapon="arp"]').click();
  await page.locator("#carry").click();
  expect(await call(page, "oneShot")).toBe("act:drawTwoHand");
  await page.waitForFunction(() => (window as any).__combat.oneShot() === null, null, { timeout: 15_000 });
  await page.locator("#aim").click();
  expect(await call(page, "aiming")).toBe(true);
  await page.keyboard.down("Shift");
  await page.keyboard.down("s");
  await page.waitForFunction(() => (window as any).__combat.player().motion === "run", null, { timeout: 15_000 });
  expect(await call(page, "aiming")).toBe(false);
  expect(await call(page, "armed")).toBe(true);
  await page.keyboard.up("s");
  await page.keyboard.up("Shift");
  await page.waitForFunction(() => (window as any).__combat.player().motion === "idle", null, { timeout: 15_000 });
  expect(await call(page, "armed")).toBe(true);
  // Switching weapons with one drawn: CCJ puts it away, the MC plays the two-hand holster.
  await page.locator('[data-weapon="law-19"]').click();
  expect(await call(page, "oneShot")).toBe("act:holsterTwoHand");
  expect((await C(page)).firearm).toMatchObject({ equipped: "law-19", drawn: false });
});
