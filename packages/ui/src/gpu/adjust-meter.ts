/**
 * The adjust policy (design language section 16) of `attachStrataGpu`: a cap on the presentation levels, moved by the frame intervals measured
 * here (no core dependency). When the 95th percentile of the last `window` intervals stays over the budget for `stepDownAfterFrames` frames the
 * cap steps down (Scene to Objects to Relief), and after `stepUpAfterFrames` frames back under 80% of the budget it steps up, never above what
 * the page asks for.
 */
import type { StrataAdjustEvent, StrataGpuController, StrataGpuOptions } from "./index.ts";
import { lower, strataLevel, strataLevels, type StrataLevel } from "./scene-model.ts";

/** What the adjust meter needs of `attachStrataGpu`. */
export interface AdjustMeterDeps {
  controller: Pick<StrataGpuController, "state">;
  root: HTMLElement;
  options: Pick<StrataGpuOptions, "adjust" | "level" | "onAdjust">;
  /** The enrolled panels, whose levels the cap never rises above. */
  panels: () => Iterable<HTMLElement>;
  /** Asks for a frame that builds every panel's scene (after a step). */
  onStep: () => void;
}

export interface AdjustMeter {
  /** The highest level the policy currently allows (`scene` when it allows everything, or when it is off). */
  cap(): StrataLevel;
  /** Stops measuring. */
  dispose(): void;
}

/** Starts the meter (its first `requestAnimationFrame`) when the policy is enabled; with it off, `cap()` stays `scene`. */
export function createAdjustMeter({ controller, root, options, panels, onStep }: AdjustMeterDeps): AdjustMeter {
  let cap: StrataLevel = "scene";
  const policy = { frameBudgetMs: 25, stepDownAfterFrames: 120, stepUpAfterFrames: 600, window: 60, ...options.adjust };
  const intervals: number[] = [];
  let over = 0, under = 0, previous = 0, meter = 0, disposed = false;
  /** The highest level any panel (or the application) asks for, so the cap never rises above it. */
  const wanted = () => {
    let highest: StrataLevel = options.level ?? "relief";
    for (const element of panels()) {
      for (const node of [element, ...element.querySelectorAll("[data-strata-level]")]) {
        highest = strataLevels[Math.max(strataLevels.indexOf(highest), strataLevels.indexOf(strataLevel(node, options.level)))]!;
      }
    }
    return highest;
  };
  const step = (to: StrataLevel, p95: number) => {
    const event: StrataAdjustEvent = { from: lower(cap, wanted()), to, p95, frameBudgetMs: policy.frameBudgetMs };
    cap = to;
    intervals.length = 0; over = 0; under = 0;
    options.onAdjust?.(event);
    root.dispatchEvent(new CustomEvent("strata-adjust", { detail: event }));
    onStep();
  };
  const measure = (now: number) => {
    meter = 0;
    if (disposed) return;
    // A hidden tab or a stall is not rendering cost: intervals over 250 ms are not counted.
    if (previous && now - previous < 250) {
      intervals.push(now - previous);
      if (intervals.length > policy.window) intervals.shift();
    }
    previous = now;
    if (intervals.length >= policy.window && controller.state().mode === "gpu") {
      const sorted = [...intervals].sort((a, b) => a - b), p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]!;
      const highest = wanted(), current = lower(cap, highest);
      over = p95 > policy.frameBudgetMs ? over + 1 : 0;
      under = p95 <= policy.frameBudgetMs * 0.8 ? under + 1 : 0;
      // The Scene level draws its panels at the Objects level, so a page that asks for `scene` steps over `instrument`.
      const next = (direction: 1 | -1) => {
        const level = strataLevels[strataLevels.indexOf(current) + direction]!;
        return level === "instrument" && highest === "scene" ? strataLevels[strataLevels.indexOf(level) + direction]! : level;
      };
      if (over >= policy.stepDownAfterFrames && current !== "relief") step(next(-1), p95);
      else if (under >= policy.stepUpAfterFrames && strataLevels.indexOf(cap) < strataLevels.indexOf(highest)) step(next(1), p95);
    }
    meter = requestAnimationFrame(measure);
  };
  if (options.adjust?.enabled) meter = requestAnimationFrame(measure);
  return {
    cap: () => cap,
    dispose: () => {
      disposed = true;
      if (meter) cancelAnimationFrame(meter);
    },
  };
}
