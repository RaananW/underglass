/**
 * `@underglass/core/experimental-worker`: the framework-neutral main-thread primitives of the
 * experimental worker compositor (see `docs/worker.md`): `WorkerCanvasController`, which an adapter's mount
 * (`@underglass/react/experimental-worker`) creates and enrolls its surfaces with, the worker message protocol and its
 * validators, and the native capture and geometry helpers the controller uses to snapshot original elements.
 * The worker side is the separate `./experimental-worker/thread` entry.
 */
export { decorative } from "./ripple.js";
export { capabilities, enableDrawable, validateAppliedGeometry, waitForPaint } from "./native.js";
export type { DrawableCanvas } from "./native.js";
export { LAYER_BLOCK_FLOATS, validateWorkerProgram, validateWorkerFrame } from "./worker-protocol.js";
export type { WorkerProgram, WorkerAnimation, WorkerSnapshot, WorkerFrame, WorkerRequest, WorkerResponse, WorkerStats } from "./worker-protocol.js";
export { WorkerCanvasController } from "./worker-controller.js";
export type { WorkerControllerOptions, WorkerControllerState, WorkerSurfaceLayout } from "./worker-controller.js";
