/** Readers shared by the scene builders: a colour, an element's resolved tokens, its box and radii within a panel, CSS times. */
import { cssVariable } from "../tokens/index.ts";
import type { PlateOpen } from "./instrument-plate.ts";

/** A CSS colour value (`#rgb`, `#rrggbb` or `rgb()`) as `#rrggbb`. */
export function hex(value: string) {
  if (value.startsWith("#")) {
    const digits = value.slice(1, 7);
    return `#${(digits.length === 3 ? [...digits].map(digit => digit + digit).join("") : digits).toLowerCase()}`;
  }
  const parts = (value.match(/[0-9.]+/g) ?? ["0", "0", "0"]).slice(0, 3).map(Number);
  return `#${parts.map(part => Math.round(part).toString(16).padStart(2, "0")).join("")}`;
}
/** Each token path's custom property, kept: a scene reads the same few hundred paths every time it is built. */
const variables = new Map<string, string>();
function variableOf(path: string) {
  let name = variables.get(path);
  if (name === undefined) variables.set(path, name = cssVariable(path));
  return name;
}
/** Reads one element's resolved token values. */
export function reader(element: Element) {
  const style = getComputedStyle(element);
  const raw = (path: string) => style.getPropertyValue(variableOf(path)).trim();
  const number = (path: string, fallback = 0) => { const value = Number.parseFloat(raw(path)); return Number.isFinite(value) ? value : fallback; };
  return { raw, number, colour: (role: string) => hex(raw(`colour.${role}`)) };
}

/** Per-pass `getBoundingClientRect()` cache so one sync or scene extraction measures each element at most once. */
export interface RectCache {
  rect(element: Element): DOMRect;
  within(element: Element, panel: HTMLElement): [number, number, number, number];
}

/** Creates a fresh per-pass rect cache, optionally seeded with already-measured boxes. */
export function createRectCache(initial?: Iterable<readonly [Element, DOMRect]>): RectCache {
  const rects = new Map<Element, DOMRect>(initial);
  const scales = new Map<HTMLElement, number>();
  const rect = (element: Element): DOMRect => {
    let box = rects.get(element);
    if (!box) {
      box = element.getBoundingClientRect();
      rects.set(element, box);
    }
    return box;
  };
  const scaleOf = (panel: HTMLElement, outer: DOMRect): number => {
    let scale = scales.get(panel);
    if (scale === undefined) {
      scale = outer.width / Math.max(panel.offsetWidth, 1) || 1;
      scales.set(panel, scale);
    }
    return scale;
  };
  const within = (element: Element, panel: HTMLElement): [number, number, number, number] => {
    const outer = rect(panel);
    const inner = rect(element);
    const scale = scaleOf(panel, outer);
    return [(inner.left - outer.left) / scale, (inner.top - outer.top) / scale, inner.width / scale, inner.height / scale];
  };
  return { rect, within };
}

/** The element's border box relative to the panel's, in the panel's CSS px (transforms inside the panel included). */
export function rectWithin(element: Element, panel: HTMLElement): [number, number, number, number] {
  const outer = panel.getBoundingClientRect(), inner = element.getBoundingClientRect();
  const scale = outer.width / Math.max(panel.offsetWidth, 1) || 1;
  return [(inner.left - outer.left) / scale, (inner.top - outer.top) / scale, inner.width / scale, inner.height / scale];
}
export function radiusOf(element: Element, width: number) {
  const value = getComputedStyle(element).borderTopLeftRadius;
  const amount = Number.parseFloat(value);
  return value.endsWith("%") ? (amount / 100) * width : Number.isFinite(amount) ? amount : 0;
}

export const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The four corner radii of an element, clockwise from the top left, in px (a percentage is of the width). */
export function radiiOf(element: Element, width: number): [number, number, number, number] {
  const style = getComputedStyle(element);
  const read = (value: string) => { const amount = Number.parseFloat(value); return value.endsWith("%") ? (amount / 100) * width : Number.isFinite(amount) ? amount : 0; };
  return [read(style.borderTopLeftRadius), read(style.borderTopRightRadius), read(style.borderBottomRightRadius), read(style.borderBottomLeftRadius)];
}

/** The edge of the stage a Drawer sits on, which its tray is open on (`start` and `end` follow the writing direction). */
export function drawerEdge(drawer: Element): PlateOpen | undefined {
  const rtl = getComputedStyle(drawer).direction === "rtl";
  if (drawer.classList.contains("ug-drawer--top")) return "top";
  if (drawer.classList.contains("ug-drawer--bottom")) return "bottom";
  if (drawer.classList.contains("ug-drawer--start")) return rtl ? "right" : "left";
  if (drawer.classList.contains("ug-drawer--end")) return rtl ? "left" : "right";
  return undefined;
}

/** A resolved CSS time (`.32s`, `320ms`) in milliseconds. */
export function milliseconds(value: string): number {
  const amount = Number.parseFloat(value);
  return value.trim().endsWith("ms") ? amount : amount * 1000;
}
