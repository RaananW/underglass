/**
 * Browser suite for the first GPU scene of a Strata panel (`attachStrataGpu`, `packages/ui/src/gpu/index.ts`): the scene built as GPU
 * turns on is the one the panel keeps. CSS lays some parts out differently while the GPU draws them (`data-strata-mode="face"` flattens a
 * rocker's paddle, `data-strata-instrument` holds a slide's block and flag), so a scene measured before those marks are in place shows the
 * parts in the wrong boxes until the next poll, up to half a second later.
 * On `ui-switch-forms.html?dom` (enrolled before GPU is on) and `ui-latching-forms.html?dom`, at every level: one distinct scene from the first
 * GPU frame on, GPU stays on, native hits land on the controls, and a throw changes the pixels.
 */
import { test, expect } from "../helpers/current-browser.mjs";

const pages = [["ui-switch-forms", "strataSwitchProbe"], ["ui-latching-forms", "strataLatchProbe"]];

for (const [name, probe] of pages) for (const level of ["relief", "objects", "instrument"]) test(`${name} at ${level}: the first scene after GPU turns on is the one the panel keeps`, async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 900, height: 750 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto(`/${name}.html?dom&level=${level}`);
  await page.waitForFunction(probe => window[probe]?.panel(), probe);
  const run = await page.evaluate(async probe => {
    const { controller, panel, scene } = window[probe], scenes = [], next = () => new Promise(requestAnimationFrame);
    const before = controller.state().mode, turnedOn = controller.enable();
    let since;
    // Every frame from the first with GPU presenting, for longer than the helper's 500 ms poll.
    while (since === undefined || performance.now() - since < 1200) {
      await next();
      if (controller.state().mode !== "gpu") { if (since !== undefined) break; if (await Promise.race([turnedOn.then(state => state.mode !== "gpu"), next().then(() => false)])) break; continue; }
      since ??= performance.now();
      const key = JSON.stringify(scene());
      if (key !== undefined && key !== scenes.at(-1)) scenes.push(key);
    }
    return { before, mode: controller.state().mode, reason: controller.state().reason, scenes, face: panel().getAttribute("data-strata-mode"), instrument: panel().hasAttribute("data-strata-instrument") };
  }, probe);
  expect(run.before, "the panel is enrolled before GPU is on").toBe("dom");
  expect(run.mode, run.reason).toBe("gpu");
  expect(run.face).toBe("face");
  expect(run.instrument).toBe(level === "instrument");
  expect(run.scenes.length, "a scene is built").toBeGreaterThan(0);
  expect(run.scenes.slice(1).map(scene => scene.slice(0, 200)), "no later scene corrects the first").toEqual([]);

  // GPU is really presenting it: native hits reach the controls and an update draws fresh pixels.
  const control = page.locator("input:not([disabled])").first(), frame = page.locator("#frame");
  expect(await control.evaluate(input => {
    const box = input.getBoundingClientRect();
    return document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2) === input;
  }), "a native hit on the control").toBe(true);
  await page.evaluate(probe => window[probe].controller.settle(), probe);
  const shown = await frame.screenshot();
  const checked = await control.isChecked();
  await control.click();
  expect(await control.isChecked()).toBe(!checked);
  await page.mouse.move(2, 2);
  await expect.poll(async () => (await frame.screenshot()).equals(shown), { message: "the throw shows" }).toBe(false);
  expect(await page.evaluate(probe => window[probe].controller.state().mode, probe)).toBe("gpu");
  await context.close();
});
