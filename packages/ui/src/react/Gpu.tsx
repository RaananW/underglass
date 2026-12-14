/**
 * `useStrataGpu`: presents the Strata panels among an Underglass root's direct children on the GPU, for as long as
 * the calling component is mounted (`@underglass/ui/gpu`). Pass the controller from `mountCanvasApp` or `useGPUHost`; with
 * no controller the CSS presentation stays. It attaches in a microtask: a component rendered by `mountCanvasApp`'s
 * first, synchronous render runs its effects before the root exists (its `container` throws until the mount returns).
 */
import { useEffect, useLayoutEffect, useRef } from "react";
import { attachStrataGpu, type StrataGpu, type StrataGpuController, type StrataGpuOptions } from "../gpu/index.ts";
import { sameData } from "../shared/same-data.ts";

export function useStrataGpu(controller: StrataGpuController | null | undefined, options?: StrataGpuOptions): { current: StrataGpu | undefined } {
  const handle = useRef<StrataGpu | undefined>(undefined);
  const token = useRef(0);
  const onAdjustRef = useRef(options?.onAdjust);
  onAdjustRef.current = options?.onAdjust;
  // An inline `parts` object is a new one with every render: the one attached with stays until its contents change, so a
  // render of the component does not take the panels off the GPU and back.
  const partsRef = useRef(options?.parts);
  if (!sameData(partsRef.current, options?.parts)) partsRef.current = options?.parts;
  const panels = options?.panels, poll = options?.poll, level = options?.level, parts = partsRef.current, environment = options?.environment;
  const adjustEnabled = options?.adjust?.enabled, adjustBudget = options?.adjust?.frameBudgetMs, adjustDown = options?.adjust?.stepDownAfterFrames,
    adjustUp = options?.adjust?.stepUpAfterFrames, adjustWindow = options?.adjust?.window;
  const hasAdjust = options?.adjust !== undefined;
  const backdropPool = options?.backdrop?.pool, backdropVignette = options?.backdrop?.vignette, backdropTint = options?.backdrop?.tint,
    backdropTintStrength = options?.backdrop?.tintStrength;
  const hasBackdrop = options?.backdrop !== undefined;
  const hasOnAdjust = options?.onAdjust !== undefined;
  useEffect(() => {
    if (!controller) return;
    const current = ++token.current;
    const attachedOptions: StrataGpuOptions = {
      ...(panels !== undefined ? { panels } : {}),
      ...(poll !== undefined ? { poll } : {}),
      ...(level !== undefined ? { level } : {}),
      ...(hasAdjust ? {
        adjust: {
          enabled: adjustEnabled!,
          ...(adjustBudget !== undefined ? { frameBudgetMs: adjustBudget } : {}),
          ...(adjustDown !== undefined ? { stepDownAfterFrames: adjustDown } : {}),
          ...(adjustUp !== undefined ? { stepUpAfterFrames: adjustUp } : {}),
          ...(adjustWindow !== undefined ? { window: adjustWindow } : {}),
        },
      } : {}),
      ...(parts !== undefined ? { parts } : {}),
      ...(hasOnAdjust ? { onAdjust: event => onAdjustRef.current?.(event) } : {}),
      ...(hasBackdrop ? {
        backdrop: {
          ...(backdropPool !== undefined ? { pool: backdropPool } : {}),
          ...(backdropVignette !== undefined ? { vignette: backdropVignette } : {}),
          ...(backdropTint !== undefined ? { tint: backdropTint } : {}),
          ...(backdropTintStrength !== undefined ? { tintStrength: backdropTintStrength } : {}),
        },
      } : {}),
      ...(environment !== undefined ? { environment } : {}),
    };
    queueMicrotask(() => { if (current === token.current) handle.current = attachStrataGpu(controller, attachedOptions); });
    return () => { token.current++; handle.current?.detach(); handle.current = undefined; };
  }, [
    controller, panels, poll, level, parts, environment,
    hasAdjust, adjustEnabled, adjustBudget, adjustDown, adjustUp, adjustWindow,
    hasBackdrop, backdropPool, backdropVignette, backdropTint, backdropTintStrength,
    hasOnAdjust,
  ]);
  // On unmount, detach before React removes the panels: the passive cleanup above runs after the removal, and the
  // runtime would meet a detached enrolled layer and leave GPU. Changes of controller or options still detach in the
  // passive cleanup, in order with the caller's other effects.
  useLayoutEffect(() => () => { token.current++; handle.current?.detach(); handle.current = undefined; }, []);
  return handle;
}
