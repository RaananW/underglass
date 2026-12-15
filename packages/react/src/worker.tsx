/**
 * React side of the worker compositor (`@underglass/react/worker`; see `docs/worker.md`):
 * `WorkerSurface` and the `mountWorkerCanvasApp` bootstrap. The controller they enroll with, `WorkerCanvasController`, is
 * core's (`@underglass/core/worker`), re-exported here.
 * Advanced: this entry may change in a minor release (`docs/api.md`, *Versioning and stability*).
 */
import { createContext, useContext, useLayoutEffect, useRef, StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { compileStyle, type Appearance } from "@underglass/core";
import {
  WorkerCanvasController, type WorkerAnimation, type WorkerControllerOptions, type WorkerSurfaceLayout,
} from "@underglass/core/worker";
import { mountRoot } from "./first-render.js";

export { WorkerCanvasController } from "@underglass/core/worker";
export type { WorkerProgram, WorkerAnimation, WorkerStats } from "@underglass/core/worker";
/** Options for `mountWorkerCanvasApp`. */
export interface WorkerMountOptions extends WorkerControllerOptions {
  /** Wraps the tree in `StrictMode`. */
  strict?: boolean;
}
const Context = createContext<WorkerCanvasController | null>(null);
/** Props of `WorkerSurface`. */
export interface WorkerSurfaceProps {
  /** Unique layer ID. */
  id: string;
  /** Rectangle in CSS pixels, contained in the surface; a non-decorative surface cannot change it while enrolled. */
  layout: WorkerSurfaceLayout;
  appearance?: Appearance;
  /** Inert, aria-hidden, noninteractive decoration; the only kind that may animate. */
  decorative?: boolean;
  /** Decorative animation preset run by the worker; requires `decorative`. */
  animation?: WorkerAnimation;
  children?: ReactNode;
}
/**
 * A top-level layer of the worker compositor: renders one original `<section>` at a fixed position
 * and enrolls it with the controller from `mountWorkerCanvasApp`. Throws outside that mount or for
 * an invalid layout, or an animation on a non-decorative surface.
 */
export function WorkerSurface({ id, layout, appearance, decorative = false, animation = "none", children }: WorkerSurfaceProps) {
  const controller = useContext(Context);
  if (!controller) throw new Error("WorkerSurface requires mountWorkerCanvasApp");
  const element = useRef<HTMLElement>(null);
  const key = JSON.stringify(layout);
  controller.validateSurface(id, layout, decorative, animation);
  useLayoutEffect(() => { element.current!.inert = decorative; }, [decorative]);
  useLayoutEffect(() => controller.enroll(id, element.current!, layout, decorative, animation),
    [controller, id, key, decorative, animation]);
  return <section ref={element} id={id} {...{ drawable: "" }} aria-hidden={decorative || undefined}
    style={compileStyle(layout, appearance, true)}>{children}</section>;
}

/**
 * Explicit bootstrap for the worker compositor: validates that the hosts are distinct, empty,
 * connected and in this document, creates the adapter-owned root container, renders `children`
 * (which use `WorkerSurface`) synchronously and returns the controller. The app starts in ordinary
 * DOM; call `enable()` to request worker GPU presentation. Throws for invalid hosts or options, and
 * when the first render throws (unless an error boundary in `children` catches it): the root is then
 * unmounted and the controller's observers and listeners released before the error is rethrown.
 */
export function mountWorkerCanvasApp(options: WorkerMountOptions, children: ReactNode): WorkerCanvasController {
  if (!options.ordinaryHost.isConnected || !options.canvasHost.isConnected
    || options.ordinaryHost.ownerDocument !== document || options.canvasHost.ownerDocument !== document
    || options.ordinaryHost === options.canvasHost || options.ordinaryHost.childNodes.length || options.canvasHost.childNodes.length) {
    throw new Error("Worker adapter requires distinct empty connected same-document hosts");
  }
  const container = document.createElement("div");
  container.style.cssText = `position:relative;width:${options.width}px;height:${options.height}px`;
  options.ordinaryHost.append(container);
  try {
    return new WorkerCanvasController(options, container, controller => {
      const tree = <Context.Provider value={controller}>{children}</Context.Provider>;
      return mountRoot(flushSync, rootOptions => {
        const root = createRoot(container, rootOptions as Parameters<typeof createRoot>[1]);
        root.render(options.strict ? <StrictMode>{tree}</StrictMode> : tree);
        return root;
      });
    });
  } catch (error) { container.remove(); throw error; }
}
