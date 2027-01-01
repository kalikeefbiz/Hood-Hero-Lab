import { expect, test } from "@playwright/test";

for (const seen of [true, false]) {
  test(`a street assault ${seen ? "comes back after a witness talks" : "goes unseen"}`, async ({
    page,
  }, info) => {
    test.setTimeout(900_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`strip.html?sandbox&scenario=case-${seen ? "seen" : "unseen"}&crowd=0&sharp=0.5`);
    await page.waitForFunction(() => (window as any).__app?.phase === "playing", null, { timeout: 360_000 });
    const snapshot = () =>
      page.evaluate(() => {
        const g = (window as any).__strip,
          p = g.session.state.police;
        const call = p.calls.find((c: any) => c.participants.includes("street:fixture-victim"));
        return {
          stage: call?.investigation?.phase,
          at: p.at,
          target: call?.contact?.target,
          result: call?.result,
        };
      });
    const initial = await snapshot();
    expect(initial.target).toBeUndefined();
    expect(initial.stage).toBe(seen ? "reported" : undefined);
    // Keep actual steering, assignment, contact and rendering. Limit CPU cost
    // of replaying a minute of patrol on a software GPU.
    await page.evaluate(() => {
      const g = (window as any).__strip;
      g.renderer.shadowMap.autoUpdate = false;
      g.setSpeed(30);
    });
    const dialog = page.locator("dialog.police-stop[open]");
    if (!seen) {
      await page.waitForFunction(() => (window as any).__strip.session.state.police.at >= 180, null, {
        timeout: 420_000,
      });
      expect((await snapshot()).stage).toBeUndefined();
      await expect(dialog).toHaveCount(0);
    } else {
      await expect(dialog).toBeVisible({ timeout: 420_000 });
      await expect(dialog).toContainText("Someone gave a statement");
      const later = await snapshot();
      expect(later.at - initial.at).toBeGreaterThan(18);
      expect(later.stage).toBe("contact");
      await info.attach("follow-up", {
        body: await page.screenshot({ timeout: 90_000 }),
        contentType: "image/png",
      });
      await page.setViewportSize({ width: 844, height: 390 });
      await dialog.locator('[data-police="silent"]').evaluate((el: HTMLButtonElement) => el.click());
      await expect(dialog).toContainText("free to go");
      await dialog.locator('[data-police="leave"]').evaluate((el: HTMLButtonElement) => el.click());
      expect((await snapshot()).stage).toBe("resolved");
    }
    expect(errors).toEqual([]);
  });
}
