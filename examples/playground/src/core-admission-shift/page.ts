/**
 * One enrolled layer `#card` in a frame away from the page's origin, for `tests/browser/core-admission-shift.test.mjs`. The
 * page starts in ordinary DOM; `window.admissionShift` turns GPU presentation on and off. The button turns the card green.
 */
import { createCanvasHosts, mountApplicationModule, type CanvasController } from "@underglass/core";

const status = document.getElementById("status")!;
const controller: CanvasController = mountApplicationModule({ ...createCanvasHosts(document.getElementById("frame")!), budgets: { layers: 4, pixels: 4_000_000 },
  onStatusChange: (value: { mode: string; reason: string }) => { status.textContent = value.mode; } }, { mount({ container, enroll }) {
  const card = document.createElement("section"), button = document.createElement("button");
  card.id = "card";
  card.setAttribute("aria-label", "Card");
  card.setAttribute("drawable", "");
  button.id = "press";
  button.textContent = "Press";
  button.addEventListener("click", () => card.classList.add("done"));
  card.append(button);
  container.append(card);
  const release = enroll({ id: "card", element: card, layout: {}, transform: {} });
  return () => { release(); container.replaceChildren(); };
} });

const api = {
  state: () => controller.state() as unknown as { mode: string; reason: string },
  async enable() { await controller.enable(); await controller.settle(); return api.state(); },
  async disable() { await controller.disable(); return api.state(); },
};
declare global { interface Window { admissionShift: typeof api } }
window.admissionShift = api;
