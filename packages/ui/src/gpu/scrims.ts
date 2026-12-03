/** The scrims under open dialogs: plain layers (no material) that the GPU fades in and out, enrolled and released with their dialogs. */
import type { StrataGpuController } from "./index.ts";
import { milliseconds, reader } from "./read.ts";

/** What the scrims need of `attachStrataGpu`. */
export interface ScrimsDeps {
  controller: Pick<StrataGpuController, "enroll" | "transition">;
  root: HTMLElement;
  /** The next serial of a layer's id (shared with the panels' ids, so `strata-scrim-N` and `strata-panel-N` count together). */
  nextId: () => number;
  /** Whether an element is shown (a layer must never be hidden while presented). */
  shown: (element: Element) => element is HTMLElement;
}

export interface Scrims {
  has(element: HTMLElement): boolean;
  /** Enrolls a shown scrim now, on the GPU only, and fades it in. */
  enroll(element: HTMLElement): void;
  release(element: HTMLElement): void;
  /** Fades a scrim's layer in, or out once its dialog closes, over `motion.slow` (instant under reduced motion). */
  fade(element: HTMLElement, out: boolean): void;
  /** One frame's pass over the scrims: lets go of those that left the root or hid, and keeps the rest in face mode (GPU on) or out of it (GPU off). */
  sync(gpu: boolean): void;
  /** Releases every scrim. */
  dispose(): void;
}

export function createScrims({ controller, root, nextId, shown }: ScrimsDeps): Scrims {
  const scrims = new Map<HTMLElement, { id: string; release: () => void; fade?: ReturnType<StrataGpuController["transition"]>; closing?: boolean }>();
  function enroll(element: HTMLElement) {
    const id = `strata-scrim-${nextId()}`;
    try {
      element.setAttribute("data-strata-mode", "face");
      scrims.set(element, { id, release: controller.enroll(element, { id }) });
      fade(element, false);
    } catch (error) {
      element.removeAttribute("data-strata-mode");
      console.warn(`Strata GPU: a scrim was not enrolled: ${String(error)}`);
    }
  }
  function release(element: HTMLElement) {
    const entry = scrims.get(element);
    if (!entry) return;
    entry.fade?.cancel(); entry.release(); element.removeAttribute("data-strata-mode"); scrims.delete(element);
  }
  function fade(element: HTMLElement, out: boolean) {
    const entry = scrims.get(element);
    if (!entry) return;
    entry.closing = out;
    const tokens = reader(element);
    const duration = Math.max(1, milliseconds(tokens.raw("motion.slow")) || 320);
    const keyframes = out ? [{ offset: 0 }, { offset: 1, opacity: 0 }] : [{ offset: 0, opacity: 0 }, { offset: 1 }];
    try { entry.fade = controller.transition(entry.id, { keyframes, timing: { duration, easing: tokens.raw("motion.easing.standard") || "ease-out" } }); }
    catch { entry.fade = undefined; }
  }
  return {
    has: element => scrims.has(element),
    enroll,
    release,
    fade,
    sync: gpu => {
      for (const [element, entry] of scrims) {
        if (element.parentElement !== root || !shown(element)) { release(element); continue; }
        if (!gpu) { element.removeAttribute("data-strata-mode"); continue; }
        if (element.getAttribute("data-strata-mode") !== "face") element.setAttribute("data-strata-mode", "face");
        if (element.hasAttribute("data-strata-closing") && !entry.closing) fade(element, true);
      }
    },
    dispose: () => { for (const element of [...scrims.keys()]) release(element); },
  };
}
