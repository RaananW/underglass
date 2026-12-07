/**
 * One layer whose rotating, scaling Web Animation is handed to the GPU with the transform origin `?origin=` gives it, for
 * `tests/browser/core-motion-origin.test.mjs`. `#spinner` is a green box with a red button, `#corner`, in its bottom right
 * corner. The animation is paused and sought, so the GPU's frame and the browser's own can be compared at the same time.
 * `window.motionOrigin` is the test API.
 */
import { createCanvasHosts, mountApplicationModule, type AnimationPlayback } from "@underglass/core";

const origin = new URLSearchParams(location.search).get("origin") ?? "";
let spinner!: HTMLElement, presses = 0, playback: AnimationPlayback | undefined;
const controller = mountApplicationModule({ ...createCanvasHosts(document.getElementById("frame")!), budgets: { layers: 2, pixels: 4_000_000 } }, {
  mount({ container, enroll }) {
    spinner = document.createElement("section");
    spinner.id = "spinner"; spinner.setAttribute("drawable", "");
    spinner.style.transform = "none"; spinner.style.opacity = "1";
    if (origin) spinner.style.transformOrigin = origin;
    const corner = document.createElement("button");
    corner.id = "corner"; corner.type = "button"; corner.setAttribute("aria-label", "Corner");
    corner.addEventListener("click", () => { presses++; });
    spinner.append(corner);
    container.append(spinner);
    const release = enroll({ id: "spinner", element: spinner, layout: {}, transform: {}, preserveStyles: true });
    return () => { release(); container.replaceChildren(); };
  },
});
const settle = async () => { await controller.settle(); for (let index = 0; index < 4; index++) await new Promise(resolve => requestAnimationFrame(resolve)); };
const api = {
  settle, state: () => controller.state(), presses: () => presses, enable: () => controller.enable(),
  /** Hands the animation to core at `time` ms; returns the refusal message, or null when core took it. */
  own(time: number) {
    const source = spinner.animate([{ transform: "translate(0px, 0px) rotate(0deg) scale(1)", opacity: 1 }, { transform: "translate(60px, 20px) rotate(90deg) scale(1.5)", opacity: 1 }],
      { duration: 1000, fill: "both" });
    source.pause(); source.currentTime = time;
    try { playback = controller.ownAnimation("spinner", source); return null; }
    catch (error) { source.cancel(); return error instanceof Error ? error.message : String(error); }
  },
  async seek(time: number) { playback!.seek(time); await settle(); },
  async resize(width: number, height: number) { spinner.style.width = `${width}px`; spinner.style.height = `${height}px`; await settle(); },
  async freeze() { await playback!.release({ freeze: true }); await settle(); },
  /** Where the browser's own animation puts the corner button's centre; only meaningful in ordinary DOM. */
  corner() { const box = document.getElementById("corner")!.getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 }; },
  hit: (x: number, y: number) => document.elementFromPoint(x, y)?.id ?? null,
};
declare global { interface Window { motionOrigin: typeof api } }
window.motionOrigin = api;
