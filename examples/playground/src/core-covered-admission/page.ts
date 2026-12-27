/**
 * One enrolled layer `#panel` for `tests/browser/core-covered-admission.test.mjs`. The page starts in ordinary DOM.
 * `window.coveredAdmission` lays page elements over the stage, turns GPU presentation on and off, and tilts the panel.
 * The button turns the panel green.
 */
import { createCanvasHosts, mountApplicationModule, type CanvasController, type Transform } from "@underglass/core";

type Box = { x: number; y: number; width: number; height: number };
const status = document.getElementById("status")!, frame = document.getElementById("frame")!;
const controller: CanvasController = mountApplicationModule({ ...createCanvasHosts(frame), budgets: { layers: 4, pixels: 4_000_000 },
  onStatusChange: (value: { mode: string; reason: string }) => { status.textContent = value.mode; } }, { mount({ container, enroll }) {
  const panel = document.createElement("section"), button = document.createElement("button");
  panel.id = "panel";
  panel.setAttribute("aria-label", "Panel");
  panel.setAttribute("drawable", "");
  button.id = "press";
  button.textContent = "Press";
  button.addEventListener("click", () => panel.classList.add("done"));
  panel.append(button);
  container.append(panel);
  const release = enroll({ id: "panel", element: panel, layout: {}, origin: "center", transform: { x: 200, y: 120 } });
  return () => { release(); container.replaceChildren(); };
} });

const api = {
  state: () => controller.state(),
  /** Replaces the page elements over the stage. Boxes are relative to the stage's top left corner. */
  cover(boxes: Box[], pointerEvents = "auto") {
    for (const old of document.querySelectorAll(".cover")) old.remove();
    const stage = frame.getBoundingClientRect();
    for (const box of boxes) {
      const node = document.createElement("a");
      node.className = "cover";
      node.href = "#cover";
      Object.assign(node.style, { left: `${stage.x + scrollX + box.x}px`, top: `${stage.y + scrollY + box.y}px`, width: `${box.width}px`, height: `${box.height}px`, pointerEvents });
      document.body.append(node);
    }
  },
  async enable() { await controller.enable(); await controller.settle(); return api.state(); },
  async disable() { await controller.disable(); return api.state(); },
  /** Sets the panel's transform; returns the refusal, if any. */
  async transform(transform: Transform) {
    try { controller.setTransform("panel", transform); } catch (error) { return String(error); }
    await controller.settle();
    return undefined;
  },
};
declare global { interface Window { coveredAdmission: typeof api } }
window.coveredAdmission = api;
