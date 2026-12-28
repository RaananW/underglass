/**
 * GPU admission and presentation at fractional DPRs (125 %, 150 %, 175 %) on `core-mutation-noop.html`. On an odd-sized axis the
 * output bitmap is up to half a device pixel larger than `cssSize * dpr`, and the browser sizes element images by that
 * bitmap-to-CSS ratio, not by the DPR: at DPR 1.5 and 721 CSS px the bitmap is 1082 px and the 32 px admission probe is 48.02
 * device px. Each case picks a viewport where the bitmap rounds up on at least one axis and checks:
 * - GPU admission succeeds and GPU stays on;
 * - a style change shows fresh pixels;
 * - a native click at the swatch lands on the swatch;
 * - 120 idle frames capture and upload nothing.
 *
 * The second group gives the frame a CSS size that is not whole (inset by a fraction of a pixel), where the frame's rounded
 * `clientWidth` times DPR is a device pixel off the canvas's real box. The bitmap must be the canvas's
 * `devicePixelContentBoxSize`, so the browser presents it unscaled, before and after the inset changes on the GPU.
 */
import { chromium } from "@playwright/test";
import { test, expect } from "../helpers/current-browser.mjs";
import { PNG } from "pngjs";
import { browserLaunchOptions } from "../helpers/browser.mjs";
import { previewURL } from "../helpers/urls.mjs";

const healthy = /^Current content=drawable owning WebGPU canvas/;
// Viewports whose bitmap rounds up on the named axes at that DPR.
const cases = [
  { dpr: 1.25, viewport: { width: 1282, height: 723 } },
  { dpr: 1.5, viewport: { width: 1281, height: 721 } },
  { dpr: 1.5, viewport: { width: 1280, height: 721 } },
  { dpr: 1.75, viewport: { width: 1281, height: 721 } },
  { dpr: 1.75, viewport: { width: 1282, height: 723 } },
];

/** Mean RGB of a client rect, inset so edges do not count. */
function colour(png, rect, dpr) {
  const sum = [0, 0, 0]; let count = 0;
  for (let y = Math.floor((rect.y + 6) * dpr); y < Math.ceil((rect.y + rect.height - 6) * dpr); y++) for (let x = Math.floor((rect.x + 6) * dpr); x < Math.ceil((rect.x + rect.width - 6) * dpr); x++) {
    const offset = (y * png.width + x) * 4;
    sum[0] += png.data[offset]; sum[1] += png.data[offset + 1]; sum[2] += png.data[offset + 2]; count++;
  }
  return sum.map(value => Math.round(value / Math.max(1, count)));
}
const near = (actual, expected, tolerance = 12) => actual.every((value, index) => Math.abs(value - expected[index]) <= tolerance);
const RED = [200, 40, 40], GREEN = [40, 160, 60];

for (const { dpr, viewport } of cases) {
  test(`GPU admits and presents at DPR ${dpr} in a ${viewport.width}x${viewport.height} window, fresh pixels, native hits, no idle recapture`, async ({ browser }) => {
    const context = await browser.newContext({ viewport, deviceScaleFactor: dpr });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(String(error)));
    page.on("console", message => { if (message.type() === "error") errors.push(`console: ${message.text()}`); });
    try {
      await page.goto("/core-mutation-noop.html");
      await page.waitForFunction(() => window.mutationNoop, null, { timeout: 60000 });
      await page.addStyleTag({ content: "#status { display: none !important; }" });
      const call = (name, ...args) => page.evaluate(async ({ name, args }) => {
        const api = await window.mutationNoop.ready, value = api[name];
        return typeof value === "function" ? value(...args) : value;
      }, { name, args });
      await call("settle");
      const canvas = await page.evaluate(() => {
        const output = document.querySelector("canvas"), box = output.getBoundingClientRect();
        return { width: output.width, height: output.height, css: [box.width, box.height] };
      });
      const rounded = [canvas.width > canvas.css[0] * dpr, canvas.height > canvas.css[1] * dpr];
      console.log(`DPR ${dpr} ${viewport.width}x${viewport.height}: bitmap ${canvas.width}x${canvas.height} for ${canvas.css.join("x")} CSS px, rounded up ${rounded}`);
      expect(rounded.some(Boolean), "the bitmap rounds up on an axis, the case under test").toBe(true);

      const start = await call("counts");
      expect(start.mode, `GPU admitted (${start.reason})`).toBe("gpu");
      expect(start.reason).toMatch(healthy);

      const swatch = await call("box", "swatch");
      expect(near(colour(PNG.sync.read(await page.screenshot()), swatch, dpr), RED), "swatch presented red").toBe(true);
      await call("change", "style");
      await call("settle");
      const fresh = colour(PNG.sync.read(await page.screenshot()), swatch, dpr);
      expect(near(fresh, GREEN), `fresh green pixels after a style change (${fresh})`).toBe(true);

      // Awaited on its own, so the listener is there before the click.
      await page.evaluate(() => { window.clicked = new Promise(resolve => document.addEventListener("click", event => resolve(event.target.id), { once: true })); });
      await page.mouse.click(swatch.x + swatch.width / 2, swatch.y + swatch.height / 2);
      expect(await page.evaluate(() => window.clicked), "native click lands on the swatch").toBe("swatch");

      await call("settle");
      const before = await call("counts");
      await page.evaluate(async () => { for (let index = 0; index < 120; index++) await new Promise(resolve => requestAnimationFrame(resolve)); });
      const after = await call("counts");
      console.log(`DPR ${dpr} ${viewport.width}x${viewport.height}: 120 idle frames, ${after.captures - before.captures} captures, ${after.uploads - before.uploads} uploads`);
      expect(after.captures - before.captures, "no idle capture").toBe(0);
      expect(after.uploads - before.uploads, "no idle upload").toBe(0);
      expect(after.mode, `GPU stays on (${after.reason})`).toBe("gpu");
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });
}

// Frames inset by a fraction of a pixel on the right and bottom, then moved to a second inset while GPU is on. Each inset makes
// `Math.round(clientWidth * dpr)` differ from the canvas's device-pixel content box on at least one axis. These run in a browser
// launched at a real device scale factor (`--force-device-scale-factor`): under emulation (`deviceScaleFactor`) the tested
// build reports the CSS size as `devicePixelContentBoxSize`, so the runtime keeps the rounded size there.
const insets = [
  { dpr: 1.5, window: "1281,800", inset: 0.4, next: 0 },
  { dpr: 1.25, window: "1282,800", inset: 0.7, next: 0.3 },
  { dpr: 1.75, window: "1281,800", inset: 0.3, next: 0 },
];

for (const { dpr, window, inset, next } of insets) {
  test(`the bitmap is the canvas's device-pixel box at a real DPR ${dpr} with the frame inset ${inset} px, then ${next} px, on the GPU`, async () => {
    const browser = await chromium.launch(browserLaunchOptions({ args: [`--force-device-scale-factor=${dpr}`, `--window-size=${window}`] }));
    const context = await browser.newContext({ viewport: null, baseURL: previewURL });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(String(error)));
    page.on("console", message => { if (message.type() === "error") errors.push(`console: ${message.text()}`); });
    // The inset applies before the page enables GPU, so admission itself runs on the fractional frame.
    await page.addInitScript(inset => {
      const add = () => {
        if (!document.documentElement) return false;
        const style = document.createElement("style");
        style.id = "inset";
        style.textContent = `#frame { inset: 0 ${inset}px ${inset}px 0 !important; } #status { display: none !important; }`;
        document.documentElement.append(style);
        return true;
      };
      if (!add()) { const observer = new MutationObserver(() => { if (add()) observer.disconnect(); }); observer.observe(document, { childList: true }); }
    }, inset);
    try {
      await page.goto("/core-mutation-noop.html");
      await page.waitForFunction(() => window.mutationNoop, null, { timeout: 60000 });
      const call = (name, ...args) => page.evaluate(async ({ name, args }) => {
        const api = await window.mutationNoop.ready, value = api[name];
        return typeof value === "function" ? value(...args) : value;
      }, { name, args });
      // The bitmap, the frame's rounded size times DPR, and the canvas's device-pixel content box from a fresh observer.
      const measure = () => page.evaluate(() => new Promise(resolve => {
        const output = document.querySelector("canvas"), frame = document.getElementById("frame");
        const observer = new ResizeObserver(([entry]) => {
          observer.disconnect();
          const box = entry.devicePixelContentBoxSize[0];
          resolve({ bitmap: [output.width, output.height], device: [box.inlineSize, box.blockSize],
            rounded: [Math.round(frame.clientWidth * devicePixelRatio), Math.round(frame.clientHeight * devicePixelRatio)],
            css: [entry.contentBoxSize[0].inlineSize, entry.contentBoxSize[0].blockSize] });
        });
        observer.observe(output, { box: "device-pixel-content-box" });
      }));
      await call("settle");
      const start = await call("counts");
      expect(start.mode, `GPU admitted (${start.reason})`).toBe("gpu");
      expect(start.reason).toMatch(healthy);
      const first = await measure();
      console.log(`DPR ${dpr} inset ${inset}: ${JSON.stringify(first)}`);
      expect(first.rounded, "rounding the frame size misses the canvas's device pixels, the case under test").not.toEqual(first.device);
      expect(first.bitmap, "the bitmap is the canvas's device-pixel content box").toEqual(first.device);

      const swatch = await call("box", "swatch");
      expect(near(colour(PNG.sync.read(await page.screenshot()), swatch, dpr), RED), "swatch presented red").toBe(true);
      // Awaited on its own, so the listener is there before the click.
      await page.evaluate(() => { window.clicked = new Promise(resolve => document.addEventListener("click", event => resolve(event.target.id), { once: true })); });
      await page.mouse.click(swatch.x + swatch.width / 2, swatch.y + swatch.height / 2);
      expect(await page.evaluate(() => window.clicked), "native click lands on the swatch").toBe("swatch");

      // A new inset on the GPU: the bitmap follows the canvas's new device-pixel box, and GPU stays on with fresh pixels.
      await page.evaluate(next => { document.getElementById("inset").textContent = `#frame { inset: 0 ${next}px ${next}px 0 !important; } #status { display: none !important; }`; }, next);
      await call("settle");
      const second = await measure();
      console.log(`DPR ${dpr} inset ${next}: ${JSON.stringify(second)}`);
      expect(second.device, "the new inset moves the device-pixel box").not.toEqual(first.device);
      expect(second.bitmap, "the bitmap follows the canvas's device-pixel content box").toEqual(second.device);
      const moved = await call("counts");
      expect(moved.mode, `GPU stays on after the frame resize (${moved.reason})`).toBe("gpu");
      await call("change", "style");
      await call("settle");
      const fresh = colour(PNG.sync.read(await page.screenshot()), await call("box", "swatch"), dpr);
      expect(near(fresh, GREEN), `fresh green pixels after a style change (${fresh})`).toBe(true);

      await call("settle");
      const before = await call("counts");
      await page.evaluate(async () => { for (let index = 0; index < 120; index++) await new Promise(resolve => requestAnimationFrame(resolve)); });
      const after = await call("counts");
      expect(after.captures - before.captures, "no idle capture").toBe(0);
      expect(after.uploads - before.uploads, "no idle upload").toBe(0);
      expect(after.mode, `GPU stays on (${after.reason})`).toBe("gpu");
      expect(errors).toEqual([]);
    } finally {
      await browser.close();
    }
  });
}
