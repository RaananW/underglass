/** The options and the probe the two `useStrataGpu` check pages share. */
import type { CanvasController } from "@underglass/core";
import type { StrataGpu, StrataGpuOptions } from "@underglass/ui/gpu";

/** A new `parts` object with every call, as a component that writes it inline makes one with every render. */
export const inlineParts = (scale: number): NonNullable<StrataGpuOptions["parts"]> => ({
  knobCap: { source: { url: "/instrument-cap.glb" }, bounds: { low: [-20, -20, 0], high: [20, 20, 12] }, scale },
});

export interface StrataHookProbe {
  controller: CanvasController;
  handle(): StrataGpu | undefined;
  /** Renders the component again, with the same options in new objects. */
  render(): void;
  /** Renders with other contents in `parts`. */
  setScale(scale: number): void;
  renders(): number;
}
declare global {
  interface Window { strataHookProbe: StrataHookProbe }
}

const host = (id: string) => document.getElementById(id)!;
export const hosts = () => ({
  outputCanvas: host("output") as HTMLCanvasElement, ordinaryHost: host("ordinary"), overlayHost: host("overlay"),
  onStatus: (message: string) => { host("status").textContent = message; },
});
