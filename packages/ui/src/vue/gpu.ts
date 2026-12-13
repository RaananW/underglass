/**
 * `useStrataGpu`: presents the Strata panels among an Underglass root's direct children on the GPU while the calling
 * component is mounted (`@underglass/ui/gpu`). Pass the controller from `mountCanvasApp`, or a ref to it. It attaches in a
 * microtask: a component set up by `mountCanvasApp`'s first, synchronous render runs before the root exists (its
 * `container` throws until the mount returns).
 */
import { getCurrentInstance, getCurrentScope, onBeforeUnmount, onMounted, onScopeDispose, shallowRef, unref, watch, type Ref } from "vue";
import { attachStrataGpu, type StrataGpu, type StrataGpuController, type StrataGpuOptions } from "../gpu/index.ts";

export function useStrataGpu(
  controller: StrataGpuController | null | undefined | Ref<StrataGpuController | null | undefined>,
  options?: StrataGpuOptions | Ref<StrataGpuOptions | undefined>,
) {
  const handle = shallowRef<StrataGpu | undefined>(undefined);
  // Each change of controller or options supersedes an attach still waiting for its microtask.
  let attach = 0;
  let stop: (() => void) | undefined;
  const watchKey = () => {
    const opts = unref(options);
    return [
      unref(controller),
      opts?.panels,
      opts?.poll,
      opts?.level,
      opts?.adjust !== undefined,
      opts?.adjust?.enabled,
      opts?.adjust?.frameBudgetMs,
      opts?.adjust?.stepDownAfterFrames,
      opts?.adjust?.stepUpAfterFrames,
      opts?.adjust?.window,
      opts?.parts,
      opts?.backdrop !== undefined,
      opts?.backdrop?.pool,
      opts?.backdrop?.vignette,
      opts?.backdrop?.tint,
      opts?.backdrop?.tintStrength,
      opts?.environment,
      opts?.onAdjust !== undefined,
    ] as const;
  };
  const start = () => {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    stop = watch(watchKey, ([value]) => {
      handle.value?.detach();
      handle.value = undefined;
      const current = ++attach;
      if (!value) return;
      const raw = unref(options);
      const attachedOptions = raw
        ? { ...raw, ...(raw.onAdjust ? { onAdjust: (event: Parameters<NonNullable<StrataGpuOptions["onAdjust"]>>[0]) => unref(options)?.onAdjust?.(event) } : {}) }
        : undefined;
      queueMicrotask(() => { if (current === attach) handle.value = attachStrataGpu(value, attachedOptions); });
    }, { immediate: true });
  };
  const cleanup = () => { stop?.(); stop = undefined; attach++; handle.value?.detach(); handle.value = undefined; };
  if (getCurrentInstance()) {
    onMounted(start);
    onBeforeUnmount(cleanup);
  } else {
    start();
    if (getCurrentScope()) onScopeDispose(cleanup);
  }
  return handle;
}
