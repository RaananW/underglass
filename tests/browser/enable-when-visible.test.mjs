/**
 * Browser suite for `enable({ whenVisible: true })` and the coded off-screen refusal (#335), on the TODO page
 * (`todo.html`, `window.todoProbe`). The stage is moved out of the viewport by its `left`; a plain `enable()` is refused
 * with `admission.reasonCode: "offscreen"`; `whenVisible` makes no attempt while the stage is away, reports the wait,
 * admits once the stage is back and then presents on the GPU with fresh pixels and correct native hits; a stage that
 * leaves while the probe runs is waited for again; and `disable()`, `dispose()` and another `enable()` end the wait
 * without leaving an observer behind. Reports and screenshots go to the `enable-when-visible` evidence directory.
 */
import { test, expect } from "../helpers/current-browser.mjs";
import { evidenceDirectory } from "../helpers/evidence.mjs";
import { mkdir, writeFile } from "node:fs/promises";
import { PNG } from "pngjs";

test.use({ viewport: { width: 900, height: 950 } });
const directory = evidenceDirectory("enable-when-visible");
async function save(name, data) {
  await mkdir(directory, { recursive: true });
  await writeFile(`${directory}/${name}.json`, JSON.stringify(data, null, 2));
}
/** Opens `todo.html` with the stage moved out of the viewport (to the right of a 900 px window). */
async function offscreen(page) {
  await page.goto("/todo.html");
  await page.waitForFunction(() => window.todoProbe && document.getElementById("new-task"));
  await page.evaluate(() => { window.scrollTo(0, 0); document.getElementById("frame").style.left = "1100px"; });
}
const state = page => page.evaluate(() => window.todoProbe.state());
const place = (page, left) => page.evaluate(value => { document.getElementById("frame").style.left = value; }, left);
/** Starts `enable({ whenVisible: true })` without awaiting it; `window.whenVisible` holds the promise's outcome. */
const startWaiting = page => page.evaluate(() => {
  window.whenVisible = { settled: false };
  window.todoProbe.controller().enable({ whenVisible: true })
    .then(value => { window.whenVisible = { settled: true, value }; }, error => { window.whenVisible = { settled: true, error: String(error) }; });
});
const outcome = async page => {
  await page.waitForFunction(() => window.whenVisible.settled, null, { timeout: 30000 });
  const result = await page.evaluate(() => window.whenVisible);
  expect(result.error).toBeUndefined();
  return result.value;
};
/** Screenshots `#frame` (saved as evidence) and returns the decoded PNG. */
async function pixels(page, name) {
  await mkdir(directory, { recursive: true });
  return PNG.sync.read(await page.locator("#frame").screenshot({ path: `${directory}/${name}.png` }));
}
function differences(a, b) {
  let changed = 0;
  for (let offset = 0; offset < a.data.length; offset += 4) if ([0, 1, 2, 3].some(channel => a.data[offset + channel] !== b.data[offset + channel])) changed++;
  return changed;
}
/** The original "New task" input is what native hit testing finds at its centre. */
const hitsInput = page => page.evaluate(() => {
  const input = document.getElementById("new-task"), box = input.getBoundingClientRect();
  return document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2) === input;
});

test("a plain enable() off screen is refused with the coded reason, and whenVisible waits without an attempt, then admits with fresh pixels and native hits", async ({ page }) => {
  await offscreen(page);
  const refused = await page.evaluate(() => window.todoProbe.controller().enable());
  expect(refused.mode).toBe("dom");
  expect(refused.admission.reasonCode).toBe("offscreen");
  expect(refused.admission.waiting).toBeUndefined();
  expect(refused.reason).toMatch(/inside the viewport/);
  const attempts = refused.metrics.admission.attempts;

  await startWaiting(page);
  await page.waitForFunction(() => window.todoProbe.state().admission.waiting === "visible");
  // Nothing is attempted while the stage is away: no engine, no new admission attempt.
  await page.waitForTimeout(500);
  const waiting = await state(page);
  expect(await page.evaluate(() => window.whenVisible.settled)).toBe(false);
  expect(waiting.mode).toBe("dom");
  expect(waiting.admission).toMatchObject({ intent: "enabled", waiting: "visible", reasonCode: "offscreen" });
  expect(waiting.runtimeResources.stageWaits).toBe(1);
  expect(waiting.resources.engines).toBe(0);
  expect(waiting.metrics.admission.attempts).toBe(attempts);
  // The original DOM stays usable while it waits.
  await place(page, "0");
  const admitted = await outcome(page);
  expect(admitted.mode, admitted.reason).toBe("gpu");
  expect(admitted.admission.waiting).toBeUndefined();
  expect(admitted.admission.reasonCode).toBeUndefined();
  expect(admitted.admission.intent).toBe("enabled");
  expect(admitted.runtimeResources.stageWaits).toBe(0);
  expect(admitted.metrics.admission.attempts).toBe(attempts + 1);

  // GPU-presented: a real click lands on the original input, typing changes the owning canvas's pixels, GPU stays on.
  await page.evaluate(() => window.todoProbe.controller().settle());
  const before = await pixels(page, "admitted-before-typing");
  expect(await hitsInput(page)).toBe(true);
  await page.getByLabel("New task", { exact: true }).click();
  await page.keyboard.type("Seen once visible");
  await expect(page.getByLabel("New task", { exact: true })).toHaveValue("Seen once visible");
  await page.evaluate(() => window.todoProbe.controller().settle());
  const after = await pixels(page, "admitted-after-typing");
  const changed = differences(before, after);
  expect(changed).toBeGreaterThan(50);
  const end = await state(page);
  expect(end.mode).toBe("gpu");
  await save("waits-then-admits", { refused: { reason: refused.reason, admission: refused.admission }, waiting: waiting.admission,
    admitted: { reason: admitted.reason, admission: admitted.admission, attempts: admitted.metrics.admission.attempts }, changedPixels: changed });
});

test("whenVisible waits again when the stage leaves the viewport while the probe runs", async ({ page }) => {
  await page.goto("/todo.html");
  await page.waitForFunction(() => window.todoProbe && document.getElementById("new-task"));
  // The stage is in view, so admission starts at once; when the probe element is added to the canvas, the stage leaves.
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    const observer = new MutationObserver(records => {
      for (const record of records) for (const node of record.addedNodes) {
        if (node instanceof HTMLElement && node.parentElement?.tagName === "CANVAS" && node.getAttribute("aria-hidden") === "true" && node.hasAttribute("drawable")) {
          observer.disconnect();
          document.getElementById("frame").style.left = "1100px";
          return;
        }
      }
    });
    observer.observe(document.body, { subtree: true, childList: true });
  });
  const attempts = (await state(page)).metrics.admission.attempts;
  await startWaiting(page);
  await page.waitForFunction(() => window.todoProbe.state().admission.waiting === "visible" && window.todoProbe.state().metrics.admission.attempts > 0);
  const waiting = await state(page);
  expect(await page.evaluate(() => window.whenVisible.settled)).toBe(false);
  expect(waiting.mode).toBe("dom");
  expect(waiting.reason).toMatch(/inside the viewport/);
  expect(waiting.admission).toMatchObject({ intent: "enabled", waiting: "visible", reasonCode: "offscreen" });
  expect(waiting.metrics.admission.attempts).toBe(attempts + 1);
  await place(page, "0");
  const admitted = await outcome(page);
  expect(admitted.mode, admitted.reason).toBe("gpu");
  expect(admitted.metrics.admission.attempts).toBe(attempts + 2);
  expect(admitted.runtimeResources.stageWaits).toBe(0);
  expect(await hitsInput(page)).toBe(true);
  await save("waits-again", { waiting: { reason: waiting.reason, admission: waiting.admission }, admitted: { admission: admitted.admission, attempts: admitted.metrics.admission.attempts } });
});

test("disable(), another enable() and dispose() end a whenVisible wait and leave nothing behind", async ({ page }) => {
  await offscreen(page);
  const ended = {};
  for (const call of ["disable", "enable", "dispose"]) {
    await startWaiting(page);
    await page.waitForFunction(() => window.todoProbe.state().admission.waiting === "visible");
    const next = await page.evaluate(name => name === "dispose" ? window.todoProbe.dispose() : window.todoProbe.controller()[name](), call);
    const result = await outcome(page);
    expect(result.admission.waiting, call).toBeUndefined();
    expect(result.runtimeResources.stageWaits, call).toBe(0);
    // The waiting call resolves with the state as the wait ended: `dispose()` ends it before its teardown finishes.
    expect(["dom", "disposed"], call).toContain(result.mode);
    if (call !== "enable") expect(result.admission.intent, call).toBe("disabled");
    // A plain enable() off screen ends the wait and is refused, with the code.
    if (call === "enable") expect(next.admission.reasonCode).toBe("offscreen");
    if (call === "dispose") {
      expect(next.mode).toBe("disposed");
      expect(Object.values(next.resources).every(value => value === 0)).toBe(true);
      expect(Object.values(next.runtimeResources).every(value => value === 0)).toBe(true);
    }
    ended[call] = { mode: result.mode, admission: result.admission };
  }
  await save("ended", ended);
});

test("enable() rejects options that are not { whenVisible?: boolean }", async ({ page }) => {
  await page.goto("/todo.html");
  await page.waitForFunction(() => window.todoProbe);
  const errors = await page.evaluate(async () => {
    const results = [];
    for (const value of [null, 1, { whenVisible: "yes" }]) {
      try { await window.todoProbe.controller().enable(value); results.push(null); } catch (error) { results.push(String(error)); }
    }
    return results;
  });
  expect(errors.every(error => /whenVisible/.test(error ?? ""))).toBe(true);
  expect((await state(page)).mode).toBe("dom");
});
