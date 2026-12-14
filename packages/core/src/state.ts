/**
 * What `CanvasRuntime.state()` returns. `CanvasState` is the documented part, which follows semantic versioning; the
 * `CanvasDiagnostics` it extends are for tests, tools and bug reports, and change as the renderer does.
 */
import type { AdmissionReasonCode } from "./admission.js";
import type { Affine, Projective, Transform, TransformOrigin } from "./affine.js";
import type { AnimationPlayback } from "./animation.js";
import type { EffectDescriptor } from "./effects.js";
import type { HtmlInCanvasImplementation } from "./native.js";
import type { reliefDegraded } from "./relief.js";
import type { createSurfaceRenderer, RendererStatus } from "./renderer.js";

type SurfaceState = ReturnType<ReturnType<typeof createSurfaceRenderer>["state"]>;
type SurfaceDiagnostics = Omit<SurfaceState, "mode" | "reason" | "reasonCode" | "htmlInCanvas" | "initializing" | "transitioning" | "moving" | "metrics">;
type Interior = { max: number };

/**
 * The part of `state()` for tests, tools and bug reports. Its fields may be added, changed or removed in any release, so read them to
 * see what the renderer did, not to decide what an application does.
 */
export interface CanvasDiagnostics extends SurfaceDiagnostics {
  /** Counters and timings since the runtime was created; the arrays keep the last 256 samples. */
  metrics: SurfaceState["metrics"] & { policyPasses: number; ownershipChecks: number; deferredStructure: number; heldDraws: number };
  environment: { visible: boolean; reducedMotion: boolean; forcedColors: boolean };
  registryRevision: number;
  /** Live counts of the observers, listeners, frames and owners the runtime holds. */
  runtimeResources: Record<"mutationObservers" | "resizeObservers" | "environmentListeners" | "controllerFrames" | "visibilityWaiters" | "stageWaits"
    | "enrolledLayers" | "animationOwners" | "decorativeEffects" | "transitionEffects" | "materials" | "nativeMotions" | "declarativeMotions"
    | "presentationOverrides" | "cssReplacementSources", number>;
  animationOwnership: ({ id: string } & ReturnType<AnimationPlayback["state"]>)[];
  declarativeMotion: { id: string; start: number; end: number }[];
  decorativeEffects: { id: string; interaction: "decorative" | "inert"; amplitude: number; seconds: number; playing: boolean;
    effects: { kind: EffectDescriptor["kind"]; parameters: Readonly<Record<string, number>>; time: { seconds: number; playing?: boolean } }[] }[];
  /** The material of each layer that has one, and the objects drawn simpler than authored (`degraded`), with the reason. */
  materials: (
    | { id: string; kind: "stage"; particles: number; backdrop: boolean }
    | { id: string; kind: "instrument"; primitives: number; objects: number; parts: number; interior: Interior;
      degraded: NonNullable<SurfaceState["instrument"]>["layers"][number]["steppedDown"] }
    | { id: string; kind: "relief" | "objects"; primitives: number; interior: Interior; degraded?: ReturnType<typeof reliefDegraded> }
    | { id: string; kind: "custom"; name: string; parameters: Readonly<Record<string, number>>; interior: Interior }
  )[];
  effectBudget: { passes: number; operationsPerLayer: number; extraTextures: number; uniformBytesPerLayer: number; gpuTimestampMs: number | null };
}

/** One enrolled layer, in paint order. */
export interface CanvasLayerState {
  id: string;
  /** Layout size in CSS pixels. */
  width: number;
  height: number;
  /** The layer's matrix in root coordinates; a tilted layer's has a perspective row. */
  matrix: Affine | Projective;
  transform: Transform;
  origin?: TransformOrigin;
}

/** Whether the application wants GPU, and what became of it. */
export interface CanvasAdmissionState {
  policy: "explicit";
  /** `enabled` after `enable()`, `blocked` once admission was refused or GPU was left after an error, `disabled` after `disable()` or `dispose()`. */
  intent: "enabled" | "blocked" | "disabled";
  reason: string;
  /** Set for a refusal an application can act on. */
  reasonCode: AdmissionReasonCode | undefined;
  /** `visible` while `enable({ whenVisible: true })` waits for the stage to come on screen. */
  waiting: "visible" | undefined;
}

/**
 * A snapshot of the controller, from `state()`. The fields declared here follow semantic versioning; the inherited
 * `CanvasDiagnostics` do not. Making one copies every counter: use `onStatusChange` to follow changes, not a call per frame.
 */
export interface CanvasState extends CanvasDiagnostics {
  /** What presents the page: `dom`, `admitting` (moving onto the GPU), `gpu`, or `disposed`. */
  mode: RendererStatus["mode"];
  /** Why it is in this mode, or the last failure or fallback. For people: the wording may change. */
  reason: string;
  reasonCode: AdmissionReasonCode | undefined;
  /** The HTML-in-Canvas implementation the last admission tested, or null before the first. */
  htmlInCanvas: HtmlInCanvasImplementation | null;
  /** GPU is being started; the ordinary DOM is still presented. */
  initializing: boolean;
  /** The page is being moved back to the ordinary DOM. */
  transitioning: boolean;
  /** An `animate()` or `advance()` call is running. */
  moving: boolean;
  admission: CanvasAdmissionState;
  layers: CanvasLayerState[];
}
