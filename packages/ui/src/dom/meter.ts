/**
 * Meter and Gauge (anatomy pages `meter.md`, `gauge.md`): the behaviour that keeps their drawn object in step with the
 * native `<meter>` they lie over, for plain HTML, Astro and the React and Vue bindings alike. A meter is read-only: it
 * takes no pointer and no keys, so this is all there is.
 * - The value reaches the drawing as one number, `--strata-meter-value` on the `.ug-meter` root (0 at `min`, 1 at `max`),
 *   kept in step with the meter's `value`, `min` and `max`. A change of the `value` attribute or property (a script, a
 *   framework, an audio level at frame rate) is all it takes; it is observed, not polled.
 * - With `data-strata-unit` on the meter, its `aria-valuetext` follows the value ("−18 dB", with U+2212).
 * - A bar's segments take their zone from `low`, `high` and `optimum` (`data-strata-zone` on each), so a change of those
 *   attributes recolours them.
 * - A live value (a level at frame rate) is driven with `driveStrataMeter`, which writes nothing to the DOM where the GPU draws the
 *   meter, so the layer is never recaptured; the native `value` follows at a low rate for assistive technology.
 * - A bar with a peak (`ug-meter--peak`) holds its highest segment lit for `meter.peakHold`, then lets it fall at
 *   `meter.peakDecay` of the range a second (`--strata-meter-peak-index`, the held segment; written only when it changes).
 * Under the GPU the Instrument level reads the native meter itself, frame by frame, and draws the segments and the needle
 * as parts on uniforms, so a live value never recaptures its layer; these variables then feed only the CSS presentation.
 * One observer and no listener on the native event path: nothing is blocked or changed.
 */
import { acquireStrataDelegate, type StrataDelegateScope } from "./delegate.ts";
import { advancePeak, meterBounds, meterFraction, meterValueText, peakDefaults, peakIndex, segmentZones, type PeakState, type PeakTokens } from "../shared/meter.ts";

const roots = ".ug-meter";
const watched = ["value", "min", "max", "low", "high", "optimum", "data-strata-unit"];

/** A meter driven live: the value the drawing shows, and what the DOM was and has been given since. */
interface Live { value: number; timer: number; interval: number; base: string | null; written?: string }
const lives = new WeakMap<HTMLMeterElement, Live>();

/** The value a live-driven meter shows now (`driveStrataMeter`), held to its range, or undefined when the native value is the truth. */
export const liveStrataMeter = (native: HTMLMeterElement): number | undefined => lives.get(native)?.value;

/** The meter's range as the browser reads it. */
function rangeOf(native: HTMLMeterElement) {
  const read = (name: string) => (native.hasAttribute(name) ? Number.parseFloat(native.getAttribute(name)!) : undefined);
  const finite = (value: number | undefined) => (value !== undefined && Number.isFinite(value) ? value : undefined);
  return { min: finite(read("min")) ?? 0, max: finite(read("max")) ?? 1, low: finite(read("low")), high: finite(read("high")), optimum: finite(read("optimum")) };
}

/** `meter.peakHold` and `meter.peakDecay` as resolved on a root, so themes and scopes apply. */
function peakTokens(root: Element): PeakTokens {
  const style = getComputedStyle(root);
  const raw = style.getPropertyValue("--strata-meter-peak-hold").trim(), amount = Number.parseFloat(raw), decay = Number.parseFloat(style.getPropertyValue("--strata-meter-peak-decay"));
  const hold = raw.endsWith("ms") ? amount : raw.endsWith("s") ? amount * 1000 : amount;
  return { hold: Number.isFinite(hold) ? hold : peakDefaults.hold, decay: Number.isFinite(decay) ? decay : peakDefaults.decay };
}

const peaks = new WeakMap<Element, { state?: PeakState; frame: number }>();
const activePeaks = new Set<HTMLElement>();

/** Sets or clears one custom property, only when it differs. */
function setProperty(root: HTMLElement, name: string, value: string | undefined) {
  if (value === undefined) { if (root.style.getPropertyValue(name)) root.style.removeProperty(name); }
  else if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value);
}

/**
 * Brings a meter's or gauge's drawn state up to date with its native `<meter>`: the value (`--strata-meter-value` on the
 * root), its `aria-valuetext` when it names a unit, a bar's zones and its held peak. The behaviour does this whenever
 * the meter's attributes change; call it after changing a value from script if observers are not running.
 */
export function syncStrataMeter(native: HTMLMeterElement): void {
  const root = native.closest<HTMLElement>(roots);
  if (!root) return;
  // Someone else wrote the native value while a live drive was running: the DOM is the truth again.
  const live = lives.get(native);
  if (live && native.getAttribute("value") !== (live.written ?? live.base)) { clearTimeout(live.timer); lives.delete(native); }
  const range = rangeOf(native), bounds = meterBounds(range);
  const value = Math.min(bounds.max, Math.max(bounds.min, Number.parseFloat(native.getAttribute("value") ?? "0") || 0));
  const fraction = Math.round(meterFraction(value, bounds) * 10000) / 10000;
  setProperty(root, "--strata-meter-value", String(fraction));
  const unit = native.getAttribute("data-strata-unit");
  if (unit !== null) {
    const text = meterValueText(value, unit);
    if (native.getAttribute("aria-valuetext") !== text) native.setAttribute("aria-valuetext", text);
  }
  const segments = [...root.querySelectorAll<HTMLElement>(".ug-meter__segment")];
  if (segments.length) {
    const zones = segmentZones(segments.length, range);
    segments.forEach((segment, index) => { if (segment.getAttribute("data-strata-zone") !== zones[index]) segment.setAttribute("data-strata-zone", zones[index]!); });
  }
  if (root.matches(".ug-meter--peak") && segments.length) holdPeak(root, fraction, segments.length);
}

/**
 * Drives a meter with a live value (a level at frame rate, an audio analyser) without touching the DOM: where the GPU draws
 * the meter (a bar's segments at every level, a needle at the Instrument level) the value is a uniform and a pose, so no
 * capture, upload or hit-geometry update follows; the native `value` is synced at a low rate for assistive technology
 * (`interval` ms, 1,000 by default; 0 writes it only on `releaseStrataMeter`), because writing `<meter value>` every frame
 * would recapture the layer every frame (design language section 6, *Live values are poses*). Where the CSS presents the
 * meter, or the GPU draws its needle as captured content (Relief, Objects), the drawing's value is written each time, as a
 * script's own write would be. A write to the native `value` by anyone else ends the drive.
 */
export function driveStrataMeter(native: HTMLMeterElement, value: number, { interval = 1000 }: { interval?: number } = {}): void {
  const root = native.closest<HTMLElement>(roots);
  if (!root || !Number.isFinite(value)) return;
  const bounds = meterBounds(rangeOf(native)), held = Math.min(bounds.max, Math.max(bounds.min, value));
  const live = lives.get(native) ?? { value: held, timer: 0, interval, base: native.getAttribute("value") };
  lives.set(native, live);
  live.value = held; live.interval = interval;
  // The GPU draws it (the helper marks the root): nothing to write. Otherwise the capture is the drawing.
  if (!root.hasAttribute("data-strata-dome")) setProperty(root, "--strata-meter-value", String(Math.round(meterFraction(held, bounds) * 10000) / 10000));
  // A bubbling event is no mutation: it wakes the GPU helper without a capture.
  native.dispatchEvent(new CustomEvent("strata-meter-live", { bubbles: true }));
  if (interval > 0 && !live.timer) live.timer = window.setTimeout(() => flush(native), interval);
}

/** Writes a live-driven meter's value to the native element now (the low-rate sync), if it differs. */
function flush(native: HTMLMeterElement): void {
  const live = lives.get(native);
  if (!live) return;
  clearTimeout(live.timer);
  live.timer = 0;
  const text = String(live.value);
  if (native.getAttribute("value") !== text) { live.written = text; native.setAttribute("value", text); }
}

/** Ends a live drive: the native `value` is written now, and from here on it is the truth again. */
export function releaseStrataMeter(native: HTMLMeterElement): void {
  flush(native);
  lives.delete(native);
}

/** Moves a bar's held peak to where `fraction` leaves it now, and keeps frames coming while it falls. */
function holdPeak(root: HTMLElement, fraction: number, count: number) {
  const held = peaks.get(root) ?? { frame: 0 };
  peaks.set(root, held);
  cancelAnimationFrame(held.frame);
  activePeaks.delete(root);
  const step = (now: number) => {
    const next = advancePeak(held.state, fraction, now, peakTokens(root));
    held.state = next.state;
    const index = peakIndex(next.value, count);
    setProperty(root, "--strata-meter-peak-index", index >= 0 ? String(index) : undefined);
    if (next.falling && root.isConnected) {
      activePeaks.add(root);
      held.frame = requestAnimationFrame(step);
    } else {
      held.frame = 0;
      activePeaks.delete(root);
    }
  };
  step(performance.now());
}

/** Runs every `.ug-meter` (meters and gauges) in `doc`, present and future, through one observer, once per document. `attachStrata` calls it. */
export function attachStrataMeters(doc: Document = document): () => void {
  return acquireStrataDelegate(doc, installMeters);
}

function installMeters(doc: Document, scope: StrataDelegateScope): void {
  const all = (root: ParentNode) => root.querySelectorAll<HTMLMeterElement>(`${roots} meter.ug-meter__native`);
  const syncAll = (root: ParentNode) => { for (const native of all(root)) syncStrataMeter(native); };
  syncAll(doc);
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === "attributes") {
        const target = record.target as Element;
        if (target instanceof HTMLMeterElement && target.matches("meter.ug-meter__native")) syncStrataMeter(target);
      } else for (const node of record.addedNodes) if (node instanceof Element) { if (node.matches("meter.ug-meter__native") && node instanceof HTMLMeterElement) syncStrataMeter(node); syncAll(node); }
    }
  });
  observer.observe(doc.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: watched });
  scope.onRelease(() => {
    observer.disconnect();
    for (const root of [...activePeaks]) {
      if (root.ownerDocument !== doc) continue;
      const held = peaks.get(root);
      if (held?.frame) { cancelAnimationFrame(held.frame); held.frame = 0; }
      activePeaks.delete(root);
    }
  });
}
