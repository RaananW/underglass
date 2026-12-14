/**
 * `@underglass/react/worker/thread`: the framework-neutral worker side of the
 * worker compositor, re-exported from `@underglass/core/worker/thread`
 * (see `docs/worker.md`). The main-thread controller is core's `WorkerCanvasController`.
 * Named, not `export *`, so a new export of the core entry does not join this one unnoticed.
 * Advanced: this entry may change in a minor release (`docs/api.md`, *Versioning and stability*).
 */
export { startWorkerCompositor } from "@underglass/core/worker/thread";
