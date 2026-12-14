/**
 * Browser suite for `useStrataGpu` in React and Vue (`packages/ui/src/react/Gpu.tsx`, `packages/ui/src/vue/gpu.ts`) on `ui-gpu-hook-react.html`
 * and `ui-gpu-hook-vue.html` (`window.strataHookProbe`): a component that writes the `parts` option inline hands the hook a new object with
 * every render. Rendering again keeps the attachment: the panels stay on the GPU in face mode, the update shows in fresh pixels and native hits
 * reach the controls. Other contents in `parts` attach again.
 */
import { test, expect } from "../helpers/current-browser.mjs";

for (const framework of ["react", "vue"]) test(`${framework}: rendering with inline parts keeps the panels attached on the GPU`, async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 900, height: 750 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto(`/ui-gpu-hook-${framework}.html`);
  await page.waitForFunction(() => { const state = window.strataHookProbe?.controller.state(); if (state?.mode === "dom" && state.admission.intent === "blocked") throw new Error(state.reason); return state?.mode === "gpu"; });
  await page.waitForFunction(() => document.querySelector("#hook-panel").getAttribute("data-strata-mode") === "face");
  await page.evaluate(() => window.strataHookProbe.controller.settle());
  const frame = page.locator("#frame"), shown = await frame.screenshot();

  const run = await page.evaluate(async () => {
    const probe = window.strataHookProbe, panel = document.querySelector("#hook-panel"), first = probe.handle(), before = probe.renders();
    const lost = [];
    const observer = new MutationObserver(() => { if (panel.getAttribute("data-strata-mode") !== "face") lost.push("face mode"); if (!panel.parentElement.hasAttribute("data-strata-stage")) lost.push("stage"); });
    observer.observe(panel.parentElement, { attributes: true, subtree: true, attributeFilter: ["data-strata-mode", "data-strata-stage"] });
    const handles = new Set([first]), modes = new Set();
    for (let index = 0; index < 5; index++) {
      probe.render();
      for (let step = 0; step < 3; step++) { await new Promise(requestAnimationFrame); handles.add(probe.handle()); modes.add(probe.controller.state().mode); }
    }
    observer.disconnect();
    return { attached: !!first, renders: probe.renders() - before, handles: handles.size, modes: [...modes], lost };
  });
  expect(run.attached).toBe(true);
  expect(run.renders).toBe(5);
  expect(run.handles, "one attachment through every render").toBe(1);
  expect(run.lost, "the panel never left its GPU presentation").toEqual([]);
  expect(run.modes).toEqual(["gpu"]);
  await expect.poll(async () => (await frame.screenshot()).equals(shown), { message: "the rendered count shows" }).toBe(false);

  const button = page.getByRole("button", { name: /^Count/ });
  expect(await button.evaluate(element => { const box = element.getBoundingClientRect(); return element.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)); })).toBe(true);
  await button.click();
  await expect(button).toHaveText("Count 1");

  // Other contents are another set of parts: the hook attaches with them.
  const attachedAgain = await page.evaluate(async () => {
    const probe = window.strataHookProbe, first = probe.handle();
    probe.setScale(2);
    for (let step = 0; step < 10; step++) await new Promise(requestAnimationFrame);
    return !!probe.handle() && probe.handle() !== first;
  });
  expect(attachedAgain).toBe(true);
  await page.waitForFunction(() => window.strataHookProbe.controller.state().mode === "gpu" && document.querySelector("#hook-panel").getAttribute("data-strata-mode") === "face");
  await context.close();
});
