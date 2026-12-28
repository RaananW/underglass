/**
 * `CanvasRuntime`, the controller behind `mountCanvasApp`, `mountApplicationModule` and `useGPUHost()`.
 * It keeps the layer registry, turns each layer's `Transform` and static origin into the one canonical matrix
 * used for DOM CSS, GPU sampling and native hit geometry, and decides who writes each element's
 * transform/opacity declarations. It drives the one shared renderer (`renderer.ts`) and owns the observers,
 * listeners and RAF clocks for reconciliation, viewport geometry, visibility, reduced motion, controller
 * motion, declarative transitions, animation ownership, decorative effects and effect transitions.
 */
import { canonical, cssMatrix, DEFAULT_PERSPECTIVE, pivot, project, tilted, transformEquals, type Affine, type Point, type Projective, type Transform, type TransformOrigin } from "./affine.js";
import { createSurfaceRenderer, type FrameSize, type SurfaceRendererOptions } from "./renderer.js";
import type { CanvasState } from "./state.js";
import type { Layout } from "./compiler.js";
import type { MountBoundaryOptions } from "./mount-boundary.js";
import { CONTAINER_STYLE } from "./hosts.js";
import type { AdmissionReasonCode } from "./admission.js";
import { DeclarationOwnership, prepareAnimation, rejectImportantPresentation, contentTransformBox, transformBox, type AnimationPlayback } from "./animation.js";
import { validateCSSSource, type CSSAnimationSource } from "./css-animation.js";
import { decorative, interactive, validateRipple, type Ripple } from "./ripple.js";
import { reliefDegraded, type ReliefScene } from "./relief.js";
import type { StageScene } from "./stage.js";
import { effectNumber, isSceneMaterial, validateEffects, validateMaterial, withEmitters, type ApplicationEffect, type EffectDescriptor, type EffectHandle, type EffectResult, type MaterialDescriptor, type MaterialHandle } from "./effects.js";
import { handoverTimings, transitionChain, transitionPlaceholder, transitionTiming, type EffectHandoverOptions, type EffectTransitionOptions, type HandoverEffect, type TransitionEffect, type TransitionTiming } from "./effect-transition.js";
import { compileMotion, type CoordinatedMotion, type MotionDescriptor, type MotionHandle, type TransitionHandle, type TransitionResult } from "./motion.js";
import { EnrollmentError, type EnrollmentOptions } from "./enrollment.js";
import { nativeEditingControl, nativeScrollKind } from "./native.js";
import { scrollOrigin, intersectViewport, localViewport, canvasContentOrigin, viewportContains, axisAligned, type ViewportRect } from "./viewport.js";
import { isNoOpMutation } from "./mutations.js";
import { validateCompiledPrograms, verifyCompiledAnimation, type CompiledAnimation } from "./compiled.js";

/** Upper bound for `budgets.layers`; each layer is one blended pass, so this only bounds per-frame work. */
const MAX_LAYERS = 64;
/** CSS pixels of the stage frame, per axis, that `enable({ whenVisible })` waits for: room for the admission probe. */
const STAGE_VISIBLE_PX = 96;
/**
 * Visible CSS pixels per axis required for the admission probe on a stage of `width × height`.
 * Mirrors `createAdmissionProbe`'s probe extent (`min(32, floor(min(w, h) / 4))`), which needs `extent * 3`
 * (96 px for stages >= 128 px per axis, proportionally smaller for compact stages).
 */
export function stageNeed(width: number, height: number): number {
  if (!(width > 0 && height > 0)) return STAGE_VISIBLE_PX;
  const extent = Math.min(32, Math.floor(Math.min(width, height) / 4));
  return extent >= 4 ? extent * 3 : STAGE_VISIBLE_PX;
}
/** Whether `visible` CSS pixels of a stage side of `size` are enough for the probe (half a pixel of rounding allowed). */
export function enoughOfStage(visible: number, size: number, need = STAGE_VISIBLE_PX): boolean {
  return size > 0 && visible >= Math.min(size, need) - 0.5;
}
/**
 * Builds IntersectionObserver thresholds that include the exact visibility ratios where a stage of `width × height`
 * crosses its `stageNeed` boundary on either axis, preventing stalls between coarse ratio buckets.
 */
export function stageVisibleThresholds(width: number, height: number): number[] {
  const values = new Set<number>([0, 0.01, 0.02, 0.03, 0.04, 0.98, 0.99, 1]);
  for (let step = 1; step < 20; step++) values.add(Number((step / 20).toFixed(2)));
  const addRatio = (ratio: number) => {
    if (!Number.isFinite(ratio)) return;
    const clamped = Math.max(0, Math.min(1, ratio));
    values.add(clamped);
    if (clamped > 1e-4) values.add(Math.max(0, clamped - 1e-4));
    if (clamped < 1 - 1e-4) values.add(Math.min(1, clamped + 1e-4));
  };
  if (width > 0 && height > 0) {
    const need = stageNeed(width, height);
    const rx = Math.min(1, need / width), ry = Math.min(1, need / height);
    addRatio(rx);
    addRatio(ry);
    addRatio(rx * ry);
    if (width <= need) addRatio((width - 0.5) / width);
    if (height <= need) addRatio((height - 0.5) / height);
  }
  return [...values].sort((a, b) => a - b);
}
/**
 * How GPU admission starts. Only `"explicit"` exists: initial entry and reentry after a diagnosed fallback both
 * require `enable()`. `"automatic"` was removed in 0.8.0 (it had behaved exactly like `"explicit"` since #269).
 */
export type AdmissionPolicy = "explicit";

/**
 * Properties GPU presentation owns on an enrolled boundary (both CSS and camel-case `transformOrigin` keyframe
 * spellings); `"all"` covers `transition-property: all`.
 */
const presentationProperties = new Set(["transform", "opacity", "translate", "rotate", "scale", "transform-origin", "transformOrigin", "all"]);
/** Whether an animation drives a property that GPU presentation owns exclusively on the enrolled boundary. */
function animatesPresentation(animation: Animation) {
  if (typeof CSSTransition !== "undefined" && animation instanceof CSSTransition) return presentationProperties.has(animation.transitionProperty);
  const effect = animation.effect;
  // Keyframes of a non-`KeyframeEffect` cannot be inspected, so it is treated as a conflict.
  if (!(effect instanceof KeyframeEffect)) return true;
  return effect.getKeyframes().some(frame => Object.keys(frame).some(key => presentationProperties.has(key)));
}

/** Options of `enable()`. */
export interface EnableOptions {
  /**
   * Wait until enough of the stage is in the viewport for the admission probe (96 CSS pixels per axis, or all of a
   * smaller stage), admit then, and wait again if it leaves the viewport while the probe runs (a refusal with
   * `state().admission.reasonCode === "offscreen"`). Meanwhile `state().admission.waiting` is `"visible"`, the intent
   * stays `"enabled"` and the page is ordinary DOM. The returned promise resolves once admission is decided or the
   * wait is ended by `disable()`, `dispose()` or another `enable()`, with the state as the wait ended (a `dispose()`
   * may still be tearing down; its own promise resolves when it is done). Any other refusal ends it at once.
   */
  whenVisible?: boolean;
}

/**
 * One enrolled layer as the runtime tracks it. `Surface` registers one directly, `enroll` builds one for an
 * original element, and `mountApplicationModule` passes module-supplied definitions to `register`.
 */
export interface LayerDefinition {
  /** Unique nonempty id; every controller call addresses the layer by it. */
  id: string;
  /** The original element; it must be connected inside the persistent root. */
  element: HTMLElement;
  /** Typed layout last supplied by React; only checked for zero size here. Ref enrollments use `{}`. */
  layout: Layout;
  /** Current transform; motion, transitions and animation ownership overwrite it while they run. */
  transform: Transform;
  /** Static pivot for rotation and scale; defaults to "top-left". */
  origin?: TransformOrigin;
  /**
   * Keeps authored CSS authoritative in ordinary DOM: the runtime writes presentation declarations only
   * while GPU presents and requires neutral authored transform/opacity. Set by `enroll`.
   */
  preserveStyles?: boolean;
  /** Inert, aria-hidden decoration; required before `setEffects` or `setRipple` may target the layer. */
  decorative?: boolean;
}
/** `CanvasRuntime` options. `mountCanvasApp` supplies `mount` itself and passes the rest through. */
export interface RuntimeOptions extends Omit<MountBoundaryOptions, "mount"> {
  /** Empty, connected sibling of `ordinaryHost` outside the root; the portal target of `NativeOverlay`. */
  overlayHost?: HTMLElement;
  /** Layer count (1..64) and captured-pixel budgets; the renderer's defaults apply when omitted. */
  budgets?: SurfaceRendererOptions["budgets"];
  /** Build-generated CSS compiler program set; validated on construction, used by `ownCompiledAnimation`. */
  compiled?: SurfaceRendererOptions["compiled"];
  /** Serialized JSON status; prefer `onStatusChange` for a structured value. */
  onStatus?(message: string): void;
  /** Structured renderer status, delivered on every status change. */
  onStatusChange?: SurfaceRendererOptions["onStatusChange"];
  /** Per-operation timing samples (capture, upload, frame work); the runtime retains none of them. */
  onMeasure?: SurfaceRendererOptions["onMeasure"];
  /** `"explicit"`, the default and only policy; see `AdmissionPolicy`. */
  admissionPolicy?: AdmissionPolicy;
  /**
   * Called once, synchronously during construction, with the stable adapter-owned container. It mounts one
   * persistent framework root (React, Vue, plain DOM, ...) there and returns that root's unmount, which final
   * disposal calls exactly once.
   */
  mount(container: HTMLDivElement, runtime: CanvasRuntime): () => void;
}

/**
 * The narrow controller every mount function returns (`mountApplicationModule`, and `mountCanvasApp` in
 * `@underglass/react`): enrollment, transforms, motion, effects and the `enable`/`disable`/`dispose`
 * lifecycle. See `docs/api.md`.
 */
export type CanvasController = Pick<CanvasRuntime, "container" | "enroll" | "transition" | "transitionGroup" | "setTransform" | "setOrigin" | "animate" | "enable" | "disable" | "dispose" | "invalidate" | "settle" | "state" | "ownAnimation" | "ownCSSAnimation" | "ownCompiledAnimation" | "createMotion" | "advance" | "setRipple" | "setEffects" | "effectTransition" | "effectHandover" | "setMaterial">;

/** A running declarative transition as `stageTransition` builds it and `tickTransitions` steps it. */
interface RunningTransition {
  finish(status: TransitionResult["status"], reason: string, transferred?: boolean): void;
  pause(): void;
  resume(): void;
  lease: DeclarationOwnership;
  layer: LayerDefinition;
  /** Start of the timeline (moved on by the time spent hidden) and its end, in milliseconds; for `state()`. */
  start: number;
  end: number;
  /** True while the transition has asked for a frame and not been stepped since. */
  waiting(): boolean;
  /** False once it has completed or been cancelled. */
  running(): boolean;
  /** True when it asked for a frame before the frame at time `time` (a RAF it asked for in this frame runs in the next). */
  due(time: number | undefined): boolean;
  /** Takes the frame and writes the sample for `now`; throws what sampling throws. */
  step(now: number): void;
  /** After its policy pass: completes at the end of the timeline, otherwise asks for the next frame. */
  advance(now: number): void;
}

/**
 * Runtime controller for one mounted application. Its public methods form the `CanvasController`, plus
 * `register`, `update`, `setOrigin`, `requestReconcile` and `overlayHost`, which framework adapters (the
 * React `Surface`, `useSurfaceRef` and `GPUHost`) call after each commit. After `dispose()` the mutating
 * methods throw `Runtime is disposed`.
 */
/** What one draw measured (see `CanvasRuntime.drawGeometry`). */
interface DrawGeometry {
  size?: FrameSize;
  matrices: Map<LayerDefinition, { transform: Transform; origin: TransformOrigin | undefined; value: Affine | Projective; dom?: DOMMatrix }>;
  clips: Map<LayerDefinition, Array<{ matrix: DOMMatrixReadOnly; value?: ViewportRect; error?: unknown; failed: boolean }>>;
}
const MATRIX_ENTRIES = ["m11", "m12", "m13", "m14", "m21", "m22", "m23", "m24", "m31", "m32", "m33", "m34", "m41", "m42", "m43", "m44"] as const;
/** Whether two matrices hold the same 16 entries. */
function sameMatrix(a: DOMMatrixReadOnly, b: DOMMatrixReadOnly) {
  if (a === b) return true;
  for (const entry of MATRIX_ENTRIES) if (a[entry] !== b[entry]) return false;
  return true;
}

export class CanvasRuntime {
  /** The shared renderer; undefined only while its creation runs the synchronous mount callback. */
  private core: ReturnType<typeof createSurfaceRenderer> | undefined;
  /** Enrolled layers by id. Paint and hit order come from `ordered()`, not insertion order. */
  private readonly registry = new Map<string, LayerDefinition>();
  /** Teardown callbacks for listeners added through `listen`, run by `dispose()`. */
  private readonly removers: (() => void)[] = [];
  /** Watches the root (and the output canvas's ancestors' style/class) to dirty captures and cached policy. */
  private readonly mutation: MutationObserver;
  /** Watches the frame, every layer and the ancestors that can change layer geometry. */
  private readonly resize: ResizeObserver;
  /** Reports what `resize`, which observes content boxes, does not: a layer that only its padding or border resized. */
  private readonly borders: ResizeObserver;
  /** A write resized a layer (`reconcile`), and the browser has not reported a resize since: one of the observers draws it. */
  private resizeWritten = false;
  /** `prefers-reduced-motion` query; keeps GPU but stops controller motion (see the `change` listener). */
  private readonly reduced = matchMedia("(prefers-reduced-motion: reduce)");
  /** `forced-colors` query; a change recaptures every layer because painted content changes. */
  private readonly forced = matchMedia("(forced-colors: active)");
  /** Pending coalesced `requestDraw` RAF id; 0 when none. */
  private drawFrame = 0;
  /** The frame time (`frameTime`) at which the pending `requestDraw` callback was asked for. */
  private drawAsked: number | undefined;
  /** Set while a draw is queued for the end of the current task (`requestDraw`). */
  private drawQueued = false;
  /** Something asked for a draw since the last one `requestDraw` made. */
  private drawWanted = false;
  /** The RAF currently awaited by `animate`/`advance`, with the rejecter `cancelMotion` uses to interrupt it. */
  private motionFrame: { id: number; reject(error: Error): void } | undefined;
  /** `animate`/`advance` loops parked until the document becomes visible again. */
  private readonly visibilityWaiters = new Set<{ resolve(): void; reject(error: Error): void }>();
  /** Set once `dispose()` has finished; observers, listeners and schedulers then do nothing. */
  private stopped = false;
  /** True while `dispose()` awaits the renderer, so effects finish as `disposed` rather than `fallback`. */
  private disposalRequested = false;
  /** True while `animate` or `advance` drives frames; the shared clock and other motion stay off. */
  private moving = false;
  /** Bumped on membership changes and effect pass rebuilds; part of `sizeSignature()`. */
  private revision = 0;
  /** Set by `reconcileMembership` until its microtask runs the full `reconcile()`. */
  private membershipCommitPending = false;
  /** `sizeSignature()` last reconciled by the renderer; an unchanged signature only needs a redraw. */
  private admittedSize = "";
  /**
   * The output canvas's `devicePixelContentBoxSize` and the CSS content box and DPR it was reported with, from the
   * `resize` observer; undefined while the canvas is hidden or the browser lacks that box. `size()` sizes the bitmap by it.
   */
  private devicePixels: { width: number; height: number; cssWidth: number; cssHeight: number; dpr: number } | undefined;
  // Admission intent reported by `state().admission`: `enabled` after `enable()`, `blocked` once admission is refused or a
  // diagnosed fallback leaves GPU (only a new `enable()` reenters), `disabled` after `disable()`/`dispose()`. This is the
  // one record of intent; the renderer only counts cancellations. `admissionEpoch` lets `enable()` ignore a result that a
  // later `enable`/`disable`/`dispose` superseded.
  private admissionIntent: "disabled" | "enabled" | "blocked" = "disabled";
  private admissionEpoch = 0;
  private admissionReason = "Explicit enable required";
  // The code of the last refused admission, and the wait `enable({ whenVisible })` is in (#335).
  private admissionReasonCode: AdmissionReasonCode | undefined;
  private admissionWaiting: "visible" | undefined;
  private endStageWait: (() => void) | undefined;
  /** The adapter-owned `app-container`; root-relative layer geometry is measured against it. */
  private rootContainer: HTMLElement | undefined;
  /** Removes the current device-pixel-ratio media-query listener (see `watchDPR`). */
  private releaseDPR: (() => void) | undefined;
  /**
   * Pivots of layers whose animation was released with `freeze`: the source's own, instead of the layer's `origin`, so
   * the frozen pose stays in place (a tilt's perspective is centred on the pivot, so no x/y offset could stand in for
   * it). Kept until `setOrigin`, unenrollment or the layer's next ownership, which starts from a neutral transform, where
   * the pivot moves nothing.
   */
  private readonly frozenPivots = new Map<string, (size: { width: number; height: number }) => Point>();
  /** Per-layer leases for the `!important` neutral transform/opacity/origin written while GPU presents. */
  private readonly gpuDeclarations = new Map<string, DeclarationOwnership>();
  /**
   * Presentation properties an application rewrote while the runtime owned them. DOM presentation leaves
   * those untouched until the controller supplies a new transform; reported as `presentationOverrides`.
   */
  private readonly relinquishedDeclarations = new Map<string, ReturnType<DeclarationOwnership["restore"]>>();
  /**
   * Animation ownership per layer (`ownAnimation`, `ownCSSAnimation`, `ownCompiledAnimation`). `base` is the
   * transform restored when ownership ends; `check`/`restore`/`resources` come from CSS provenance and
   * `compiled` selects a build-generated program.
   */
  private readonly ownership = new Map<string, { lease: ReturnType<typeof prepareAnimation>; base: Transform; compiled?: CompiledAnimation; check?(): void; restore?(): void; resources?(): number }>();
  /** Managed native sources created by `createMotion`, whether or not they are currently owned. */
  private readonly motions = new Map<string, { source: Animation; handle: MotionHandle }>();
  /** Running declarative transitions (`transition`/`transitionGroup`), at most one per layer; built by `stageTransition`. */
  private readonly transitions = new Map<string, RunningTransition>();
  /** The one RAF that steps every transition waiting for a frame (`tickTransitions`); 0 when none is pending. */
  private transitionFrame = 0;
  /**
   * Set by `drawVerified` for the draw it makes: the renderer's first policy call in that draw takes the verdict of the
   * pass that ran just before it in the same synchronous run, and clears the flag. Never set across a callback.
   */
  private policyVerified = false;
  /**
   * Counters reported in `state().metrics`: full policy passes, owned-animation source checks, transient structure
   * observations held for the frame boundary (`deferredStructure`) and draws withheld meanwhile (`heldDraws`).
   */
  private readonly checks = { policyPasses: 0, ownershipChecks: 0, deferredStructure: 0, heldDraws: 0 };
  /**
   * Transient structure seen on the GPU and not decided yet: the reason (`Detached enrolled layer`, `Zero-sized
   * layer`) by layer id. See `observeStructure`.
   */
  private readonly pendingStructure = new Map<string, string>();
  /** Set while an observation waits for the frame boundary: no GPU frame is drawn and no native geometry applied. */
  private structureHeld = false;
  /** A reconcile or membership update was skipped while held; the frame that decides runs it. */
  private structureDeferredWork = false;
  /** The frame callback that decides held observations (`requestStructureFrame`); 0 when none is pending. */
  private structureFrame = 0;
  /**
   * Above 0 while one of the runtime's callbacks of the browser's rendering update runs (a frame callback, the resize
   * observer, a resize or scroll event, the native paint): nothing else runs before that frame is presented, so a
   * transient observation is decided there rather than held.
   */
  private rendering = 0;
  /** Shared RAF clock for owned animation playback and effect time; `clockTime` is the last tick's timestamp. */
  private clockFrame = 0;
  private clockTime: number | undefined;
  /** Active effect chain per layer: decorative (`setEffects`/`setRipple`) or a transition effect on an interactive layer. */
  private readonly effects = new Map<string, {
    values: EffectDescriptor[]; transition: boolean; finish(result: EffectResult): void;
    /** Validates and writes one parameter set per operation, asking for no draw (the handle's `update` does that). */
    write(parameters: readonly Record<string, number>[]): void;
    /** Set in the paint that uploaded the layer's changed content (`effectReleases`): the chain is drawn no more. */
    released?: boolean;
  }>();
  /**
   * Chains of layers that have gone (a completed `out`) and whose handle was cancelled while the layer's content had
   * changed but was not captured yet, per layer. The layer's texture still holds the content it left with, so the chain
   * goes on hiding it until the paint that uploads the new content: that paint draws without the chain.
   */
  private readonly effectReleases = new Map<string, { owner: { released?: boolean }; cancel(): void }>();
  /** Runs of effect transitions (`effectTransition`, `effectHandover`), at most one per layer: running, or holding a layer that has gone. */
  private readonly effectTransitions = new Map<string, RunningEffectTransition>();
  /** The one RAF that steps every running effect transition (`requestEffectTransitionFrame`); 0 when none is pending. */
  private effectTransitionFrame = 0;
  /** The frame time at which the shared clock stepped the effect transitions, so their own frame does not step them again. */
  private effectTransitionsStepped: number | undefined;
  /** Persistent material per layer (`setMaterial`), kept across DOM and GPU presentation. */
  private readonly materials = new Map<string, { value: MaterialDescriptor; finish(result: EffectResult): void }>();
  /** Last React-supplied transform per Surface, and one supplied while motion owned the layer. */
  private readonly reactTransforms = new Map<string, Transform>();
  private readonly deferredTransforms = new Map<string, Transform>();
  /** Set while a `requestReconcile` microtask is pending. */
  private reconcileQueued = false;
  /** Set by `update` until the `requestReconcile` microtask has checked the policy and presented them. */
  private updatesQueued = false;
  /** Environment inputs mirrored from listeners; reported as `state().environment`. */
  private readonly environment = { visible: !document.hidden, reducedMotion: this.reduced.matches, forcedColors: this.forced.matches };
  /** Ledger of runtime-owned observers, listeners, frames and owners; reported as `state().runtimeResources`. */
  private readonly resources = { mutationObservers: 1, resizeObservers: 2, environmentListeners: 0, controllerFrames: 0, visibilityWaiters: 0, stageWaits: 0, enrolledLayers: 0, animationOwners: 0, decorativeEffects: 0, transitionEffects: 0, materials: 0, nativeMotions: 0, declarativeMotions: 0 };

  /**
   * Validates options, creates the renderer (which validates the hosts and calls `options.mount`
   * synchronously, starting in ordinary DOM) and installs observers and listeners. Throws before mounting
   * on invalid options; GPU stays off until `enable()`.
   */
  constructor(private readonly options: RuntimeOptions) {
    if (options.admissionPolicy !== undefined && options.admissionPolicy !== "explicit") {
      throw new Error(options.admissionPolicy === "automatic"
        ? 'Admission policy "automatic" was removed in 0.8.0; it behaved like "explicit": omit the option'
        : "Admission policy must be explicit");
    }
    if (options.overlayHost && (!options.overlayHost.isConnected
      || options.overlayHost.ownerDocument !== options.ordinaryHost.ownerDocument
      || options.overlayHost.parentElement !== options.ordinaryHost.parentElement
      || [options.outputCanvas, options.ordinaryHost].includes(options.overlayHost)
      || options.overlayHost.childNodes.length)) throw new Error("Overlay must be an empty connected adapter-owned sibling outside the root");
    const budget = options.budgets;
    if (options.compiled) validateCompiledPrograms(options.compiled);
    if (budget && (!Number.isInteger(budget.layers) || budget.layers < 1 || budget.layers > MAX_LAYERS
      || !Number.isInteger(budget.pixels) || budget.pixels < 1)) throw new Error(`Invalid layer/pixel budgets; layer limit is 1..${MAX_LAYERS}`);
    // Root mutations dirty the containing layers' captures and invalidate cached structural policy. The
    // observer is also pointed at external ancestors' style/class later (see `refreshViewportGeometry`).
    this.mutation = new MutationObserver(records => this.mutated(records));
    // Observes the frame, every layer, the layers' ancestors up to the root and the output canvas's ancestors.
    // Observes the output canvas's device-pixel content box too, in the same callback, so a resize reconciles once with it.
    this.resize = new ResizeObserver(entries => this.inRendering(() => {
      this.recordDevicePixels(entries);
      if (this.stopped || !this.core) return;
      this.invalidatePolicy();
      // A non-default origin is a fraction of the layer size, and a content `transform-box` moves with the padding; ordinary
      // DOM bakes both into the CSS matrix, so a resize must rewrite that matrix.
      if (this.core.phase() !== "gpu" && this.core.phase() !== "admitting"
        && [...this.registry.values()].some(layer => layer.origin && layer.origin !== "top-left"
          || !layer.preserveStyles && contentTransformBox(getComputedStyle(layer.element)))) this.presentation("dom");
      this.reconcile();
      this.checkPolicy();
    }));
    // Created behind `resize`, so it is called after it: whatever that one has reconciled is left alone.
    this.borders = new ResizeObserver(() => this.inRendering(() => {
      if (this.stopped || this.core?.phase() !== "gpu" || !this.resizeWritten && this.sizeSignature() === this.admittedSize) return;
      this.invalidatePolicy();
      this.reconcile();
      this.checkPolicy();
    }));
    try {
      // The renderer pulls everything it needs from these callbacks, so the registry stays the single
      // source of layers, size and policy. `mount` runs inside this call, before `this.core` is assigned:
      // layers registered by the first commit present as DOM until `enable()`.
      this.core = createSurfaceRenderer({
        ...options,
        mount: container => {
          this.rootContainer = container;
          Object.assign(container.style, CONTAINER_STYLE);
          return options.mount(container, this);
        },
        layers: () => this.ordered().map(layer => ({
          id: layer.id, element: layer.element,
          matrix: () => this.domMatrix(layer),
          clip: matrix => this.viewportClip(layer, matrix),
          opacity: () => layer.transform.opacity ?? 1,
          effects: () => { const owner = this.effects.get(layer.id); return owner && !owner.released ? owner.values : []; },
          effectsEnabled: () => !this.reduced.matches,
          material: () => this.materials.get(layer.id)?.value,
          // Selects the build-generated program and its phase when a compiled CSS animation owns the layer.
          compiledMotion: () => {
            const owner = this.ownership.get(layer.id);
            return owner?.compiled ? { index: options.compiled!.animations.indexOf(owner.compiled),
              phase: owner.compiled.normalizeTime(owner.lease.playback.state().milliseconds), origin: this.origin(layer) } : undefined;
          },
          transform: () => layer.transform,
        })),
        size: () => this.size(),
        snapshot: work => this.withDrawGeometry(work),
        geometryRevision: () => this.geometryRevision,
        nativeOrigin: () => this.ownerContentOrigin,
        policy: boundary => this.rendererPolicy(boundary),
        // A draw withheld while a transient observation waits for the frame boundary (the frame that decides draws),
        // or superseded once it is decided: the reconcile held meanwhile runs first and draws the current state.
        held: () => {
          if (this.structureHeld) {
            this.checks.heldDraws++;
            this.structureDeferredWork = true;
            return true;
          }
          if (!this.structureDeferredWork) return false;
          this.structureDeferredWork = false;
          this.reconcile();
          return true;
        },
        // Called by the renderer when it moves the root: to the output canvas at admission ("gpu") and back
        // on recovery, disable or disposal ("dom"). DOM recovery also hands owned animations back.
        presentation: mode => {
          if (mode === "dom") { this.cancelTransitions("DOM recovery"); this.releaseStructure(); }
          this.cancelMotion();
          this.presentation(mode, true);
          if (mode === "gpu") this.admittedSize = this.sizeSignature();
        },
        isPaused: () => !this.environment.visible,
        captured: () => this.releaseCapturedEffects(),
        isMoving: () => this.moving,
        onInterrupt: () => this.cancelMotion(),
        onRecovery: reason => this.recovered(reason),
      });
    } catch (error) {
      this.mutation.disconnect();
      this.resize.disconnect();
      this.borders.disconnect();
      this.resources.mutationObservers = this.resources.resizeObservers = 0;
      throw error;
    }
    this.mutation.observe(this.core.container, { subtree: true, attributes: true, attributeOldValue: true, characterData: true, characterDataOldValue: true, childList: true });
    // The hosts' shared parent is the frame whose client size is the output size (see `size()`).
    this.resize.observe(options.ordinaryHost.parentElement!);
    // A browser without the device-pixel box (Safari) keeps the bitmap rounded from the frame size.
    try { this.resize.observe(options.outputCanvas, { box: "device-pixel-content-box" }); } catch { /* see `size()` */ }
    for (const layer of this.registry.values()) { this.resize.observe(layer.element); this.borders.observe(layer.element, { box: "border-box" }); }
    // Hiding pauses scheduling and motion without revoking GPU; showing resumes it and refreshes captures.
    this.listen(document, "visibilitychange", () => {
      this.environment.visible = !document.hidden;
      if (!this.environment.visible && this.drawFrame) {
        cancelAnimationFrame(this.drawFrame);
        this.drawFrame = 0;
        this.resources.controllerFrames--;
      }
      if (!this.environment.visible) this.core?.pause();
      if (!this.environment.visible) this.stopClock();
      // Hidden documents pause declarative motion; returning resumes it from the same progress.
      if (!this.environment.visible) for (const transition of this.transitions.values()) transition.pause();
      if (!this.environment.visible) { for (const transition of this.effectTransitions.values()) transition.pause(); this.releaseEffectTransitionFrame(); }
      if (this.environment.visible) {
        for (const waiter of this.visibilityWaiters) waiter.resolve();
        this.visibilityWaiters.clear();
        this.resources.visibilityWaiters = 0;
        this.invalidatePolicy();
        this.core?.resume();
        for (const transition of [...this.transitions.values()]) transition.resume();
        for (const transition of [...this.effectTransitions.values()]) transition.resume();
        this.requestDraw();
        this.startClock();
      }
    });
    // Reduced motion keeps GPU: controller motion stops, transitions jump to their end state, and owned
    // playback and effect time pause.
    this.listen(this.reduced, "change", () => {
      this.environment.reducedMotion = this.reduced.matches;
      if (this.reduced.matches) this.cancelMotion();
      if (this.reduced.matches) for (const transition of [...this.transitions.values()]) {
        try { transition.finish("completed", "Reduced motion"); }
        catch (error) { transition.finish("cancelled", String(error)); this.recover(`Reduced-motion completion failed: ${String(error)}`); }
      }
      // An effect transition jumps to its end as well.
      if (this.reduced.matches) for (const transition of [...this.effectTransitions.values()]) transition.complete("Reduced motion");
      if (this.reduced.matches) {
        for (const owner of this.ownership.values()) owner.lease.playback.pause();
        for (const effect of this.effects.values()) for (const value of effect.values) value.time.playing = false;
      }
      this.requestDraw();
    });
    // Forced colors changes painted content only, so every layer is recaptured.
    this.listen(this.forced, "change", () => {
      this.environment.forcedColors = this.forced.matches;
      this.core?.invalidate();
      this.requestDraw();
    });
    this.listen(window, "resize", () => this.inRendering(() => {
      this.invalidatePolicy();
      this.reconcile();
    }));
    // Structural policy is cached; these events can change its inputs without a DOM mutation.
    for (const type of ["animationstart", "animationcancel", "animationend", "transitionrun", "transitioncancel", "transitionend", "input", "focusin", "focusout"]) {
      this.listen(this.core.container, type, () => this.invalidatePolicy(), true);
    }
    // Scroll does not bubble, so both listeners capture.
    this.listen(this.core.container, "scroll", event => this.inRendering(() => { this.invalidatePolicy(); this.nativeScroll(event); }), true);
    // Document and external ancestor scrolling move the owner canvas and root together, so only the cached
    // owner-local projection is refreshed; captures and motion are left alone.
    this.listen(document, "scroll", event => this.inRendering(() => {
      this.invalidatePolicy();
      const target = event.target;
      if (this.core?.phase() === "gpu" && (target === document
        || target === this.options.outputCanvas || target instanceof HTMLElement && this.externalAncestors.has(target))) {
        this.reconcileProjection();
      }
    }), true);
    for (const type of ["compositionstart", "compositionupdate", "compositionend"]) {
      this.listen(this.core.container, type, event => this.nativeComposition(event));
    }
    this.watchDPR();
    this.removers.push(() => this.releaseDPR?.());
  }

  /** The enrolled layer containing a native event's target, or undefined when it is outside every layer. */
  private nativeEventLayer(event: Event) {
    const target = event.target;
    if (!(target instanceof Element) || !target.isConnected || !this.core?.container.contains(target)) return;
    const layer = [...this.registry.values()].find(layer => layer.element.isConnected
      && layer.element.hasAttribute("drawable") && layer.element.contains(target));
    return layer ? { target, layer } : undefined;
  }
  /**
   * Native scroll inside the root while GPU presents or admits. Scrolling the root, an ancestor of a layer
   * or a layer itself moves layer geometry and clips, so it reconciles; scrolling inside a layer only needs a
   * fresh capture. Any other scroll target is outside the supported viewport contract and recovers to DOM.
   */
  private nativeScroll(event: Event) {
    if (this.stopped || this.core?.phase() !== "gpu" && this.core?.phase() !== "admitting") return;
    const source = this.nativeEventLayer(event);
    if (!source) {
      if (event.target === this.rootContainer || event.target instanceof HTMLElement
        && [...this.registry.values()].some(layer => event.target instanceof HTMLElement && event.target.contains(layer.element))) {
        this.reconcile();
        this.core?.invalidate();
        return;
      }
      this.recover("Scroll target is outside the bounded adapter-owned viewport contract");
      return;
    }
    const kind = nativeScrollKind(source.target, source.layer.element);
    if (kind === "enrolled-viewport") {
      this.reconcile();
      this.core?.invalidate(source.target);
      return;
    }
    // A descendant viewport changes native contents/hits, not the enrolled boundary's transform.
    this.checkPolicy();
    this.core?.invalidate(source.target);
  }
  /**
   * IME composition keeps GPU only for an eligible input/textarea inside a layer, whose capture is refreshed;
   * composition anywhere else in the root recovers to DOM.
   */
  private nativeComposition(event: Event) {
    if (this.stopped || this.core?.phase() !== "gpu" && this.core?.phase() !== "admitting") return;
    const source = this.nativeEventLayer(event);
    if (!source || !nativeEditingControl(source.target)) {
      this.recover("Native composition target is outside the enrolled input/textarea editing contract");
      return;
    }
    this.checkPolicy();
    this.core?.invalidate(source.target);
  }
  /** The adapter-owned native overlay host, if one was supplied; `NativeOverlay` portals into it. */
  get overlayHost() { return this.options.overlayHost; }
  /** The stable adapter-owned container holding the React root; it moves between hosts, never remounts. */
  get container() { return this.renderer().container; }
  /** The renderer, or a throw while the mount callback is still running inside its creation. */
  private renderer() {
    if (!this.core) throw new Error("Runtime mount has not completed");
    return this.core;
  }
  /** Throws `Runtime is disposed` once disposal finished or the renderer reached its disposed phase. */
  private assertLive() { if (this.stopped || this.core?.phase() === "disposed") throw new Error("Runtime is disposed"); }
  /**
   * One draw's geometry (#333): the frame size and each layer's matrix and clips, measured once per draw rather than
   * by every step of it (the policy, the native geometry, the uniforms, the lights, the instrument frame). It exists
   * only while the renderer runs one draw or one paint's publication (`withDrawGeometry`), and anything that can
   * change what it holds clears it (`forgetDrawGeometry`): a policy invalidation (mutation, resize, scroll, membership,
   * presentation), a viewport refresh or a reconcile. A transform write replaces `layer.transform`, which each
   * entry is checked against.
   */
  private drawGeometry: DrawGeometry | undefined;
  /** Runs `work` (one draw or one paint's publication) with a draw geometry snapshot; a nested call shares it. */
  private withDrawGeometry<T>(work: () => T): T {
    if (this.drawGeometry) return work();
    this.drawGeometry = { matrices: new Map(), clips: new Map() };
    try { return work(); } finally { this.drawGeometry = undefined; }
  }
  /** Moves with everything that clears the draw geometry, across draws: the renderer's `geometryRevision`. */
  private geometryRevision = 0;
  /** Drops what the current draw measured so far; the rest of the draw measures again. */
  private forgetDrawGeometry() {
    this.geometryRevision++;
    if (this.drawGeometry) this.drawGeometry = { matrices: new Map(), clips: new Map() };
  }
  /**
   * Output frame size in CSS pixels plus the current DPR, and the output bitmap size in device pixels; the frame is the
   * hosts' shared parent. Read once per draw. The bitmap is the canvas's `devicePixelContentBoxSize`, so the browser
   * presents it without scaling, while that box was reported for this DPR and a CSS box within a pixel of the frame's
   * (it arrives with the resize itself, before paint). Otherwise, as on a hidden canvas or a browser without that box,
   * it is the frame size times DPR, rounded: at a fractional DPR that can be a device pixel off, which the browser
   * stretches to fit.
   */
  private size() {
    const kept = this.drawGeometry?.size;
    if (kept) return kept;
    const frame = this.options.ordinaryHost.parentElement!;
    const width = frame.clientWidth, height = frame.clientHeight, dpr = window.devicePixelRatio, device = this.devicePixels;
    // A box more than a device pixel off its CSS size times DPR is not the canvas's device pixels: emulated DPR
    // (DevTools, Playwright `deviceScaleFactor`) reports the CSS size there in the tested build.
    const exact = !!device && device.dpr === dpr && Math.abs(device.cssWidth - width) < 1 && Math.abs(device.cssHeight - height) < 1
      && Math.abs(device.width - device.cssWidth * dpr) <= 1 && Math.abs(device.height - device.cssHeight * dpr) <= 1;
    const size = { width, height, dpr,
      bitmapWidth: exact ? device.width : Math.round(width * dpr), bitmapHeight: exact ? device.height : Math.round(height * dpr) };
    if (this.drawGeometry) this.drawGeometry.size = size;
    return size;
  }
  /** Records the output canvas's device-pixel content box from a `resize` observation (see `size()`). */
  private recordDevicePixels(entries: ResizeObserverEntry[]) {
    const canvas = this.options.outputCanvas;
    const entry = entries.find(candidate => candidate.target === canvas);
    if (!entry) return;
    const device = entry.devicePixelContentBoxSize?.[0], css = entry.contentBoxSize?.[0];
    if (!device || !css || !device.inlineSize || !device.blockSize) { this.devicePixels = undefined; return; }
    // The boxes are logical: in a vertical writing mode the inline size is the height.
    const vertical = !getComputedStyle(canvas).writingMode.startsWith("horizontal");
    this.devicePixels = vertical
      ? { width: device.blockSize, height: device.inlineSize, cssWidth: css.blockSize, cssHeight: css.inlineSize, dpr: window.devicePixelRatio }
      : { width: device.inlineSize, height: device.blockSize, cssWidth: css.inlineSize, cssHeight: css.blockSize, dpr: window.devicePixelRatio };
  }
  /**
   * Everything that requires a full renderer reconcile (new capture extents or passes) rather than a redraw:
   * frame size, DPR, registry revision and each layer's order, size and position.
   */
  private sizeSignature() {
    return JSON.stringify({ ...this.size(), revision: this.revision,
      layers: this.ordered().map(layer => [layer.id, layer.element.offsetWidth, layer.element.offsetHeight, this.origin(layer)]) });
  }
  /** Layers in DOM order, which is both GPU paint order and native hit order. */
  private ordered() {
    return [...this.registry.values()].sort((a, b) =>
      a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
  }
  /**
   * Layer-to-canvas matrix for `transform` (default: the layer's current one),
   * pivoted around the layer's static origin, or its owned or frozen animation's. `placed: false` omits the laid-out
   * position, giving the CSS `transform` used by ordinary DOM presentation. CSS applies that one about the element's
   * `transform-origin: 0 0`, which is the corner of its `transform-box`, so its pivot is measured from there.
   */
  private matrix(layer: LayerDefinition, transform: Transform = layer.transform, placed = true) {
    // Within a draw, the layer's own placed matrix is measured once (see `drawGeometry`).
    const snapshot = placed && transform === layer.transform ? this.drawGeometry : undefined;
    const kept = snapshot?.matrices.get(layer);
    if (kept && kept.transform === transform && kept.origin === layer.origin) return kept.value;
    // An owned layer pivots about its source animation's own transform origin, as CSS does; a frozen one still does.
    const box = { width: layer.element.offsetWidth, height: layer.element.offsetHeight };
    const around = (this.ownership.get(layer.id)?.lease.pivot ?? this.frozenPivots.get(layer.id))?.(box) ?? pivot(layer.origin, box);
    const corner = placed ? undefined : transformBox(layer.element, box);
    const value = canonical(transform, placed ? this.origin(layer) : undefined, corner ? { x: around.x - corner.x, y: around.y - corner.y } : around);
    snapshot?.matrices.set(layer, { transform, origin: layer.origin, value });
    return value;
  }
  /** The layer's placed matrix as a `DOMMatrix`, built once per draw. Its users never change it in place. */
  private domMatrix(layer: LayerDefinition): DOMMatrix {
    const value = this.matrix(layer);
    const kept = this.drawGeometry?.matrices.get(layer);
    if (kept?.value === value) return kept.dom ??= new DOMMatrix(Array.from(value));
    return new DOMMatrix(Array.from(value));
  }
  /**
   * The layer's laid-out position in root (canvas content) coordinates, net of ancestor scroll offsets;
   * cached by `refreshViewportGeometry`, measured directly before the first refresh.
   */
  private origin(layer: LayerDefinition) {
    return this.viewportGeometry.get(layer.element)?.origin ?? scrollOrigin(layer.element, this.rootContainer!);
  }
  /** Ancestors of the output canvas, observed for style/class changes and matched against scroll targets. */
  private externalAncestors = new Set<HTMLElement>();
  /** Output canvas border plus padding offset; native geometry is registered relative to its border box. */
  private ownerContentOrigin = { x: 0, y: 0 };
  /** Output canvas content-box size, compared with the frame by `canvasBoundsFrame`. */
  private ownerContentSize = { width: 0, height: 0 };
  /** Re-measures cached viewport geometry and redraws after document or external ancestor scrolling. */
  private reconcileProjection() {
    if (this.stopped || this.core?.phase() !== "gpu" || this.holdStructure()) return;
    try {
      this.refreshViewportGeometry();
      this.core.draw();
    } catch (error) {
      console.error("Underglass viewport projection failed", error);
      this.recover(`Native/GPU viewport projection failed: ${String(error)}`);
    }
  }
  /**
   * Per-layer cached geometry in root coordinates: `origin` and `extent` of the layer, `clip` intersected
   * from clipping ancestors, `own` for the layer's own overflow clip (layer-local), whether its content
   * overflows, and an `error` when an ancestor chain is outside the supported viewport contract.
   */
  private viewportGeometry = new WeakMap<HTMLElement, { origin: { x: number; y: number }; extent: { width: number; height: number }; clip?: ViewportRect; own?: ViewportRect; overflowing?: boolean; error?: string }>();
  /** Elements resize-observed as ancestors of a layer, or as the output canvas and its ancestors. */
  private viewportAncestors = new Set<HTMLElement>();
  /**
   * Recomputes `viewportGeometry`, the output canvas content box and the observed ancestor sets. It does
   * not throw for unsupported ancestor chains; it records them as errors that `viewportClip` throws later.
   */
  private refreshViewportGeometry() {
    this.forgetDrawGeometry();
    const ancestors = new Set<HTMLElement>();
    const external = new Set<HTMLElement>();
    const owner = this.options.outputCanvas;
    const ownerStyle = getComputedStyle(owner);
    this.ownerContentOrigin = canvasContentOrigin(owner, ownerStyle);
    this.ownerContentSize = this.measureOwnerContent(ownerStyle);
    let externalError: string | undefined;
    // Overflow on the root element, and the body's when it propagates, applies to the viewport,
    // which always clips; it is no clip of an ancestor box. Modal scroll locks set it on one axis.
    const root = owner.ownerDocument.documentElement, rootStyle = getComputedStyle(root);
    const viewportOverflow = (node: HTMLElement) => node === root
      || node === owner.ownerDocument.body && rootStyle.overflowX === "visible" && rootStyle.overflowY === "visible";
    // The output canvas and its ancestors up to the document. The browser moves and clips the canvas with
    // its root together, so these only need to stay untransformed, LTR, unzoomed and rectangular.
    for (let node: HTMLElement | null = owner; node; node = node.parentElement) {
      ancestors.add(node);
      if (node !== owner) external.add(node);
      const style = getComputedStyle(node);
      if (style.transform !== "none" || style.rotate !== "none" || style.scale !== "none" || style.translate !== "none") {
        externalError = "Transformed external viewport ancestors are outside the axis-aligned framework contract";
      }
      if (style.direction !== "ltr" || style.writingMode !== "horizontal-tb" || Number(style.zoom) !== 1) {
        externalError = "RTL, writing mode or zoom is outside the bounded external viewport contract";
      }
      if (!viewportOverflow(node) && (style.overflowX === "visible") !== (style.overflowY === "visible")) {
        externalError = "Single-axis visible/clip external overflow is outside the bounded rectangular viewport contract";
      }
    }
    if ([...external].some(node => !this.externalAncestors.has(node))
      || [...this.externalAncestors].some(node => !external.has(node))) {
      // MutationObserver has no per-target unobserve: re-observe the root plus the new external chain.
      this.mutation.disconnect();
      this.mutation.observe(this.core!.container, { subtree: true, attributes: true, attributeOldValue: true, characterData: true, characterDataOldValue: true, childList: true });
      for (const node of external) this.mutation.observe(node, { attributes: true, attributeOldValue: true, attributeFilter: ["style", "class"] });
      this.mutation.observe(owner, { attributes: true, attributeOldValue: true, attributeFilter: ["style", "class"] });
    }
    this.externalAncestors = external;
    for (const layer of this.registry.values()) {
      const origin = scrollOrigin(layer.element, this.rootContainer!);
      let clip: ViewportRect | undefined, own: ViewportRect | undefined, overflowing = false, error = externalError;
      for (let node: HTMLElement | null = layer.element; node; node = node.parentElement) {
        if (node !== layer.element) ancestors.add(node);
        const style = getComputedStyle(node);
        if ((style.overflowX === "visible") !== (style.overflowY === "visible")) {
          error = "Single-axis visible/clip overflow is outside the bounded rectangular viewport contract";
        }
        if (node !== layer.element && (style.transform !== "none" || style.rotate !== "none" || style.scale !== "none" || style.translate !== "none")) {
          error = "Transformed viewport ancestors are outside the axis-aligned framework contract";
        }
        if (style.overflowX !== "visible" || style.overflowY !== "visible") {
          const at = node === layer.element ? origin : node === this.rootContainer
            ? { x: 0, y: 0 } : scrollOrigin(node, this.rootContainer!);
          const rect = { x: at.x + node.clientLeft, y: at.y + node.clientTop,
            width: node.clientWidth, height: node.clientHeight };
          if (node === layer.element) {
            own = { x: 0, y: 0, width: node.offsetWidth, height: node.offsetHeight };
            overflowing = node.scrollWidth > node.clientWidth || node.scrollHeight > node.clientHeight;
          }
          else clip = clip ? intersectViewport(clip, rect) : rect;
        }
        if (node === this.rootContainer) break;
      }
      this.viewportGeometry.set(layer.element, { origin, extent: { width: layer.element.offsetWidth, height: layer.element.offsetHeight }, clip, own, overflowing, error });
    }
    for (const node of this.viewportAncestors) if (!ancestors.has(node)) this.resize.unobserve(node);
    for (const node of ancestors) if (!this.viewportAncestors.has(node)) this.resize.observe(node);
    this.viewportAncestors = ancestors;
  }
  /**
   * The clip the renderer applies to a layer, in layer-local coordinates, or undefined when no clip is needed
   * (fully inside the frame with no clipping ancestor, or a rotated layer with no own overflow clip). Throws the
   * geometry error recorded by `refreshViewportGeometry` for unsupported ancestor chains, which the policy check
   * turns into a recovery, and for rotated layers whose clipped content overflows.
   */
  private viewportClip(layer: LayerDefinition, matrix?: DOMMatrixReadOnly): ViewportRect | undefined {
    const snapshot = this.drawGeometry;
    if (!snapshot) return this.measureClip(layer, matrix);
    // Within a draw, one clip per layer and matrix: the policy asks with the layer's matrix, the native geometry, the
    // uniforms and the lights with it shifted to the native origin. A throw is kept and thrown again.
    const applied = matrix ?? this.domMatrix(layer);
    let entries = snapshot.clips.get(layer);
    if (!entries) snapshot.clips.set(layer, entries = []);
    const kept = entries.find(entry => sameMatrix(entry.matrix, applied));
    if (kept) { if (kept.failed) throw kept.error; return kept.value; }
    try {
      const value = this.measureClip(layer, applied);
      entries.push({ matrix: applied, value, failed: false });
      return value;
    } catch (error) {
      entries.push({ matrix: applied, error, failed: true });
      throw error;
    }
  }
  /** `viewportClip` measured now. */
  private measureClip(layer: LayerDefinition, matrix?: DOMMatrixReadOnly): ViewportRect | undefined {
    const geometry = this.viewportGeometry.get(layer.element);
    if (geometry?.error) throw new Error(geometry.error);
    let clip = geometry?.clip;
    const { width, height } = this.size();
    const frame = { x: 0, y: 0, width, height };
    const applied = matrix ?? this.domMatrix(layer);
    if (!clip && !geometry?.own && geometry && viewportContains(applied, geometry.extent, frame)) return;
    // A rotated/skewed layer has no axis-aligned local frame clip. With no clipping
    // ancestor, the output canvas content box already bounds its GPU pixels and,
    // as proven at admission, its native hits, so only its own overflow clip remains.
    if (!clip && geometry && !axisAligned(applied) && this.canvasBoundsFrame()) {
      // A tilted layer has no rectangular clip at all (crbug.com/573454036, WICG html-in-canvas#186): only its own
      // box, uncut, has exact hits.
      if (!applied.is2D && geometry.own) throw new Error("Tilted layers with clipped content require a flat transform until projective canvasClip hit testing is fixed (WICG html-in-canvas#186)");
      // Chromium hit-tests a rotated canvasClip by its canvas-space bounding box (crbug.com/573454036), so a
      // clipped-away overflow would stay clickable; refuse rather than mismatch hits.
      if (geometry.own && geometry.overflowing) throw new Error("Rotated layers with clipped overflowing content require ordinary DOM");
      return geometry.own;
    }
    clip = clip ? intersectViewport(clip, frame) : frame;
    if (!applied.is2D) throw new Error("Tilted layers inside a clipping viewport require a flat transform until projective canvasClip hit testing is fixed (WICG html-in-canvas#186)");
    const local = localViewport(applied, clip);
    return geometry?.own ? intersectViewport(local, geometry.own) : local;
  }
  /** The output canvas's content-box size, measured now. */
  private measureOwnerContent(style = getComputedStyle(this.options.outputCanvas)) {
    const owner = this.options.outputCanvas;
    return { width: owner.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
      height: owner.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) };
  }
  /**
   * The canvas content box is the frame, and admission proved native hits stop at its edge. The frame's size is read now, the
   * canvas's was read by the last `refreshViewportGeometry`: a check between a resize and the reconcile that follows it (the
   * mutation's own check, a clock frame before the resize observer) sees the new frame beside the old canvas. So two sizes that
   * differ are compared again with the canvas measured now, and only a canvas that does not end where the frame does is refused.
   */
  private canvasBoundsFrame() {
    if (!this.core?.frameBounded()) return false;
    const { width, height } = this.size();
    const same = (content: { width: number; height: number }) => Math.abs(content.width - width) < 0.5 && Math.abs(content.height - height) < 0.5;
    return same(this.ownerContentSize) || same(this.ownerContentSize = this.measureOwnerContent());
  }
  /** GPU presentation owns the layer's transform/opacity/origin with important declarations. */
  private presentLayerGPU(layer: LayerDefinition) {
    let lease = this.gpuDeclarations.get(layer.id);
    if (!lease) {
      lease = this.ownership.get(layer.id)?.lease.presentation ?? new DeclarationOwnership(layer.element);
      this.gpuDeclarations.set(layer.id, lease);
    }
    lease.write("transform-origin", "0 0", "important");
    lease.write("transform", "none", "important");
    lease.write("opacity", "1", "important");
  }
  /**
   * Moves every layer's declarations to the given presentation. `"gpu"` writes the neutral important
   * declarations (the canvas draws the transform). `"dom"` releases those leases and writes the inline CSS
   * matrix and opacity, except for `preserveStyles` layers and animation-owned layers and for properties an
   * application rewrote meanwhile (`relinquishedDeclarations`). With `releaseOwnership` it also hands owned
   * animations back. Switching to `"dom"` always finishes all decorative effects, since ordinary DOM only shows
   * the original.
   */
  private presentation(mode: "dom" | "gpu", releaseOwnership = false) {
    this.invalidatePolicy();
    this.markCanvases(mode === "gpu");
    const restored = new Map<string, ReturnType<DeclarationOwnership["restore"]>>();
    const owned = new Set(this.ownership.keys());
    if (mode === "dom") {
      for (const [id, lease] of this.gpuDeclarations) {
        const lost = lease.restore();
        restored.set(id, lost);
        if (lost.size && this.registry.has(id)) this.relinquishedDeclarations.set(id, lost);
      }
      this.gpuDeclarations.clear();
      if (releaseOwnership) this.restoreOwnership();
    }
    for (const layer of this.registry.values()) {
      if (mode === "gpu") {
        this.presentLayerGPU(layer);
      } else if (layer.preserveStyles || owned.has(layer.id)) {
        continue;
      } else {
        const lost = restored.get(layer.id) ?? this.relinquishedDeclarations.get(layer.id);
        if (!lost?.has("transform-origin")) layer.element.style.setProperty("transform-origin", "0 0");
        if (!lost?.has("transform")) layer.element.style.setProperty("transform", cssMatrix(this.matrix(layer, layer.transform, false)));
        if (!lost?.has("opacity")) layer.element.style.setProperty("opacity", String(layer.transform.opacity ?? 1));
      }
    }
    if (mode === "dom") {
      for (const effect of [...this.effects.values()]) effect.finish(this.disposalRequested
        ? { status: "disposed", reason: "Runtime disposed" }
        : { status: "fallback", reason: "Ordinary DOM uses static original decoration" });
    }
  }
  /**
   * Presentation-contract check, called on every drawn frame. Ownership and
   * transform-dependent geometry are checked on every call; DOM/style-derived
   * structure is cached until a mutation, resize, scroll, animation, input or
   * membership event invalidates it, so steady GPU frames do not force style reads.
   *
   * `applied`: layers whose owned animation the caller has just applied in the same synchronous run (`lease.tick`
   * returned true). That ran the source check, set the source's time (and the expected time with it) and called the
   * host's `apply`, which ran the CSS provenance check and wrote `layer.transform` only (the clock and `advance` run on
   * the GPU, where `apply` writes no declaration). Nothing either check reads has changed since, so neither is
   * repeated for those layers; everything else is checked as always.
   *
   * A layer that is detached or zero-sized is transient structure on the GPU: `observeStructure` decides it at the frame
   * boundary, and until then the pass returns no reason and holds (`structureHeld`), so nothing is drawn.
   */
  private policy(gpuGeometry = true, applied?: ReadonlySet<string>): string | undefined {
    this.checks.policyPasses++;
    for (const layer of this.registry.values()) {
      try {
        const owner = this.ownership.get(layer.id);
        if (!applied?.has(layer.id)) { owner?.check?.(); owner?.lease.check(); }
        this.transitions.get(layer.id)?.lease.check(); this.gpuDeclarations.get(layer.id)?.check();
      }
      catch (error) { return `CSS ownership validation failed: ${String(error)}`; }
    }
    const phase = this.core?.phase();
    if (!this.structuralPolicy || this.structuralPolicy.phase !== phase) this.structuralPolicy = { phase, ...this.structuralViolation() };
    if (this.structuralPolicy.reason) return this.structuralPolicy.reason;
    const transient = this.observeStructure(this.structuralPolicy.transient);
    if (transient) return transient;
    // Held: nothing is drawn or placed until the frame boundary, whose pass checks the geometry below.
    // GPU clip/extent geometry only constrains GPU presentation; ordinary DOM clips natively.
    if (!gpuGeometry || this.structureHeld) return undefined;
    const { width, height } = this.size();
    for (const layer of this.registry.values()) {
      const matrix = this.matrix(layer);
      let viewport: ViewportRect | undefined;
      try { viewport = this.viewportClip(layer); }
      catch (error) { return String(error); }
      const { offsetWidth: w, offsetHeight: h } = layer.element;
      const corners = [[0, 0], [w, 0], [0, h], [w, h]];
      let outside: boolean;
      try {
        outside = corners.some(([x, y]) => { const p = project(matrix, { x: x!, y: y! }); return p.x < 0 || p.y < 0 || p.x > width || p.y > height; });
      } catch (error) { return `${String(error)}: ${layer.id}`; }
      if (outside && !viewport && !this.canvasBoundsFrame()) return `Transformed layer requires unsupported outer clipping: ${layer.id}`;
      // A tilted layer needs browser-proven projective hit testing (admission's projective witnesses).
      if (tilted(layer.transform) && this.core?.phase() === "gpu" && !this.renderer().projectiveHits()) {
        return `Tilted layers require proven projective native hit testing: ${layer.id}${this.renderer().projectiveCovered() ? "; a page element covers the stage wherever the proof could be made" : ""}`;
      }
    }
    return undefined;
  }
  /**
   * The renderer's `policy` callback (draws, paints, admission). Inside a draw made by `drawVerified` the first call
   * takes the verdict of the pass that ran just before that draw, in the same synchronous run; every other call is a
   * full pass. `boundary`: the call is the native paint's, the last callback before the frame is presented, so a
   * transient observation is decided there; when that leaves nothing pending, the work held meanwhile runs before
   * the paint publishes.
   */
  private rendererPolicy(boundary = false) {
    if (this.policyVerified) {
      this.policyVerified = false;
      return undefined;
    }
    if (!boundary) return this.policy();
    return this.inRendering(() => {
      const reason = this.policy();
      if (!reason && this.structureDeferredWork && !this.structureHeld) { this.structureDeferredWork = false; this.reconcile(); }
      return reason;
    });
  }
  /** Runs `callback` as part of the browser's rendering update (`rendering`). */
  private inRendering<T>(callback: () => T): T {
    this.rendering++;
    try { return callback(); } finally { this.rendering--; }
  }
  /**
   * Draws after the caller's own policy pass found no violation, with nothing run in between: the draw's pass would
   * see the same inputs, so it takes that verdict (`rendererPolicy`). The flag is cleared however the draw ends.
   */
  private drawVerified() {
    this.policyVerified = true;
    try { this.renderer().draw(); } finally { this.policyVerified = false; }
  }
  /**
   * A frame's policy pass and, when it finds no violation, the draw that takes its verdict (`drawVerified`), as part
   * of the rendering update. Both read one draw geometry (#333): nothing runs between them. Returns the violation.
   */
  private policyThenDraw(applied?: ReadonlySet<string>): string | undefined {
    return this.inRendering(() => this.withDrawGeometry(() => {
      const reason = this.policy(true, applied);
      if (!reason) this.drawVerified();
      return reason;
    }));
  }
  /** Cached result of `structuralViolation()` for one renderer phase; cleared by `invalidatePolicy()`. */
  private structuralPolicy: { phase: string | undefined; reason: string | undefined; transient: ReadonlyMap<string, string> } | undefined;
  /** Drops the cached structural policy so the next `policy()` call re-reads DOM and style. */
  private invalidatePolicy() { this.structuralPolicy = undefined; this.forgetDrawGeometry(); }
  /**
   * Style- and DOM-derived checks on every layer. Two kinds:
   * - **Capability and contract** checks (editable/top-layer content, effects on non-decorative content, competing
   *   animations, content beyond the capture bounds, presentation declarations, stacking): the first one found is the
   *   diagnosed `reason`, decided at once.
   * - **Transient structure** (`transientReason`: a detached or zero-sized layer), a state a framework commit passes
   *   through: every such layer is listed in `transient` and `policy()` decides them at the frame boundary
   *   (`observeStructure`). The checks of a detached layer stop there (it has no computed style); a zero-sized one
   *   is checked on, so content it lets overflow is still a reason at once.
   *
   * Content beyond the capture bounds is a safety guard kept immediate: its native hits would land on content the
   * capture does not hold, and no commit has been shown to pass through it for one task. `z-index` is a contract
   * exit: the canvas paints and hit-tests layers in DOM order, and a stacking order of its own would put the hits of
   * one layer over the pixels of another. Expensive, so `policy()` caches it.
   */
  private structuralViolation(): { reason: string | undefined; transient: ReadonlyMap<string, string> } {
    const phase = this.core?.phase();
    const transient = new Map<string, string>();
    const violation = (reason: string) => ({ reason, transient });
    const nativeBoundary = '[contenteditable]:not([contenteditable="false" i]), dialog, [popover]';
    const sources = new Set<Animation>([...this.motions.values()].map(motion => motion.source));
    for (const layer of this.registry.values()) {
      if (layer.element.isContentEditable || layer.element.matches(nativeBoundary) || layer.element.querySelector(nativeBoundary)) {
        return violation("Editable/top-layer boundaries require DOM or the explicit NativeOverlay boundary");
      }
      // Transition effects hold their layer's content inert themselves and end if it becomes interactive.
      const effect = this.effects.get(layer.id);
      if (effect && !effect.transition && !decorative(layer.element)) return violation(`Effects are decorative/inert only: ${layer.id}; ordinary DOM required`);
      // Descendant animations repaint native content and are captured by the paint
      // event; only animations of the boundary's own GPU-owned presentation conflict.
      if (layer.element.getAnimations().some(animation => !sources.has(animation) && animatesPresentation(animation))) {
        return violation(`Unowned/overlapping CSS/WAAPI animation requires explicit adapter: ${layer.id}`);
      }
      const structure = this.transientReason(layer);
      if (structure) {
        transient.set(layer.id, structure);
        if (!layer.element.isConnected) continue;
      }
      const style = getComputedStyle(layer.element);
      if ((layer.element.scrollWidth > layer.element.clientWidth || layer.element.scrollHeight > layer.element.clientHeight)
        && style.overflowX === "visible" && style.overflowY === "visible") {
        return violation(`Content extends beyond enrolled capture bounds: ${layer.id}; ordinary DOM required`);
      }
      if (layer.preserveStyles && !this.ownership.has(layer.id) && !this.transitions.has(layer.id) && phase === "dom"
        && (style.transform !== "none" || style.opacity !== "1" || style.translate !== "none" || style.rotate !== "none" || style.scale !== "none")) {
        return violation(`Existing presentation needs explicit animation ownership or neutral styles: ${layer.id}`);
      }
      if ((phase === "gpu" || phase === "admitting")
        && (style.transform !== "none" || style.opacity !== "1" || style.transformOrigin !== "0px 0px"
          || style.translate !== "none" || style.rotate !== "none" || style.scale !== "none")) {
        return violation(`Exclusive GPU presentation declarations were changed: ${layer.id}; ordinary DOM required`);
      }
      if (style.zIndex !== "auto" && style.zIndex !== "0") {
        return violation("Custom stacking/clipping requires ordinary DOM");
      }
    }
    return { reason: undefined, transient };
  }
  /** Why a layer is transient structure (it left the document, or it or its typed layout has no area), or undefined. */
  private transientReason(layer: LayerDefinition) {
    if (!layer.element.isConnected) return `Detached enrolled layer: ${layer.id}`;
    if (layer.layout.width === 0 || layer.layout.height === 0 || !layer.element.offsetWidth || !layer.element.offsetHeight) return `Zero-sized layer: ${layer.id}`;
    return undefined;
  }
  /**
   * Decides transient structure (`transientReason`) on the GPU. A layer detached from the document or without area is a
   * state a framework commit passes through: React removes an element before a passive effect releases its enrollment,
   * a later effect gives a collapsed layer its size back, a `key` swap remounts an id. It is not a verdict at once.
   * A check made in a task (a mutation, a commit's `update`, a membership change) records each such layer and holds
   * (`structureHeld`): no GPU frame is drawn and no native geometry applied, and a frame callback is asked for
   * (`requestStructureFrame`). The verdict is taken at the frame boundary: by the first check made in a callback of the
   * browser's rendering update (`rendering`: that frame callback, any other frame callback of the runtime, the resize
   * observer, a resize or scroll event, the native paint), where nothing can change the state before the frame is
   * presented. A layer released by then has left membership and is forgotten; one that is still detached or
   * zero-sized returns its reason, the same reason as before, so it falls back in the first frame after the task
   * that made it. A hold made in a task ends at the next rendering update's frame callbacks, before its paint; one
   * made by the page's own callback inside a rendering update (its frame callback writing the DOM) ends at that
   * update's native paint, which core asks for with every mutation. So no frame is presented while a check holds:
   * the canvas keeps showing the frame presented before, which is still the frame on screen, and no frame shows the
   * undecided state.
   *
   * Outside the GPU phase (admission, ordinary DOM) the first reason is returned at once, as before.
   */
  private observeStructure(current: ReadonlyMap<string, string>): string | undefined {
    this.structureHeld = false;
    if (this.core?.phase() !== "gpu" || this.rendering) {
      this.pendingStructure.clear();
      return current.values().next().value;
    }
    for (const id of [...this.pendingStructure.keys()]) if (!current.has(id)) this.pendingStructure.delete(id);
    if (!current.size) return undefined;
    for (const [id, reason] of current) {
      if (!this.pendingStructure.has(id)) this.checks.deferredStructure++;
      this.pendingStructure.set(id, reason);
    }
    this.structureHeld = true;
    this.requestStructureFrame();
    return undefined;
  }
  /**
   * Before native geometry is applied on the GPU (a reconcile, a membership change, a projection): checks transient
   * structure as a policy pass would, reading only membership and size. True when the caller must not apply it now:
   * the observation was decided (recovery has started) or is held, and then the frame that decides runs the held work.
   */
  private holdStructure() {
    const current = new Map<string, string>();
    for (const layer of this.registry.values()) {
      const reason = this.transientReason(layer);
      if (reason) current.set(layer.id, reason);
    }
    if (!current.size && !this.pendingStructure.size) { this.structureHeld = false; return false; }
    const reason = this.observeStructure(current);
    if (reason) { this.recover(reason); return true; }
    if (!this.structureHeld) return false;
    this.structureDeferredWork = true;
    return true;
  }
  /**
   * Asks for the frame callback that decides held observations: a fresh policy pass in the next rendering update,
   * before anything of it is presented, which recovers with the reason of a layer that is still detached or
   * zero-sized, or otherwise runs the reconcile held meanwhile (which draws the frame).
   */
  private requestStructureFrame() {
    if (this.structureFrame || this.stopped) return;
    this.resources.controllerFrames++;
    this.structureFrame = requestAnimationFrame(this.timed(() => {
      this.structureFrame = 0;
      this.resources.controllerFrames--;
      if (this.stopped || this.core?.phase() !== "gpu") return;
      this.invalidatePolicy();
      const reason = this.policy();
      if (reason) { this.recover(reason); return; }
      if (this.structureDeferredWork) { this.structureDeferredWork = false; this.reconcile(); }
    }));
  }
  /** Forgets held observations and their frame (recovery, disable, disposal): ordinary DOM presents the state as it is. */
  private releaseStructure() {
    this.pendingStructure.clear();
    this.structureHeld = false;
    this.structureDeferredWork = false;
    if (this.structureFrame) {
      cancelAnimationFrame(this.structureFrame);
      this.structureFrame = 0;
      this.resources.controllerFrames--;
    }
  }
  /** The author's own `content` attribute (null: none) of every canvas core has marked; a WeakMap, so a detached canvas is not kept alive. */
  private canvasOriginals = new WeakMap<HTMLCanvasElement, string | null>();
  /** The canvases currently marked, weakly (iteration order is insertion order). */
  private markedCanvases = new Set<WeakRef<HTMLCanvasElement>>();
  private canvasRefs = new WeakMap<HTMLCanvasElement, WeakRef<HTMLCanvasElement>>();
  /**
   * HTML-in-Canvas captures a nested `<canvas>` only when the canvas is itself `content="drawable"` (issue #184; otherwise it is the
   * layer background unless it is the first thing in its layer). While GPU presents (`active`, default: the phase is `gpu` or `admitting`)
   * every `<canvas>` inside an enrolled layer gets the mark, at admission, when one is added later and when a layer is registered; the
   * author's value is remembered and restored when GPU ends or the canvas leaves every layer (a layer released, the canvas moved or
   * removed). A value the author (or a framework) writes while GPU presents replaces the remembered one and is overwritten by the mark.
   * Not marked: a canvas that hosts drawable children or sits inside one (nested HTML-in-Canvas draws its own subtree), and canvases in
   * shadow roots (`querySelectorAll` and the observer do not reach them; the author marks those, `core-canvas-content.test.mjs`). One attribute write per canvas per marking event. The mark changes neither the
   * canvas's layout, context, bitmap, `toDataURL` nor hits (`tests/browser/core-canvas-content.test.mjs`).
   */
  private markCanvases(active = this.core?.phase() === "gpu" || this.core?.phase() === "admitting") {
    const live = new Set<HTMLCanvasElement>();
    if (active) {
      for (const layer of this.registry.values()) {
        for (const canvas of layer.element.querySelectorAll("canvas")) {
          const outer = canvas.parentElement?.closest("canvas");
          if ((outer && layer.element.contains(outer)) || canvas.querySelector("[drawable]")) continue;
          live.add(canvas);
          const current = canvas.getAttribute("content");
          if (current === "drawable" && this.canvasOriginals.has(canvas)) continue;
          // First mark, or the author changed the value while GPU presents: remember what the author has now.
          if (current !== "drawable" || !this.canvasOriginals.has(canvas)) this.canvasOriginals.set(canvas, current);
          if (!this.canvasRefs.has(canvas)) { const ref = new WeakRef(canvas); this.canvasRefs.set(canvas, ref); this.markedCanvases.add(ref); }
          if (current !== "drawable") canvas.setAttribute("content", "drawable");
        }
      }
    }
    for (const ref of this.markedCanvases) {
      const canvas = ref.deref();
      if (!canvas) { this.markedCanvases.delete(ref); continue; }
      if (live.has(canvas)) continue;
      this.markedCanvases.delete(ref);
      this.canvasRefs.delete(canvas);
      const original = this.canvasOriginals.get(canvas) ?? null;
      this.canvasOriginals.delete(canvas);
      if (original === "drawable" || canvas.getAttribute("content") !== "drawable") continue;
      if (original === null) canvas.removeAttribute("content"); else canvas.setAttribute("content", original);
    }
  }
  /** Runs `policy()` and recovers to DOM with its reason when it reports a violation. Idle ordinary DOM is skipped. */
  private checkPolicy() {
    if (this.core?.phase() === "dom" && !this.ownership.size) return;
    const policy = this.policy();
    if (policy) this.recover(policy);
  }
  /**
   * Renderer callback after a diagnosed recovery: records the reason and marks admission blocked until an explicit
   * `enable()`, under either policy. An explicit `disable()`/`dispose()` has already set its own intent.
   */
  private recovered(reason: string) {
    if (this.admissionIntent !== "enabled" || this.stopped || this.disposalRequested) return;
    this.admissionReason = reason;
    this.admissionIntent = "blocked";
  }
  /** Starts a diagnosed fallback to ordinary DOM without awaiting it; a failing recovery is logged and reported. */
  private recover(reason: string) {
    if (this.stopped || !this.core) return;
    void this.core.recover(reason).catch(error => {
      console.error("Underglass recovery failed", error);
      this.options.onStatus?.(`Underglass recovery failed: ${String(error)}`);
    });
  }
  /** Adds a listener and registers its removal for `dispose()`, keeping the resource ledger in step. */
  private listen(target: EventTarget, name: string, callback: EventListener, capture = false) {
    target.addEventListener(name, callback, capture);
    this.resources.environmentListeners++;
    this.removers.push(() => {
      target.removeEventListener(name, callback, capture);
      this.resources.environmentListeners--;
    });
  }
  /**
   * A `resolution` media query only matches one exact DPR, so each change reconciles and re-arms the watch
   * for the new value.
   */
  private watchDPR() {
    this.releaseDPR?.();
    const query = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    const listener = () => {
      this.reconcile();
      this.watchDPR();
    };
    query.addEventListener("change", listener);
    this.resources.environmentListeners++;
    this.releaseDPR = () => {
      query.removeEventListener("change", listener);
      this.resources.environmentListeners--;
    };
  }
  /**
   * Adds a layer to the registry and returns an idempotent release. Throws if the runtime is disposed, the
   * transform/origin is invalid, the element is not connected inside the persistent root, the id is empty or
   * duplicate, or a `preserveStyles` element is not a direct root child. Release cancels the layer's
   * transition, effects and animation ownership and restores its declarations.
   */
  register(definition: LayerDefinition): () => void {
    this.assertLive();
    this.matrix(definition);
    if (!definition.element.isConnected || !this.rootContainer?.contains(definition.element)
      || definition.element.ownerDocument !== this.options.ordinaryHost.ownerDocument) {
      throw new Error("Surface must belong to the connected persistent root");
    }
    if (!definition.id || this.registry.has(definition.id)) throw new Error(`Duplicate/empty Surface id: ${definition.id}`);
    if (definition.preserveStyles && definition.element.parentElement !== this.rootContainer) throw new Error("Trusted existing-CSS enrollment must be a direct persistent-root child");
    this.registry.set(definition.id, definition);
    this.reactTransforms.set(definition.id, { ...definition.transform });
    this.invalidatePolicy();
    this.resources.enrolledLayers++;
    this.revision++;
    this.resize.observe(definition.element);
    this.borders.observe(definition.element, { box: "border-box" });
    this.presentation(this.core?.phase() === "gpu" || this.core?.phase() === "admitting" ? "gpu" : "dom");
    this.reconcileMembership();
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      this.transitions.get(definition.id)?.finish("cancelled", "Unenrolled");
      this.gpuDeclarations.get(definition.id)?.restore();
      this.gpuDeclarations.delete(definition.id);
      this.effects.get(definition.id)?.finish({ status: "disposed", reason: "Enrollment released" });
      this.materials.get(definition.id)?.finish({ status: "disposed", reason: "Enrollment released" });
      const owned = this.ownership.get(definition.id);
      if (owned) {
        owned.restore?.();
        owned.lease.restore();
        this.ownership.delete(definition.id);
        this.resources.animationOwners--;
      }
      this.resize.unobserve(definition.element);
      this.borders.unobserve(definition.element);
      this.registry.delete(definition.id);
      this.frozenPivots.delete(definition.id);
      this.invalidatePolicy();
      this.deferredTransforms.delete(definition.id);
      this.reactTransforms.delete(definition.id);
      this.relinquishedDeclarations.delete(definition.id);
      this.cancelNativeMotion(definition.id);
      this.resources.enrolledLayers--;
      this.revision++;
      this.markCanvases();
      this.reconcileMembership();
    };
  }
  /**
   * Ref-based enrollment of an original direct-root element (see `useSurfaceRef`): validates it, marks it
   * `drawable` for capture and registers it with `preserveStyles`. Throws `EnrollmentError` with a specific code
   * on failure. The returned release is idempotent and restores the element's previous `drawable` attribute.
   */
  enroll(element: HTMLElement, options: EnrollmentOptions): () => void {
    this.assertLive();
    if (typeof options.id !== "string" || !options.id.trim() || this.registry.has(options.id)) throw new EnrollmentError("invalid-id", `Duplicate/empty enrollment id: ${options.id}`);
    if (!(element instanceof HTMLElement) || !element.isConnected || element.ownerDocument !== this.options.ordinaryHost.ownerDocument || !this.rootContainer?.contains(element)) {
      throw new EnrollmentError("foreign-element", "Enrollment requires an original connected persistent-root element");
    }
    if ([...this.registry.values()].some(layer => layer.element === element)) throw new EnrollmentError("duplicate-element", "Element is already enrolled");
    if (element.parentElement !== this.rootContainer || [...this.registry.values()].some(layer => layer.element.contains(element) || element.contains(layer.element))) {
      throw new EnrollmentError("nested-element", "Ref enrollment requires a direct root child without nested enrolled elements");
    }
    if (options.decorative && !decorative(element)) throw new EnrollmentError("decorative-element", "Decorative enrollment requires authored inert, aria-hidden noninteractive content");
    const drawable = element.getAttribute("drawable");
    element.setAttribute("drawable", "");
    let release: () => void;
    try { release = this.register({ ...options, element, layout: {}, transform: {}, preserveStyles: true }); }
    catch (error) {
      if (drawable === null) element.removeAttribute("drawable"); else element.setAttribute("drawable", drawable);
      throw error;
    }
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      release();
      if (element.getAttribute("drawable") === "") {
        if (drawable === null) element.removeAttribute("drawable");
        else element.setAttribute("drawable", drawable);
      }
    };
  }
  /**
   * React-driven layout/transform update. While declarative motion or animation
   * ownership drives the transform, the React value becomes the resting
   * transform applied when that motion ends, instead of throwing inside a commit.
   *
   * The transform is validated and recorded at once; the reconcile, the policy check and the ordinary DOM
   * presentation are shared by every update of the commit, in the `requestReconcile` microtask (#270), which
   * still runs before the browser renders or dispatches the next input event.
   */
  update(id: string, layout: Layout, transform: Transform) {
    this.assertLive();
    const layer = this.registry.get(id);
    if (!layer) throw new Error(`Unknown Surface: ${id}`);
    this.matrix(layer, transform);
    const owner = this.ownership.get(id);
    const supplied = !transformEquals(transform, this.reactTransforms.get(id));
    this.reactTransforms.set(id, { ...transform });
    if (this.transitions.has(id)) { if (supplied) this.deferredTransforms.set(id, { ...transform }); }
    else if (owner) { if (supplied) owner.base = { ...transform }; }
    else {
      if (!transformEquals(layer.transform, transform)) this.relinquishedDeclarations.delete(id);
      layer.transform = { ...transform };
    }
    layer.layout = layout;
    this.invalidatePolicy();
    this.updatesQueued = true;
    this.requestReconcile();
    this.core?.invalidate(layer.element);
    this.requestDraw();
  }
  /**
   * Controller call that replaces a layer's transform. Throws for an unknown layer, an invalid transform or a
   * layer owned by an animation or transition. In GPU mode the layer's native geometry (its hits) moves at once
   * and its pixels are drawn with the frame (`requestDraw`); otherwise it rewrites the DOM presentation.
   */
  setTransform(id: string, transform: Transform) {
    this.assertLive();
    const layer = this.registry.get(id);
    if (!layer) throw new Error(`Unknown Surface: ${id}`);
    if (this.ownership.has(id) || this.transitions.has(id)) throw new Error("Transform is animation-owned; release or cancel first");
    this.matrix(layer, transform);
    if (tilted(transform) && this.core?.phase() === "gpu" && !this.renderer().projectiveHits()) {
      throw new Error(`Tilt requires proven projective native hit testing on this browser; the layer keeps its transform${this.renderer().projectiveCovered() ? ". A page element covers the stage wherever the proof could be made; tilt again when it is gone" : ""}`);
    }
    this.relinquishedDeclarations.delete(id);
    layer.transform = { ...transform };
    this.checkPolicy();
    this.presentTransform();
  }
  /**
   * Presents a changed transform or origin. During admission the GPU already owns the
   * declarations and per-frame geometry updates would keep the native refresh from
   * settling, so only the value is recorded; admission draws the latest one, as it does
   * for declarative motion. On the GPU the geometry is applied at once and the pixels are
   * drawn with the frame, so two writes in one task never show the first.
   */
  private presentTransform() {
    const phase = this.core?.phase();
    if (phase === "admitting") return;
    if (phase !== "gpu") this.presentation("dom");
    // The draw is asked for here, not left to the reconcile: an opacity-only change moves no geometry (#334).
    else { this.reconcile(true); this.requestDraw(); }
  }
  /**
   * Changes the layer's static rotation/scale pivot. Applies immediately, also to a
   * running transition; animation-owned layers keep the source's own origin. A layer
   * frozen by `release({ freeze: true })` kept that origin too, until this call.
   */
  setOrigin(id: string, origin: TransformOrigin | undefined) {
    this.assertLive();
    const layer = this.registry.get(id);
    if (!layer) throw new Error(`Unknown Surface: ${id}`);
    pivot(origin, { width: 1, height: 1 });
    if (JSON.stringify(origin ?? "top-left") === JSON.stringify(layer.origin ?? "top-left") && !this.frozenPivots.has(id)) return;
    if (this.ownership.has(id) && origin !== undefined && origin !== "top-left") {
      throw new Error("Animation ownership uses the source animation's own transform origin; release it first");
    }
    layer.origin = typeof origin === "object" ? { x: origin.x, y: origin.y } : origin;
    this.frozenPivots.delete(id);
    this.matrix(layer);
    this.invalidatePolicy();
    this.checkPolicy();
    this.presentTransform();
  }
  /**
   * Asks for a draw of everything written so far. Writes made in one task are drawn once, with the state the task
   * left: never one of them without the others. The draw is made by the callback of the frame, which is shared by
   * every writer in it, where that callback is still to run in the frame being built; otherwise when the task ends.
   *
   * Which of the two is known from the frame time. A pending callback that was asked for at an earlier frame time
   * runs in the frame now being built, after this task, and draws. With no callback pending, or with one asked for at
   * this frame time (it runs in the next frame), nothing of core's runs before the browser presents: the draw is
   * queued as a microtask, so that a writer whose own frame callback runs after core's is drawn in the frame it wrote
   * in. Where the document has no timeline, the frame's callback draws.
   *
   * After every draw one more frame is asked for (a lead frame, which draws only if something was written by then).
   * It is asked for after the draw, and a draw made when a task ends asks for it anew: core's callback is then
   * behind the callback every writer of this frame has asked for, whether a writer asks before it writes or after.
   * From the next frame on, the writers of a frame (several loops, transitions, a component helper) run first and
   * the one shared callback draws them together, once.
   */
  private requestDraw(lead = false) {
    if (!lead) this.drawWanted = true;
    if (this.stopped || !this.environment.visible || this.core?.phase() !== "gpu") return;
    const now = frameTime();
    if (!lead && now !== undefined && (!this.drawFrame || this.drawAsked === now)) {
      if (this.drawQueued) return;
      this.drawQueued = true;
      queueMicrotask(() => {
        this.drawQueued = false;
        if (this.drawWanted && !this.stopped && this.environment.visible && this.core?.phase() === "gpu") this.drawWritten(true);
      });
      return;
    }
    if (this.drawFrame) return;
    this.drawAsked = now;
    this.resources.controllerFrames++;
    this.drawFrame = requestAnimationFrame(() => this.inRendering(() => {
      this.drawFrame = 0;
      this.resources.controllerFrames--;
      if (this.drawWanted) this.drawWritten();
    }));
  }
  /**
   * Draws what was written (`requestDraw`) and asks for the lead frame. `behind`: the draw is made as a task ends,
   * so a lead frame that is already pending is asked for anew, behind the frame that task asked for.
   */
  private drawWritten(behind = false) {
    this.drawWanted = false;
    try { this.core?.draw(); } catch (error) { this.recover(`Geometry/draw failure: ${String(error)}`); return; }
    if (behind && this.drawFrame) {
      cancelAnimationFrame(this.drawFrame);
      this.drawFrame = 0;
      this.resources.controllerFrames--;
    }
    this.requestDraw(true);
  }
  /**
   * Coalesces reconciliation requests from one React commit (host, every Surface
   * and every enrolled ref) into a single reconcile in a microtask, which still
   * runs before the browser renders or dispatches the next input event.
   */
  requestReconcile() {
    if (this.reconcileQueued || this.stopped) return;
    this.reconcileQueued = true;
    queueMicrotask(() => {
      this.reconcileQueued = false;
      this.reconcile(true);
      // After `update` calls: one policy check and, outside the GPU, one ordinary DOM presentation for all of them.
      if (!this.updatesQueued || this.stopped) return;
      this.updatesQueued = false;
      this.checkPolicy();
      if (this.core?.phase() !== "gpu" && this.core?.phase() !== "admitting") this.presentation("dom");
    });
  }
  /**
   * Applies registry, layout and transform changes while GPU presents or admits; does nothing in DOM. An
   * unchanged size signature only needs a draw, a changed one a full renderer reconcile. Errors recover to DOM.
   *
   * The draw is made at once for a change the browser made (a resize, a scroll, a new device pixel ratio): it is
   * in the frame that shows the change. For a write of the application's (`written`: a transform, an origin, a
   * commit) the native geometry is applied at once and the draw is the frame's (`requestDraw`), asked for only when some
   * geometry changed.
   */
  reconcile(written = false) {
    if (this.stopped || !this.core || this.core.phase() !== "gpu" && this.core.phase() !== "admitting") return;
    // A detached or zero-sized layer on the GPU: decided now at the frame boundary, or held until it.
    if (this.core.phase() === "gpu" && this.holdStructure()) return;
    // This reconcile covers whatever was held before.
    this.structureDeferredWork = false;
    try {
      this.refreshViewportGeometry();
      this.presentation("gpu");
      if (this.core.phase() === "admitting") { this.core.reconcileGeometry(); return; }
      if (this.membershipCommitPending) { this.core.reconcileGeometry(); return; }
      const signature = this.sizeSignature();
      if (!written) this.resizeWritten = false;
      if (signature === this.admittedSize) {
        // A write that moved no geometry asks for no draw (#334): a content-only commit's pixels are drawn by the paint that
        // uploads them, and a writer of anything else a draw shows (an effect, a material, an opacity) asks for its own draw.
        if (written) { if (this.core.place()) this.requestDraw(); } else this.core.draw();
        return;
      }
      this.admittedSize = signature;
      this.resizeWritten = written;
      this.core.reconcile(written);
    }
    catch (error) { console.error("Underglass reconciliation failed", error); this.recover(`Native/GPU reconciliation failed: ${String(error)}`); }
    // A reconcile can move and resize what the draw that ran it measured.
    finally { this.forgetDrawGeometry(); }
  }
  /**
   * After a layer joins or leaves the GPU registry, updates geometry at once and defers the full `reconcile()`
   * to one microtask, so several membership changes in the same commit share it.
   */
  private reconcileMembership() {
    if (this.stopped || this.core?.phase() !== "gpu" || this.holdStructure()) return;
    this.refreshViewportGeometry();
    this.core.reconcileGeometry();
    if (this.membershipCommitPending) return;
    this.membershipCommitPending = true;
    queueMicrotask(() => {
      this.membershipCommitPending = false;
      this.reconcile();
    });
  }
  /**
   * Interrupts controller-driven motion: stops the shared clock and the pending draw frame, and rejects the
   * RAF or visibility wait that `animate`/`advance` is awaiting.
   */
  private cancelMotion() {
    this.stopClock();
    if (this.drawFrame) {
      cancelAnimationFrame(this.drawFrame);
      this.drawFrame = 0;
      this.resources.controllerFrames--;
    }
    if (this.motionFrame) {
      cancelAnimationFrame(this.motionFrame.id);
      this.motionFrame.reject(new Error("Motion interrupted by lifecycle/media policy"));
      this.motionFrame = undefined;
      this.resources.controllerFrames--;
    }
    for (const waiter of this.visibilityWaiters) waiter.reject(new Error("Motion interrupted while hidden"));
    this.visibilityWaiters.clear();
    this.resources.visibilityWaiters = 0;
  }
  /**
   * GPU-only motion toward `target`. A number steps a fixed count of displayed
   * frames (refresh-rate dependent; kept for deterministic measurement); prefer
   * `{ duration }` in milliseconds, which interpolates by elapsed time.
   */
  async animate(id: string, target: Transform, length: number | { duration: number } = 300) {
    this.assertLive();
    canonical(target);
    const duration = typeof length === "object" ? length.duration : undefined;
    if (duration !== undefined && (!Number.isFinite(duration) || duration <= 0 || duration > 60000)) throw new Error("Motion duration requires (0, 60000] ms");
    // With `{ duration }` progress comes from elapsed time and the loop ends when it reaches 1; the frame count
    // then acts only as the 10000-frame ceiling that also bounds numeric lengths.
    const frames = typeof length === "number" ? length : 10000;
    if (!Number.isInteger(frames) || frames < 1 || frames > 10000) throw new Error("Motion requires 1..10000 frames");
    await this.settle();
    if (this.moving || this.renderer().phase() !== "gpu" || this.reduced.matches) throw new Error("Motion requires idle GPU mode and no reduced-motion preference");
    const layer = this.registry.get(id);
    if (!layer) throw new Error(`Unknown Surface: ${id}`);
    if (this.ownership.has(id) || this.transitions.has(id)) throw new Error("Transform is animation-owned; release or cancel first");
    const start = { ...layer.transform };
    const version = this.renderer().version();
    const before = this.state();
    this.moving = true;
    let elapsed = 0, previous: number | undefined;
    try {
      for (let index = 1; index <= frames; index++) {
        if (!this.environment.visible) {
          await new Promise<void>((resolve, reject) => {
            this.visibilityWaiters.add({ resolve, reject });
            this.resources.visibilityWaiters++;
          });
          previous = undefined;
        }
        // Re-armed every iteration; `motionFrame` lets `cancelMotion` reject this wait.
        const now = await new Promise<number>((resolve, reject) => {
          this.resources.controllerFrames++;
          const frame = requestAnimationFrame(time => {
            this.motionFrame = undefined;
            this.resources.controllerFrames--;
            resolve(time);
          });
          this.motionFrame = { id: frame, reject };
        });
        if (!this.environment.visible) { index--; continue; }
        if (this.renderer().phase() !== "gpu" || version !== this.renderer().version() || this.reduced.matches) throw new Error("Motion interrupted by renderer/media generation");
        const ticked = this.renderer().timeTick();
        // Hidden time is excluded: elapsed only advances between consecutive visible frames.
        if (previous !== undefined) elapsed += Math.min(100, now - previous);
        previous = now;
        const progress = duration === undefined ? index / frames : Math.min(1, elapsed / duration);
        const next = { ...start };
        for (const key of ["x", "y", "scaleX", "scaleY", "rotation", "opacity", "tiltX", "tiltY", "perspective"] as const) {
          if (target[key] !== undefined) {
            const from = start[key] ?? (key === "scaleX" || key === "scaleY" || key === "opacity" ? 1 : key === "perspective" ? DEFAULT_PERSPECTIVE : 0);
            next[key] = from + (target[key]! - from) * progress;
          }
        }
        canonical(next);
        layer.transform = next;
        // This continuation runs in the frame callback's microtasks, inside the rendering update.
        const policy = this.policyThenDraw();
        if (policy) { await this.renderer().recover(policy); throw new Error(policy); }
        ticked();
        if (progress >= 1) break;
      }
    } finally { this.moving = false; }
    return { before, after: this.state() };
  }
  /**
   * Requests GPU admission and resolves with `state()`. Always a fresh, explicit admission: it re-measures
   * geometry, cancels transitions and invalidates cached policy first. A result superseded by a later
   * `enable`/`disable`/`dispose` is ignored; a refused admission records its reason (and, for an off-screen stage,
   * `reasonCode: "offscreen"`) in `state().admission`. With `whenVisible`, an off-screen stage is waited for instead
   * of refused (see `EnableOptions`).
   */
  async enable(options: EnableOptions = {}) {
    this.assertLive();
    if (!options || typeof options !== "object" || options.whenVisible !== undefined && typeof options.whenVisible !== "boolean") {
      throw new TypeError("enable() takes { whenVisible?: boolean }");
    }
    const epoch = ++this.admissionEpoch;
    this.endStageWait?.();
    this.admissionReasonCode = undefined;
    for (;;) {
      // With `whenVisible`, an attempt the probe would refuse is not made (it would create and release an engine): the
      // request waits until the stage is in view. A wait ended by another call resolves with that call's state.
      if (options.whenVisible && !this.stageInView()) {
        this.waitForStage("Admission waits until enough of the stage is in the viewport (enable({ whenVisible: true }))");
        if (!await this.stageVisible(epoch, false)) break;
        continue;
      }
      const result = await this.admit(epoch);
      if (!result || result.mode === "gpu" || !options.whenVisible || result.reasonCode !== "offscreen") break;
      // The stage left the viewport while the probe ran: wait until what is visible changes, then try again.
      this.waitForStage(result.reason);
      if (!await this.stageVisible(epoch, true)) break;
    }
    return this.state();
  }
  // One admission attempt of `enable`; undefined when a later call superseded it.
  private async admit(epoch: number) {
    this.refreshViewportGeometry();
    this.invalidatePolicy();
    this.admissionIntent = "enabled";
    this.cancelTransitions("Fresh admission");
    this.admittedSize = this.sizeSignature();
    const result = await this.renderer().enable();
    if (epoch !== this.admissionEpoch) return undefined;
    if (result.mode === "gpu") { this.admittedSize = this.sizeSignature(); this.watchDPR(); }
    else { this.admissionIntent = "blocked"; this.admissionReason = result.reason; }
    this.admissionReasonCode = result.mode === "gpu" ? undefined : result.reasonCode;
    this.startClock();
    return result;
  }
  // Whether enough of the stage frame is in the viewport for the admission probe: `stageNeed` per axis, or all
  // of a smaller frame (the probe's own check, `verifyProbeGeometry`, is against the viewport too).
  private stageInView() {
    const frame = this.options.ordinaryHost.parentElement!;
    const view = frame.ownerDocument.defaultView ?? globalThis;
    const box = frame.getBoundingClientRect();
    const need = stageNeed(box.width, box.height);
    const shown = (start: number, end: number, limit: number) => Math.min(end, limit) - Math.max(start, 0);
    return enoughOfStage(shown(box.left, box.right, view.innerWidth), box.width, need)
      && enoughOfStage(shown(box.top, box.bottom, view.innerHeight), box.height, need);
  }
  // Records a `whenVisible` wait: the request stands (intent `enabled`), the reason says why it waits.
  private waitForStage(reason: string) {
    this.admissionIntent = "enabled"; this.admissionReason = reason; this.admissionReasonCode = "offscreen";
  }
  /**
   * Waits until enough of the stage frame is in the viewport (see `stageInView`) and resolves true, or false when
   * `disable`, `dispose` or another `enable` ends the wait. After a refusal (`afterRefusal`) the observer's first report
   * is skipped: the refusal was made with the stage as it is now, so only a change in what is visible starts a new
   * attempt (no refusal loop while the stage stays where it is).
   */
  private stageVisible(epoch: number, afterRefusal: boolean) {
    return new Promise<boolean>(resolve => {
      const frame = this.options.ordinaryHost.parentElement!;
      const doc = frame.ownerDocument;
      const view = doc.defaultView ?? globalThis;
      const initialBox = frame.getBoundingClientRect();
      let done = false;
      let initial = afterRefusal;
      let resizeInitial = afterRefusal;
      const checkEntry = (entry: IntersectionObserverEntry) => {
        const need = stageNeed(entry.boundingClientRect.width, entry.boundingClientRect.height);
        return entry.isIntersecting
          && enoughOfStage(entry.intersectionRect.width, entry.boundingClientRect.width, need)
          && enoughOfStage(entry.intersectionRect.height, entry.boundingClientRect.height, need);
      };
      const end = (visible: boolean) => {
        if (done) return;
        done = true;
        observer.disconnect();
        resizeObserver?.disconnect();
        doc.removeEventListener("scroll", onLayout, true);
        view.removeEventListener("resize", onLayout);
        this.endStageWait = undefined; this.admissionWaiting = undefined; this.resources.stageWaits = 0;
        resolve(visible && epoch === this.admissionEpoch && !this.stopped);
      };
      const onLayout = () => { if (!done && this.stageInView()) end(true); };
      const IntersectionObserverCtor = (view as typeof globalThis).IntersectionObserver ?? globalThis.IntersectionObserver;
      const observer = new IntersectionObserverCtor(entries => {
        const entry = entries[entries.length - 1]!, first = initial;
        initial = false;
        if (first || !checkEntry(entry)) return;
        end(true);
      }, { threshold: stageVisibleThresholds(initialBox.width, initialBox.height) });
      const ResizeObserverCtor = (view as typeof globalThis).ResizeObserver ?? globalThis.ResizeObserver;
      const resizeObserver = typeof ResizeObserverCtor === "function" ? new ResizeObserverCtor(() => {
        const first = resizeInitial;
        resizeInitial = false;
        if (!first) onLayout();
      }) : undefined;
      this.endStageWait = () => end(false);
      this.admissionWaiting = "visible"; this.resources.stageWaits = 1;
      doc.addEventListener("scroll", onLayout, { capture: true, passive: true });
      view.addEventListener("resize", onLayout, { passive: true });
      resizeObserver?.observe(frame);
      observer.observe(frame);
    });
  }
  /** Caller-owned exit from GPU: cancels admission intent, transitions and motion, then recovers to ordinary DOM. */
  async disable() {
    this.admissionEpoch++;
    this.endStageWait?.();
    this.admissionIntent = "disabled";
    this.admissionReason = "Explicit disable; fresh enable required";
    this.cancelTransitions("Disabled");
    this.cancelMotion();
    await this.renderer().disable();
    return this.state();
  }
  /**
   * Waits for already scheduled work: queued microtasks, the viewport projection, a pending controller draw
   * frame and then the renderer's own settle. It does not prevent later browser paints.
   */
  async settle() {
    await new Promise<void>(resolve => queueMicrotask(resolve));
    this.reconcileProjection();
    // The pending frame draws what was written and asks for its lead frame, which draws nothing more and ends.
    // A held transient observation is decided by its own frame callback, which draws or recovers.
    for (let frames = 0; (this.drawFrame || this.structureFrame) && frames < 3; frames++) await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    await this.renderer().settle();
  }
  /** Marks one layer (or all when `id` is omitted) for recapture. */
  invalidate(id?: string) { this.assertLive(); this.renderer().invalidate(id); }
  /**
   * Ends every animation ownership, returning each layer to its base transform. It restores all owners even
   * if some fail and then throws an `AggregateError` with the failures.
   */
  private restoreOwnership() {
    this.stopClock();
    const errors: unknown[] = [];
    for (const [id, owner] of this.ownership) {
      try { owner.restore?.(); } catch (error) { errors.push(error); }
      try { owner.lease.restore(); } catch (error) { errors.push(error); }
      const layer = this.registry.get(id);
      if (layer) {
        layer.transform = owner.base;
        const lost = owner.lease.presentation.restore();
        if (lost.size) this.relinquishedDeclarations.set(id, lost);
      }
    }
    this.ownership.clear();
    this.invalidatePolicy();
    this.resources.animationOwners = 0;
    for (const id of this.motions.keys()) if (!this.registry.has(id)) this.cancelNativeMotion(id);
    if (errors.length) throw new AggregateError(errors, "Animation ownership restoration failed");
  }
  /** Cancels and forgets the managed native animation `createMotion` made for a layer. */
  private cancelNativeMotion(id: string) {
    const motion = this.motions.get(id);
    if (!motion) return;
    motion.source.cancel();
    this.motions.delete(id);
    this.invalidatePolicy();
    this.resources.nativeMotions--;
  }
  /**
   * Creates a managed, paused WAAPI animation for a layer from typed numeric keyframes and returns its handle.
   * Only valid in idle ordinary DOM or active GPU, for a layer with no other animation source. Playback goes
   * to the native animation until `own()` hands it to the runtime for GPU presentation.
   */
  createMotion(id: string, descriptor: MotionDescriptor): MotionHandle {
    this.assertLive();
    const state = this.renderer().state();
    if (state.mode !== "dom" && state.mode !== "gpu" || state.initializing || state.transitioning || state.resources.pendingEngines
      || state.resources.pendingCleanups || state.resources.probeReadbacks) throw new Error("Create typed motion in idle ordinary DOM or active GPU");
    const layer = this.registry.get(id);
    if (!layer || this.motions.has(id) || this.ownership.has(id) || this.transitions.has(id) || layer.element.getAnimations({ subtree: true }).length) {
      throw new Error("Typed motion requires one enrolled layer without overlapping sources");
    }
    const compiled = compileMotion(descriptor);
    // Typed motion frames map one-to-one onto native keyframes; the animation stays paused until played or owned.
    const nativeFrames = compiled.frames.map(frame => ({
      offset: frame.offset, easing: frame.easing ?? "linear", transform: frame.transform, opacity: frame.opacity,
    }));
    const source = new Animation(new KeyframeEffect(layer.element, nativeFrames, compiled.timing), document.timeline);
    source.pause();
    source.currentTime = 0;
    const assertLive = () => {
      this.assertLive();
      if (this.motions.get(id)?.source !== source) throw new Error("Typed motion is disposed or unenrolled");
    };
    const owned = () => {
      const lease = this.ownership.get(id)?.lease;
      return lease?.source === source ? lease.playback : undefined;
    };
    const handle: MotionHandle = {
      nativeAnimation: source,
      own: () => { assertLive(); return owned() ?? this.ownAnimation(id, source); },
      play: () => { assertLive(); const playback = owned(); if (playback) playback.play(); else source.play(); },
      pause: () => { assertLive(); const playback = owned(); if (playback) playback.pause(); else source.pause(); },
      seek: time => {
        assertLive();
        compiled.timeline.sample(time);
        const playback = owned();
        if (playback) playback.seek(time); else source.currentTime = time;
      },
      release: async options => { await owned()?.release(options); },
      dispose: async () => {
        if (this.motions.get(id)?.source !== source) return;
        await owned()?.release();
        if (this.motions.get(id)?.source === source) this.cancelNativeMotion(id);
      },
      state: () => owned()?.state() ?? {
        milliseconds: Number(source.currentTime ?? 0), playing: source.playState === "running", released: true,
        sourceTime: source.currentTime, sourceState: source.playState,
        detached: source.effect instanceof KeyframeEffect && source.effect.target === null,
      },
    };
    this.motions.set(id, { source, handle });
    this.invalidatePolicy();
    this.resources.nativeMotions++;
    return handle;
  }
  /** Cancels every running declarative transition with the given reason. */
  private cancelTransitions(reason: string) {
    for (const transition of [...this.transitions.values()]) transition.finish("cancelled", reason);
  }
  /**
   * Validates a declarative transition without side effects and returns what `stageTransition` needs.
   * Throws when the renderer is busy, another owner competes for the layer, the descriptor is out of bounds
   * or authored CSS conflicts. A transition that replaces a running one restarts from the current transform.
   */
  private prepareTransition(id: string, descriptor: MotionDescriptor) {
    this.assertLive();
    const state = this.renderer().state();
    const layer = this.registry.get(id);
    if (!layer || state.initializing || state.transitioning || (state.resources.pendingCleanups && state.mode !== "gpu") || state.resources.probeReadbacks
      || this.moving || this.ownership.has(id) || this.motions.has(id) || layer.element.getAnimations().some(animatesPresentation)) {
      // Descendant animations only repaint native content; only boundary presentation animations compete.
      throw new Error("Declarative motion requires an idle enrolled boundary without competing animation owners");
    }
    // A replacing transition continues from the layer's current transform instead of jumping.
    const prior = this.transitions.get(id);
    const current = { ...layer.transform };
    // Validate the caller's descriptor itself, apart from the rewritten keyframes below.
    compileMotion(descriptor);
    const input = prior ? { ...descriptor, keyframes: [{ ...current, offset: 0 }, ...descriptor.keyframes.slice(1)] } : descriptor;
    const compiled = compileMotion(input);
    if (compiled.timeline.iterations !== 1 || compiled.timeline.direction !== "normal" || compiled.timeline.end > 60000) {
      throw new Error("Declarative transitions require one normal iteration and at most 60000ms including delay");
    }
    for (const frame of input.keyframes) this.matrix(layer, frame);
    if (state.mode === "dom") {
      rejectImportantPresentation(layer.element, true);
      const style = getComputedStyle(layer.element);
      if (style.translate !== "none" || style.rotate !== "none" || style.scale !== "none") {
        throw new Error("Declarative motion cannot compete with individual CSS transforms");
      }
    }
    this.gpuDeclarations.get(id)?.check();
    prior?.lease.check();
    return { layer, prior, compiled, base: current };
  }
  /** Runs a bounded declarative motion on one layer; the handle reports completion or cancellation. */
  transition(id: string, descriptor: MotionDescriptor): TransitionHandle {
    return this.startTransitions([{ id, prepared: this.prepareTransition(id, descriptor) }])[0]!;
  }
  /**
   * Starts 1..8 transitions on distinct layers sharing one start time, delaying item `n` by `n * stagger` ms. All items
   * are validated before any starts, so an invalid group leaves no side effects.
   */
  transitionGroup(items: readonly CoordinatedMotion[], stagger = 0): TransitionHandle[] {
    if (!Number.isFinite(stagger) || stagger < 0 || stagger > 1000 || items.length < 1 || items.length > 8
      || new Set(items.map(item => item.id)).size !== items.length) throw new Error("Coordinated motion requires 1..8 distinct ids and stagger in [0,1000]ms");
    const prepared = items.map((item, index) => this.prepareTransition(item.id, {
      ...item.motion, timing: { ...item.motion.timing, delay: (item.motion.timing.delay ?? 0) + index * stagger },
    }));
    return this.startTransitions(items.map((item, index) => ({ id: item.id, prepared: prepared[index]! })));
  }
  /**
   * Two-phase start: stage every transition, apply and validate the first frame of each, then commit them.
   * Any failure rolls all staged transitions back, which makes groups atomic.
   */
  private startTransitions(items: { id: string; prepared: ReturnType<CanvasRuntime["prepareTransition"]> }[]): TransitionHandle[] {
    const start = performance.now();
    const staged = items.map(({ id, prepared }) => this.stageTransition(id, prepared, start));
    try {
      for (const transition of staged) transition.prepare();
      for (const transition of staged) transition.validate();
    } catch (error) {
      for (const transition of staged) transition.rollback();
      throw error;
    }
    return staged.map(transition => transition.commit());
  }
  /**
   * Builds one transition's lifecycle (`prepare`, `validate`, `rollback`, `commit`) and the entry the shared frame
   * callback (`tickTransitions`) steps, which samples the compiled timeline. In ordinary DOM it writes the CSS matrix
   * and opacity itself and verifies they were not overridden; in GPU mode it only updates the layer transform and
   * requests a draw.
   */
  private stageTransition(id: string, { layer, prior, compiled, base }: ReturnType<CanvasRuntime["prepareTransition"]>, start: number) {
    const lease = new DeclarationOwnership(layer.element, prior?.lease);
    // `waiting`: the transition asked for a frame (`schedule`) at frame time `asked`; it is stepped in a later frame.
    let waiting = false, asked: number | undefined, done = false;
    let resolve!: (result: TransitionResult) => void;
    const finished = new Promise<TransitionResult>(complete => { resolve = complete; });
    const validate = (transform: Transform) => {
      lease.check();
      if (this.core?.phase() === "dom") {
        const style = getComputedStyle(layer.element);
        const expected = new DOMMatrix(Array.from(this.matrix(layer, transform, false))).toFloat64Array();
        const actual = new DOMMatrix(style.transform === "none" ? undefined : style.transform).toFloat64Array();
        if (style.transformOrigin !== "0px 0px" || style.translate !== "none" || style.rotate !== "none" || style.scale !== "none"
          || !actual.every((value, index) => Math.abs(value - expected[index]!) <= 1e-4 * Math.max(1, Math.abs(value)))
          || Math.abs(Number(style.opacity) - transform.opacity!) > 1e-4) {
          throw new Error("Declarative DOM presentation was overridden by authored CSS");
        }
      }
    };
    const sample = (time: number) => {
      lease.check();
      const transform = compiled.timeline.sample(time);
      if (this.core?.phase() === "dom") {
        lease.write("transform-origin", "0 0");
        lease.write("transform", cssMatrix(this.matrix(layer, transform, false)));
        lease.write("opacity", String(transform.opacity));
      }
      validate(transform);
      return transform;
    };
    const apply = (time: number) => { layer.transform = sample(time); this.requestDraw(); };
    const settleTransform = () => {
      // A transform React supplied during the motion becomes the resting state.
      const deferred = this.deferredTransforms.get(id);
      if (!deferred) return;
      this.deferredTransforms.delete(id);
      layer.transform = deferred;
      if (this.core?.phase() === "dom" && !layer.preserveStyles) this.presentation("dom");
    };
    const finish = (status: TransitionResult["status"], reason: string, transferred = false) => {
      if (done) return;
      if (status === "completed") apply(compiled.timeline.end);
      done = true;
      waiting = false;
      this.transitions.delete(id);
      this.releaseTransitionFrame();
      this.invalidatePolicy();
      this.resources.declarativeMotions--;
      if (!transferred && (status === "cancelled" || layer.preserveStyles || this.core?.phase() !== "dom")) lease.restore();
      if (status === "cancelled" && !transferred) layer.transform = base;
      if (!transferred) settleTransform();
      this.requestDraw();
      resolve({ status, reason });
    };
    // Hiding the document pauses the transition; `resume` shifts `start` by the paused time so progress continues.
    let pausedAt: number | undefined;
    const pause = () => {
      if (done || pausedAt !== undefined) return;
      pausedAt = performance.now();
      if (waiting) { waiting = false; this.releaseTransitionFrame(); }
    };
    const resume = () => {
      if (done || pausedAt === undefined) return;
      start += performance.now() - pausedAt;
      pausedAt = undefined;
      entry.start = start;
      if (!waiting) schedule();
    };
    const schedule = () => { waiting = true; asked = frameTime(); this.requestTransitionFrame(); };
    const entry: RunningTransition = {
      finish, pause, resume, lease, layer, start, end: compiled.timeline.end,
      waiting: () => waiting,
      running: () => !done,
      // A frame asked for at this frame time runs in the next frame, as a RAF of its own would.
      due: time => waiting && (time === undefined || asked === undefined || asked !== time),
      step: now => { waiting = false; apply(Math.min(now - start, compiled.timeline.end)); },
      advance: now => {
        try {
          if (now - start >= compiled.timeline.end) finish("completed", "Finished");
          else schedule();
        } catch (error) {
          finish("cancelled", String(error));
          this.recover(`Declarative motion failed: ${String(error)}`);
        }
      },
    };
    let initial: Transform;
    // Under reduced motion the transition jumps to its end state on commit instead of animating.
    const reduced = this.reduced.matches;
    return {
      prepare: () => { initial = sample(reduced ? compiled.timeline.end : 0); },
      validate: () => { validate(initial); },
      rollback: () => { lease.rollback(); },
      commit: (): TransitionHandle => {
        // `transferred`: the new transition inherits the prior one's declaration lease, so nothing is restored.
        prior?.finish("cancelled", "Replaced", true);
        layer.transform = initial;
        this.transitions.set(id, entry);
        this.invalidatePolicy();
        this.resources.declarativeMotions++;
        if (reduced) {
          done = true;
          this.transitions.delete(id);
          this.resources.declarativeMotions--;
          if (layer.preserveStyles || this.core?.phase() !== "dom") lease.restore();
          settleTransform();
          resolve({ status: "completed", reason: "Reduced motion" });
        } else if (this.environment.visible) schedule();
        else pausedAt = performance.now();
        this.requestDraw();
        return { finished, cancel: () => finish("cancelled", "Cancelled") };
      },
    };
  }
  /** Asks for the shared transition frame (`tickTransitions`) unless it is already pending. */
  private requestTransitionFrame() {
    if (this.transitionFrame) return;
    this.resources.controllerFrames++;
    this.transitionFrame = requestAnimationFrame(this.timed(() => this.tickTransitions()));
  }
  /** Cancels the pending shared transition frame once no transition waits for it. */
  private releaseTransitionFrame() {
    if (!this.transitionFrame || [...this.transitions.values()].some(entry => entry.waiting())) return;
    cancelAnimationFrame(this.transitionFrame);
    this.transitionFrame = 0;
    this.resources.controllerFrames--;
  }
  /**
   * The one frame callback of every running transition. Each transition that asked for a frame before this one
   * (`due`) writes its sample, then a single policy pass checks them all and each completes or asks for the next frame
   * (`advance`). Before, every transition had a callback of its own that ran a full pass, so a group of N layers ran N
   * passes a frame; the samples and the pass still run in one synchronous run, so nothing of the page runs between a
   * sample and the pass that checks it, and the frame's draw runs its own pass as before.
   *
   * When that pass finds a violation, or a sample threw, the frame is replayed as the per-transition callbacks ran it:
   * the layers go back to their transforms before the frame, then each transition in turn takes its sample, gets a
   * pass of its own and completes, continues or is cancelled with that pass's reason (a throw: its error) and recovers
   * to DOM. The transition that is cancelled with the reason, and the reason itself, are the ones the per-transition
   * callbacks would have produced; on the GPU the recovery cancels the rest (`DOM recovery`), in ordinary DOM the
   * others go on. A replay costs one pass per transition, and only on a violation.
   */
  private tickTransitions() {
    this.transitionFrame = 0;
    this.resources.controllerFrames--;
    const time = frameTime();
    const due = [...this.transitions.values()].filter(entry => entry.due(time));
    if (!this.environment.visible) for (const entry of due) entry.pause();
    else {
      const now = performance.now();
      const ticked: { entry: RunningTransition; before: Transform; after: Transform; error?: { value: unknown } }[] = [];
      for (const entry of due) {
        const before = entry.layer.transform;
        try { entry.step(now); ticked.push({ entry, before, after: entry.layer.transform }); }
        catch (value) { ticked.push({ entry, before, after: before, error: { value } }); }
      }
      // A thrown policy is reported as a thrown sample was: the error is the reason.
      const verdict = () => {
        try { const reason = this.policy(this.core?.phase() !== "dom"); return reason === undefined ? undefined : { reason, recovery: reason }; }
        catch (error) { return { reason: String(error), recovery: `Declarative motion failed: ${String(error)}` }; }
      };
      if (ticked.length && !ticked.some(item => item.error) && !verdict()) for (const { entry } of ticked) entry.advance(now);
      else if (ticked.length) {
        for (const { entry, before, error } of ticked) if (!error) entry.layer.transform = before;
        for (const { entry, after, error } of ticked) {
          if (!entry.running()) continue;
          let failure: { reason: string; recovery: string } | undefined;
          if (error) failure = { reason: String(error.value), recovery: `Declarative motion failed: ${String(error.value)}` };
          else { entry.layer.transform = after; failure = verdict(); }
          if (!failure) { entry.advance(now); continue; }
          entry.finish("cancelled", failure.reason);
          this.recover(failure.recovery);
        }
      }
    }
    if ([...this.transitions.values()].some(entry => entry.waiting())) this.requestTransitionFrame();
  }
  /**
   * Takes ownership of a WAAPI animation on a layer so the runtime samples it for GPU presentation, and
   * returns its playback controls. CSS animations need `ownCSSAnimation` or `ownCompiledAnimation`.
   */
  ownAnimation(id: string, source: Animation): AnimationPlayback {
    if (source instanceof CSSAnimation) throw new Error("CSS animation requires explicit source-rule provenance");
    return this.acquireAnimation(id, source);
  }
  /** Owns a CSS animation whose stylesheet rule is identified by `provenance`; the source rule is validated and tracked. */
  ownCSSAnimation(id: string, provenance: CSSAnimationSource): AnimationPlayback {
    const layer = this.registry.get(id);
    if (!layer) throw new Error(`Unknown Surface: ${id}`);
    const css = validateCSSSource(layer.element, provenance);
    return this.acquireAnimation(id, css.source, css.check, css.restore, css.resources);
  }
  /**
   * Owns the single matching running CSS animation as a build-generated program from `options.compiled`, which
   * the renderer evaluates on the GPU. Throws if the program or layer is unknown or the match is not exact.
   */
  ownCompiledAnimation(id: string, animationId: string): AnimationPlayback {
    const layer = this.registry.get(id);
    const compiled = this.options.compiled?.animations.find(animation => animation.id === animationId);
    if (!layer || !compiled) throw new Error("Unknown compiled animation or enrolled layer");
    const sources = layer.element.getAnimations().filter(animation => animation instanceof CSSAnimation && animation.animationName === compiled.name);
    if (sources.length !== 1) throw new Error("Compiled ownership requires exactly one active matching CSS animation");
    const source = sources[0]!;
    verifyCompiledAnimation(layer.element, source, compiled);
    return this.acquireAnimation(id, source, undefined, undefined, undefined, compiled);
  }
  /**
   * Shared ownership path for the `own*` methods: checks the renderer is idle and the layer is neutral and
   * unowned, acquires the animation lease and registers the owner. Works in ordinary DOM and in active GPU.
   */
  private acquireAnimation(id: string, source: Animation, check?: () => void, restore?: () => void, resources?: () => number, compiled?: CompiledAnimation): AnimationPlayback {
    this.assertLive();
    const state = this.renderer().state();
    if (state.mode !== "dom" && state.mode !== "gpu" || state.initializing || state.transitioning || state.resources.pendingEngines
      || state.resources.pendingCleanups || state.resources.probeReadbacks) {
      throw new Error("Prepare ownership in idle ordinary DOM or active GPU");
    }
    const live = state.mode === "gpu";
    const layer = this.registry.get(id);
    if (!layer || this.ownership.has(id) || this.transitions.has(id)) throw new Error("Unknown or already animation-owned layer");
    if (JSON.stringify(canonical(layer.transform)) !== JSON.stringify(canonical()) || (layer.transform.opacity ?? 1) !== 1) throw new Error("Animation requires neutral controller transform/opacity");
    if (layer.origin && layer.origin !== "top-left") throw new Error("Animation ownership uses the source animation's own transform origin; remove the layer origin first");
    const base = { ...layer.transform };
    // GPU presentation hides the source behind important declarations. Lift them for
    // the synchronous verification below: no rendering opportunity occurs before
    // presentLayerGPU writes them again, so nothing visible changes.
    if (live) {
      const lost = this.gpuDeclarations.get(id)?.restore();
      this.gpuDeclarations.delete(id);
      if (lost?.size) { this.presentLayerGPU(layer); throw new Error("GPU presentation declarations were changed; ordinary DOM required"); }
    }
    let lease: ReturnType<typeof prepareAnimation>;
    try {
      lease = prepareAnimation(layer.element, source, {
      validate: transform => { this.matrix(layer, transform); },
      apply: transform => {
        check?.();
        layer.transform = transform;
        if (this.core?.phase() === "dom") {
          lease.presentation.write("transform", cssMatrix(canonical(transform)));
          lease.presentation.write("opacity", String(transform.opacity));
        }
      },
      changed: () => { this.stopClock(); this.requestDraw(); this.startClock(); },
      release: options => options?.freeze ? this.freezeOwnership(id, lease) : this.disable(),
      checked: () => { this.checks.ownershipChecks++; },
    }, compiled);
      lease.acquire();
    } catch (error) {
      if (live) this.presentLayerGPU(layer);
      throw error;
    }
    this.ownership.set(id, { lease, base, check, restore, resources, compiled });
    this.frozenPivots.delete(id);
    this.invalidatePolicy();
    this.resources.animationOwners++;
    if (live) {
      this.presentLayerGPU(layer);
      this.requestDraw();
      this.startClock();
    }
    return lease.playback;
  }
  /**
   * Ends one layer's ownership without leaving GPU: the layer keeps its last sampled
   * transform and pivot, and the source is handed back and cancelled, so no unowned boundary
   * animation remains. CSS-provenance sources cannot be cancelled without changing
   * their stylesheet association, so they keep the surface-wide release.
   */
  private async freezeOwnership(id: string, lease: ReturnType<typeof prepareAnimation>) {
    this.assertLive();
    const owner = this.ownership.get(id);
    if (owner?.lease !== lease) return;
    if (owner.restore || owner.compiled) throw new Error("Freeze release supports WAAPI and typed-motion sources; CSS-provenance ownership uses release()");
    const layer = this.registry.get(id);
    const frozen = layer ? { ...layer.transform } : undefined;
    const live = this.core?.phase() === "gpu";
    this.stopClock();
    if (this.gpuDeclarations.get(id) === lease.presentation) this.gpuDeclarations.delete(id);
    lease.restore();
    lease.source.cancel();
    this.ownership.delete(id);
    this.resources.animationOwners--;
    if (this.motions.get(id)?.source === lease.source) this.cancelNativeMotion(id);
    this.invalidatePolicy();
    if (layer && frozen) {
      layer.transform = frozen;
      this.frozenPivots.set(id, lease.pivot);
      if (live) this.presentLayerGPU(layer);
      else this.presentation("dom");
    }
    this.requestDraw();
    this.startClock();
  }
  /** The mutation observer's records: the layers they are in are captured anew and the structural policy is read again. */
  private mutated(records: MutationRecord[]) {
    if (this.stopped) return;
    // A record that changed nothing (the same value written again) costs no capture, policy refresh or reconcile.
    const changed: MutationRecord[] = [];
    for (const record of records) {
      if (isNoOpMutation(record)) this.core?.ignoreMutation(record.target);
      else changed.push(record);
    }
    if (!changed.length) return;
    this.markCanvases();
    this.invalidatePolicy();
    for (const record of changed) {
      const target = record.target instanceof Element ? record.target : record.target.parentElement;
      if (target && this.rootContainer?.contains(target)) this.core?.invalidate(target);
    }
    this.requestReconcile();
    this.checkPolicy();
  }
  /** Cancels the shared RAF clock and forgets its last timestamp, so the next tick starts with a zero delta. */
  private stopClock() {
    if (this.clockFrame) { cancelAnimationFrame(this.clockFrame); this.clockFrame = 0; this.resources.controllerFrames--; }
    this.clockTime = undefined;
  }
  /**
   * Starts the shared RAF clock if something needs it: GPU is active, the document visible, motion not
   * reduced or driven by `animate`/`advance`, and an owned animation or effect is playing. Each tick advances
   * them by the elapsed time (capped at 100 ms), runs one policy pass, draws and re-arms itself.
   */
  private startClock() {
    if (this.stopped || this.clockFrame || this.moving || !this.environment.visible || this.reduced.matches || this.core?.phase() !== "gpu"
      || ![...this.ownership.values()].some(owner => owner.lease.playback.state().playing)
        && ![...this.effects.values()].some(effect => effect.values.some(value => value.time.playing))) return;
    this.resources.controllerFrames++;
    this.clockFrame = requestAnimationFrame(this.timed(time => {
      this.clockFrame = 0;
      this.resources.controllerFrames--;
      const delta = this.clockTime === undefined ? 0 : Math.min(100, time - this.clockTime);
      this.clockTime = time;
      try {
        // One synchronous run: each playing owner is checked as it applies, the policy pass skips those checks, and
        // the draw takes the pass's verdict (`drawVerified`). Nothing of the page runs between them.
        const applied = new Set<string>();
        for (const [id, owner] of this.ownership) { owner.check?.(); if (owner.lease.tick(delta)) applied.add(id); }
        // Effect transitions step here while the clock runs: this tick's one draw shows them with what else plays.
        this.effectTransitionsStepped = time;
        this.stepEffectTransitions();
        this.tickRipples(delta);
        const policy = this.policyThenDraw(applied);
        if (policy) this.recover(policy);
      } catch (error) { this.recover(`Animation ownership failure: ${String(error)}`); }
      this.startClock();
    }));
  }
  /**
   * Wraps a frame callback so its work is reported as one `frameTickMs` sample; the frames it draws stay `frameWorkMs`.
   * It runs as part of the rendering update (`inRendering`).
   */
  private timed(callback: (time: number) => void) {
    return (time: number) => {
      const done = this.core?.timeTick();
      try { this.inRendering(() => callback(time)); } finally { done?.(); }
    };
  }
  /** Convenience over `setEffects` for one ripple; `null` clears the layer's effect ownership. */
  setRipple(id: string, value: Ripple | null) {
    if (value) {
      const ripple = validateRipple(value);
      this.setEffects(id, [{ kind: "ripple", parameters: { amplitude: ripple.amplitude }, time: { seconds: ripple.seconds, playing: ripple.playing },
        bounds: "layer", interaction: "decorative", media: "identity", fallback: "static" }]);
    } else {
      this.assertLive();
      if (!this.registry.has(id)) throw new Error(`Unknown Surface: ${id}`);
      this.effects.get(id)?.finish({ status: "cancelled", reason: "setRipple cleared effect ownership" });
    }
  }
  /**
   * Validates an effect chain for a layer and returns what `setEffects` installs: the validated chain, whether it is
   * a transition (`inert`) chain and whether the layer's pass must be rebuilt for it. Throws, changing nothing, for a
   * chain the layer or the present state refuses.
   */
  private admitEffects(id: string, descriptors: readonly EffectDescriptor[]) {
    const layer = this.registry.get(id);
    if (!layer) throw new Error(`Unknown Surface: ${id}`);
    const values = validateEffects(descriptors);
    const transition = values[0]!.interaction === "inert";
    if (transition) {
      if (layer.decorative) throw new Error("Decorative layers use decorative effect interaction");
      // The boundary keeps the layer's hit area while its content is inert, so a click on
      // displaced pixels lands on it instead of on a control in or under the layer.
      if (layer.element.matches(interactive)) throw new Error("Transition effects require a non-interactive layer boundary element");
    } else if (!layer.decorative || !decorative(layer.element)) throw new Error("Effects require explicit decorative, inert, aria-hidden noninteractive enrollment");
    const state = this.renderer().state();
    if (state.initializing || state.transitioning || state.resources.pendingEngines || (state.resources.pendingCleanups && state.mode !== "gpu") || state.resources.probeReadbacks) throw new Error("Effects require idle DOM or admitted GPU without pending lifecycle work");
    // A custom definition the layer's current pass was not built with gets a new pass: the
    // renderer compiles it as a successor and keeps presenting the previous frame until ready.
    let rebuild = false;
    for (const value of values) if (value.kind === "custom") {
      if (!navigator.gpu) throw new Error("Application effect requires WebGPU; original DOM remains usable");
      if (state.mode === "gpu" && !this.renderer().acceptsCustom(id, value.definition)) rebuild = true;
    }
    return { layer, values, transition, rebuild };
  }
  /**
   * Validates and installs an effect chain on a layer, replacing any previous one, and returns its handle. A
   * `decorative` chain needs decorative enrollment; an `inert` one runs on any layer and holds its content inert
   * meanwhile. Custom effects (a color function, a displacement) need WebGPU and may rebuild the layer's pass.
   * Ordinary DOM keeps only the static original, so effects finish as `fallback` there.
   */
  setEffects(id: string, descriptors: readonly EffectDescriptor[]): EffectHandle {
    this.assertLive();
    const { layer, values, transition, rebuild } = this.admitEffects(id, descriptors);
    if (this.reduced.matches) for (const value of values) value.time.playing = false;
    let active = true;
    let unlock: (() => void) | undefined;
    let resolve!: (result: EffectResult) => void;
    const finished = new Promise<EffectResult>(done => { resolve = done; });
    const counter = transition ? "transitionEffects" : "decorativeEffects";
    const entry = { values, transition, finish: (result: EffectResult) => {
      if (!active) return;
      active = false;
      unlock?.();
      if (this.effects.get(id) === entry) { this.effects.delete(id); this.resources[counter]--; this.invalidatePolicy(); }
      resolve(result);
      this.stopClock(); this.requestDraw(); this.startClock();
    }, write: (parameters: readonly Record<string, number>[]) => {
      if (!Array.isArray(parameters) || parameters.length !== values.length) throw new Error("Effect update requires one parameter set per operation");
      if (!active || this.effects.get(id) !== entry) throw new Error("Effect handle is no longer active");
      const next = validateEffects(values.map((value, index) => ({ ...value, parameters: parameters[index]! }) as EffectDescriptor));
      next.forEach((value, index) => { values[index]!.parameters = value.parameters; });
    } };
    this.effects.get(id)?.finish({ status: "replaced", reason: "Validated successor acquired ownership" });
    this.effects.set(id, entry);
    this.invalidatePolicy();
    this.resources[counter]++;
    if (transition) unlock = lockContent(layer.element,
      () => entry.finish({ status: "cancelled", reason: "Layer content became interactive during a transition effect" }));
    if (rebuild) { this.revision++; this.reconcile(); }
    this.stopClock();
    this.requestDraw();
    this.startClock();
    const change = (operation: () => void) => {
      this.assertLive();
      if (!active || this.effects.get(id) !== entry) throw new Error("Effect handle is no longer active");
      operation(); this.stopClock(); this.requestDraw(); this.startClock();
    };
    return {
      finished, state: () => ({ active, effects: validateEffects(values) }),
      seek: seconds => { effectNumber(seconds, 0, 1e6, "Effect seconds"); change(() => { for (const value of values) value.time.seconds = seconds; }); },
      play: () => change(() => { if (this.reduced.matches) throw new Error("Effect playback is disabled by reduced motion"); for (const value of values) value.time.playing = true; }),
      pause: () => change(() => { for (const value of values) value.time.playing = false; }),
      update: parameters => {
        if (!Array.isArray(parameters) || parameters.length !== values.length) throw new Error("Effect update requires one parameter set per operation");
        const next = validateEffects(values.map((value, index) => ({ ...value, parameters: parameters[index]! }) as EffectDescriptor));
        change(() => next.forEach((value, index) => { values[index]!.parameters = value.parameters; }));
      },
      cancel: () => entry.finish({ status: "cancelled", reason: "Effect cancelled" }),
      dispose: () => entry.finish({ status: "disposed", reason: "Effect disposed" }),
    };
  }
  /**
   * Runs a transition effect on a layer over time and returns its handle: the effect's chain is installed with
   * `setEffects` (so the layer's content is inert meanwhile, on any enrolled layer whose boundary is not a control)
   * and its parameters follow the progress every frame, with no capture and no recompile.
   *
   * - `out` (the default) takes the layer from as it is to gone. It then stays gone, and its content inert, until the
   *   layer is removed, another effect or effect transition takes the layer, or the handle is cancelled: remove the
   *   layer, or what is in it, when `finished` resolves. `in` runs from gone to the layer as it is and ends there,
   *   with the content interactive again.
   * - Cancelling the handle of a layer that has gone takes effect when the task ends. If the layer's content changed in
   *   that task (it was removed, say) the layer is released in the frame that first shows the new content, so no frame
   *   shows again what it left with; with the content unchanged it shows again at once.
   * - A transition that replaces one of the same effect on the layer continues from its progress.
   * - In ordinary DOM, and with reduced motion, nothing is drawn of the effect and the layer shows as it is, but the
   *   inert content is the same; reduced motion completes at once. A hidden document pauses it.
   * - A custom effect the layer's pass was not built with compiles first (the frame before stays meanwhile); the
   *   transition starts moving when it is ready, or after 2 s.
   *
   * `finished` resolves `completed` at the end, or `cancelled` with the reason when the handle is cancelled or the
   * chain ends early (replaced, the layer released, a return to ordinary DOM). Throws, changing nothing, for what
   * `setEffects` refuses and for invalid timing.
   */
  effectTransition(id: string, effect: TransitionEffect, options: EffectTransitionOptions): TransitionHandle {
    this.assertLive();
    const timing = transitionTiming(effect, options);
    let resolve!: (result: TransitionResult) => void;
    const finished = new Promise<TransitionResult>(done => { resolve = done; });
    const run = this.runEffectTransition(id, effect, timing, this.effectTransitionOrigin(id, effect, timing), effectTransitionClock(), resolve);
    return { finished, cancel: () => run.release("Cancelled") };
  }
  /**
   * Hands over from one layer to another through a transition effect, as one call with one handle: layer `from` goes
   * out while layer `to` comes in, as two runs of `effectTransition` on one clock. Both are stepped in the same frame
   * and drawn by its one draw, and a pause (a hidden document) or a wait for a pass to compile holds both.
   *
   * - `effect` is one transition effect for both layers, or `{ out, in }` for each its own. Each layer takes
   *   `duration`; `offset` starts the arriving layer that much after the leaving one (0, the default, moves both
   *   together; `duration` brings it in when the other has gone; negative starts it first). It is not drawn before.
   * - Each layer ends as its own run does: `from` stays gone, and its content inert, until the layer is removed,
   *   another effect or effect transition takes it, or the handle is cancelled; `to` is as it is, interactive.
   *   Remove `from`, or what is in it, when `finished` resolves.
   * - `cancel` ends both runs and removes both chains: each layer shows as it is, interactive, and a `from` that was
   *   held gone shows again. A run that ends by itself (its layer released, its chain replaced) leaves the other
   *   running to its own end.
   * - A handover that replaces a run of the same effect on a layer continues it from its progress, so the reverse
   *   handover turns both layers round where they are.
   *
   * `finished` resolves once both runs have ended: `completed` when both completed, otherwise `cancelled` with the
   * reason of the first that was. Throws, changing neither layer, for what `effectTransition` refuses on either,
   * for the same layer twice and for invalid timing.
   */
  effectHandover(from: string, to: string, effect: HandoverEffect, options: EffectHandoverOptions): TransitionHandle {
    this.assertLive();
    const timings = handoverTimings(effect, options);
    if (from === to) throw new Error("Effect handovers require two different layers");
    // Where each run starts is read before either starts: a start ends the run it replaces.
    const sides = [{ id: from, ...timings.out }, { id: to, ...timings.in }].map(side => ({ ...side, origin: this.effectTransitionOrigin(side.id, side.effect, side.timing) }));
    // Both chains are admitted before either is installed: a refused handover changes neither layer.
    for (const side of sides) this.admitEffects(side.id, transitionDescriptors(side.effect, side.origin));
    const clock = effectTransitionClock();
    const results: TransitionResult[] = [];
    let resolve!: (result: TransitionResult) => void;
    const finished = new Promise<TransitionResult>(done => { resolve = done; });
    const settled = (result: TransitionResult) => {
      results.push(result);
      if (results.length === sides.length) resolve(results.find(entry => entry.status === "cancelled") ?? result);
    };
    const runs: RunningEffectTransition[] = [];
    try { for (const side of sides) runs.push(this.runEffectTransition(side.id, side.effect, side.timing, side.origin, clock, settled)); }
    catch (error) { for (const run of runs) run.finish(String(error)); throw error; }
    return { finished, cancel: () => { for (const run of runs) run.release("Cancelled"); } };
  }
  /** The progress a run of `effect` on a layer starts from: that of a run of the same effect it replaces, or the far end. */
  private effectTransitionOrigin(id: string, effect: TransitionEffect, timing: TransitionTiming) {
    const prior = this.effectTransitions.get(id);
    return prior?.effect === effect ? prior.progress() : 1 - timing.target;
  }
  /**
   * Starts one run of an effect transition on a layer, from progress `from` and on `clock` (its own, or the one the
   * two runs of a handover share), and returns it. `settled` is called once, with how the run ended.
   */
  private runEffectTransition(id: string, effect: TransitionEffect, timing: TransitionTiming, from: number, clock: EffectTransitionClock, settled: (result: TransitionResult) => void): RunningEffectTransition {
    const prior = this.effectTransitions.get(id);
    const drawn = drawsTransition(effect);
    const chain = this.setEffects(id, transitionDescriptors(effect, from));
    const owner = this.effects.get(id);
    prior?.finish("Replaced");
    // The clock waits for a pass that has the chain's custom effects: until then the frame before is presented.
    const wait = { id, definitions: drawn ? effect.operations.flatMap(operation => operation.kind === "custom" ? [operation.definition] : []) : [] };
    if (wait.definitions.length) clock.waits.add(wait);
    let progress = from;
    // `moving`: the transition still steps; `ended`: its chain is gone or given up. Between the two an `out` holds.
    let moving = true, ended = false, reported = false, releasing = false;
    const settle = (status: TransitionResult["status"], reason: string) => { if (!reported) { reported = true; settled({ status, reason }); } };
    // Writes the parameters at a progress. The draw is the caller's: one for every transition stepped in a frame.
    const write = (value: number) => {
      progress = value;
      if (drawn) owner?.write(effect.parameters(value));
    };
    const rest = () => {
      moving = false;
      clock.waits.delete(wait);
      this.releaseEffectTransitionFrame();
    };
    const forget = () => {
      ended = true;
      if (this.effectTransitions.get(id) === entry) this.effectTransitions.delete(id);
      rest();
    };
    const entry: RunningEffectTransition = {
      effect,
      progress: () => progress,
      moving: () => moving && clock.pausedAt === undefined,
      finish: reason => {
        if (ended) return;
        forget();
        chain.cancel();
        settle("cancelled", reason);
      },
      release: reason => {
        // A running transition ends at once. A layer that has gone ends when the task does, so that content removed or
        // changed in the same task, before or after this call, is known by then.
        if (ended || moving) { entry.finish(reason); return; }
        if (releasing) return;
        releasing = true;
        queueMicrotask(() => {
          if (ended) return;
          forget();
          // The layer's texture still holds what it left with. Where its content has changed since, the chain hides
          // that until the new content is uploaded (`releaseCapturedEffects`): no frame shows the old content again.
          this.mutated(this.mutation.takeRecords());
          if (owner && this.effects.get(id) === owner && this.core?.awaitsCapture(id)) this.effectReleases.set(id, { owner, cancel: () => chain.cancel() });
          else chain.cancel();
          settle("cancelled", reason);
        });
      },
      complete: reason => {
        if (ended || !moving) return;
        // A layer that has gone draws nothing, so its operations' own clocks stop with it: holding it asks for no frame.
        try { write(timing.target); if (timing.direction === "out") chain.pause(); }
        catch (error) { entry.finish(String(error)); return; }
        // An arriving layer is itself again; a layer that has gone keeps its chain, and its content inert.
        if (timing.direction === "in") { forget(); chain.cancel(); }
        else rest();
        settle("completed", reason);
      },
      pause: () => { if (moving && clock.pausedAt === undefined) clock.pausedAt = performance.now(); },
      resume: () => {
        if (!moving || clock.pausedAt === undefined) return;
        clock.start += performance.now() - clock.pausedAt;
        clock.pausedAt = undefined;
        this.requestEffectTransitionFrame();
      },
      step: now => {
        if (!moving || clock.pausedAt !== undefined) return;
        if (now < clock.deadline && this.effectTransitionWaits(clock)) { clock.start = now; return; }
        const elapsed = now - clock.start;
        if (timing.ended(elapsed)) { entry.complete("Finished"); return; }
        try { write(timing.progress(from, elapsed)); }
        catch (error) { entry.finish(String(error)); }
      },
    };
    this.effectTransitions.set(id, entry);
    // The chain can end without the transition: replaced by `setEffects`, its layer released, a return to ordinary DOM.
    void chain.finished.then(result => {
      if (ended) return;
      forget();
      settle("cancelled", result.reason);
    });
    if (this.reduced.matches) entry.complete("Reduced motion");
    else if (this.environment.visible) this.requestEffectTransitionFrame();
    else clock.pausedAt = clock.start;
    return entry;
  }
  /**
   * In a paint, after its uploads and before its draw: the chains waiting in `effectReleases` are drawn no more, from
   * this paint's draw on, and are removed when the paint is over.
   */
  private releaseCapturedEffects() {
    for (const [id, release] of this.effectReleases) {
      this.effectReleases.delete(id);
      if (this.effects.get(id) !== release.owner) continue;
      release.owner.released = true;
      queueMicrotask(release.cancel);
    }
  }
  /** Whether a layer of a clock's runs is presented by a pass that does not have its run's custom effects yet. */
  private effectTransitionWaits(clock: EffectTransitionClock) {
    if (this.core?.phase() !== "gpu") return false;
    for (const { id, definitions } of clock.waits) for (const definition of definitions) if (!this.renderer().acceptsCustom(id, definition)) return true;
    return false;
  }
  /** Steps every moving effect transition to now. The parameters are written; the draw is the caller's. */
  private stepEffectTransitions() {
    const now = performance.now();
    for (const entry of [...this.effectTransitions.values()]) entry.step(now);
  }
  /**
   * Asks for the shared effect-transition frame, which steps every moving one and asks for one draw of them all,
   * unless it is pending or nothing moves. While the shared clock runs (an effect or an owned animation is playing)
   * its tick steps them instead, and draws once for both: this frame then only keeps itself asked for.
   */
  private requestEffectTransitionFrame() {
    if (this.effectTransitionFrame || ![...this.effectTransitions.values()].some(entry => entry.moving())) return;
    this.resources.controllerFrames++;
    this.effectTransitionFrame = requestAnimationFrame(time => {
      this.effectTransitionFrame = 0;
      this.resources.controllerFrames--;
      if (this.effectTransitionsStepped !== time && !this.clockFrame) this.timed(() => { this.stepEffectTransitions(); this.requestDraw(); })(time);
      this.requestEffectTransitionFrame();
    });
  }
  /** Cancels the pending effect-transition frame once no transition moves. */
  private releaseEffectTransitionFrame() {
    if (!this.effectTransitionFrame || [...this.effectTransitions.values()].some(entry => entry.moving())) return;
    cancelAnimationFrame(this.effectTransitionFrame);
    this.effectTransitionFrame = 0;
    this.resources.controllerFrames--;
  }
  /**
   * Validates and installs a persistent material on any enrolled layer, interactive or decorative, replacing the
   * layer's previous material, and returns its handle. A material only changes how the layer's pixels are lit,
   * never where they are, so the layer keeps its native controls and input. Inside the layer the change is one
   * brightness factor per point within `interior.max`, the same for text and its face. The material persists
   * across DOM and GPU presentation (ordinary DOM shows the original). Custom materials need WebGPU, are refused
   * with compiled programs, and may rebuild the layer's pass.
   */
  setMaterial(id: string, descriptor: MaterialDescriptor): MaterialHandle {
    this.assertLive();
    const layer = this.registry.get(id);
    if (!layer) throw new Error(`Unknown Surface: ${id}`);
    const value = validateMaterial(descriptor);
    if (!navigator.gpu) throw new Error("Application material requires WebGPU; original DOM remains usable");
    if (this.options.compiled) throw new Error("Compiled programs do not include runtime materials");
    const state = this.renderer().state();
    if (state.initializing || state.transitioning || state.resources.pendingEngines || (state.resources.pendingCleanups && state.mode !== "gpu") || state.resources.probeReadbacks) throw new Error("Materials require idle DOM or admitted GPU without pending lifecycle work");
    // A definition the layer's current pass was not built with gets a new pass, compiled as a successor while
    // the previous frame keeps presenting.
    const rebuild = state.mode === "gpu" && !this.renderer().acceptsMaterial(id, isSceneMaterial(value) ? "relief" : value.definition);
    let active = true;
    let resolve!: (result: EffectResult) => void;
    const finished = new Promise<EffectResult>(done => { resolve = done; });
    const entry = { value, finish: (result: EffectResult) => {
      if (!active) return;
      active = false;
      if (this.materials.get(id) === entry) { this.materials.delete(id); this.resources.materials--; }
      resolve(result);
      this.requestDraw();
    } };
    this.materials.get(id)?.finish({ status: "replaced", reason: "Validated successor acquired ownership" });
    this.materials.set(id, entry);
    this.resources.materials++;
    if (rebuild) { this.revision++; this.reconcile(); }
    this.requestDraw();
    return {
      finished, state: () => ({ active, material: validateMaterial(entry.value) }),
      update: change => {
        this.assertLive();
        if (!active || this.materials.get(id) !== entry) throw new Error("Material handle is no longer active");
        entry.value = validateMaterial(isSceneMaterial(entry.value)
          ? { ...entry.value, scene: change as ReliefScene & StageScene }
          : { ...entry.value, parameters: change as Record<string, number> });
        this.requestDraw();
      },
      setEmitters: emitters => {
        this.assertLive();
        if (!active || this.materials.get(id) !== entry) throw new Error("Material handle is no longer active");
        entry.value = withEmitters(entry.value, emitters);
        this.requestDraw();
      },
      cancel: () => entry.finish({ status: "cancelled", reason: "Material cancelled" }),
      dispose: () => entry.finish({ status: "disposed", reason: "Material disposed" }),
    };
  }
  /** Advances playing effect time (or all when `force`), wrapping at 1000 seconds. */
  private tickRipples(milliseconds: number, force = false) {
    for (const effect of this.effects.values()) for (const value of effect.values) if (value.time.playing || force) value.time.seconds = (value.time.seconds + milliseconds / 1000) % 1000;
  }
  /**
   * Deterministic timeline stepping for measurement: advances owned animations and effects by a fixed
   * `milliseconds` per real displayed frame, even when paused, and returns `state()` before and after.
   * Requires idle GPU without reduced motion; a policy violation disables GPU and throws.
   */
  async advance(frames = 300, milliseconds = 1000 / 60) {
    this.assertLive();
    if (!Number.isInteger(frames) || frames < 1 || frames > 10000 || !Number.isFinite(milliseconds) || milliseconds < 0 || milliseconds > 1000) throw new Error("Invalid bounded timeline advance");
    if (this.moving || this.renderer().phase() !== "gpu" || this.reduced.matches) throw new Error("Timeline advance requires idle GPU without reduced motion");
    this.stopClock();
    await this.settle();
    const before = this.state(), generation = this.renderer().version();
    this.moving = true;
    try {
      for (let index = 0; index < frames; index++) {
        if (!this.environment.visible) await new Promise<void>((resolve, reject) => {
          this.visibilityWaiters.add({ resolve, reject }); this.resources.visibilityWaiters++;
        });
        await new Promise<void>((resolve, reject) => {
          this.resources.controllerFrames++;
          const id = requestAnimationFrame(() => { this.motionFrame = undefined; this.resources.controllerFrames--; resolve(); });
          this.motionFrame = { id, reject };
        });
        if (!this.environment.visible) { index--; continue; }
        if (this.renderer().phase() !== "gpu" || generation !== this.renderer().version()) throw new Error("Timeline interrupted by renderer generation");
        const ticked = this.renderer().timeTick();
        const applied = new Set<string>();
        for (const [id, owner] of this.ownership) { owner.check?.(); if (owner.lease.tick(milliseconds, true)) applied.add(id); }
        this.tickRipples(milliseconds, true);
        // This continuation runs in the frame callback's microtasks, inside the rendering update.
        const policy = this.policyThenDraw(applied);
        if (policy) { await this.disable(); throw new Error(policy); }
        ticked();
      }
    } finally { this.moving = false; this.startClock(); }
    return { before, after: this.state() };
  }
  /** A snapshot of the mode, its reason, the admission and the layers, with the renderer's diagnostics (`CanvasState`). */
  state(): CanvasState {
    const renderer = this.renderer().state();
    return { ...renderer, metrics: { ...renderer.metrics, ...this.checks }, environment: { ...this.environment }, registryRevision: this.revision,
      admission: { policy: this.options.admissionPolicy ?? "explicit", intent: this.admissionIntent, reason: this.admissionReason,
        reasonCode: this.admissionReasonCode, waiting: this.admissionWaiting },
      layers: this.ordered().map(layer => ({ id: layer.id, width: layer.element.offsetWidth, height: layer.element.offsetHeight,
        matrix: this.matrix(layer), transform: { ...layer.transform }, ...(layer.origin ? { origin: layer.origin } : {}) })),
      runtimeResources: { ...this.resources, presentationOverrides: this.relinquishedDeclarations.size,
        cssReplacementSources: [...this.ownership.values()].reduce((sum, owner) => sum + (owner.resources?.() ?? 0), 0) }, moving: this.moving,
      animationOwnership: [...this.ownership].map(([id, owner]) => ({ id, ...owner.lease.playback.state() })),
      declarativeMotion: [...this.transitions].map(([id, motion]) => ({ id, start: motion.start, end: motion.end })),
      decorativeEffects: [...this.effects].map(([id, effect]) => {
        const ripple = effect.values.find(value => value.kind === "ripple");
        return { id, interaction: effect.values[0]!.interaction, amplitude: ripple?.parameters.amplitude ?? 0, seconds: ripple?.time.seconds ?? effect.values[0]!.time.seconds, playing: ripple?.time.playing ?? false,
          effects: effect.values.map(value => ({ kind: value.kind, parameters: { ...value.parameters }, time: { ...value.time } })) };
      }),
      materials: [...this.materials].map(([id, { value }]) => value.kind === "stage"
        ? { id, kind: value.kind, particles: value.scene.particles.length, backdrop: value.scene.backdrop !== undefined }
        : value.kind === "instrument"
        // Objects drawn at the Relief level, and why (containment, budget, compile, pending...), as the renderer last drew them.
        ? { id, kind: value.kind, primitives: value.scene.primitives.length, objects: value.scene.objects.length,
          parts: value.scene.objects.reduce((sum, object) => sum + object.parts.length, 0), interior: { ...value.scene.interior },
          degraded: renderer.instrument?.layers.find(layer => layer.id === id)?.steppedDown ?? [] }
        : isSceneMaterial(value)
        ? { id, kind: value.kind, primitives: value.scene.primitives.length, interior: { ...value.scene.interior },
          ...(value.kind === "objects" ? { degraded: reliefDegraded(value.scene) } : {}) }
        : { id, kind: value.kind, name: value.definition.name, parameters: { ...value.parameters }, interior: { ...value.interior } }),
      // Fixed values, not measured from live state.
      effectBudget: { passes: 1, operationsPerLayer: 3, extraTextures: 0, uniformBytesPerLayer: 160, gpuTimestampMs: null },
    };
  }
  /**
   * Final teardown: cancels intent, motion and transitions, disposes the renderer (which unmounts the React
   * root), then disconnects observers and listeners. Safe to call again; later calls return `state()`.
   */
  async dispose() {
    if (this.stopped) return this.state();
    this.admissionEpoch++;
    this.endStageWait?.();
    this.admissionIntent = "disabled";
    this.cancelTransitions("Disposed");
    for (const transition of [...this.effectTransitions.values()]) transition.finish("Disposed");
    this.effectReleases.clear();
    this.cancelMotion();
    this.releaseStructure();
    this.disposalRequested = true;
    try { await this.renderer().dispose(); }
    finally { this.disposalRequested = false; }
    for (const material of [...this.materials.values()]) material.finish({ status: "disposed", reason: "Runtime disposed" });
    for (const id of this.motions.keys()) this.cancelNativeMotion(id);
    this.relinquishedDeclarations.clear();
    this.stopped = true;
    this.mutation.disconnect();
    this.resize.disconnect();
    this.borders.disconnect();
    this.viewportAncestors.clear();
    this.externalAncestors.clear();
    this.viewportGeometry = new WeakMap();
    this.resources.mutationObservers = this.resources.resizeObservers = 0;
    for (const remove of this.removers.splice(0)) remove();
    return this.state();
  }
}

/**
 * The clock of an effect transition's run, or the one the two runs of a handover share: when it started, since when
 * it is paused, and the layers whose pass must have a run's custom effects before it moves (it restarts until they
 * do, or until `deadline`).
 */
interface EffectTransitionClock {
  start: number;
  pausedAt: number | undefined;
  readonly deadline: number;
  readonly waits: Set<{ readonly id: string; readonly definitions: readonly ApplicationEffect[] }>;
}
function effectTransitionClock(): EffectTransitionClock {
  const start = performance.now();
  return { start, pausedAt: undefined, deadline: start + 2000, waits: new Set() };
}
/** Whether a transition effect's own chain can be installed: without WebGPU a custom chain is refused. */
function drawsTransition(effect: TransitionEffect) {
  return !!navigator.gpu || effect.operations.every(operation => operation.kind !== "custom");
}
/**
 * The chain a run of `effect` installs at `progress`: its own, or, where nothing would be drawn of it, a placeholder
 * that holds the content inert.
 */
function transitionDescriptors(effect: TransitionEffect, progress: number) {
  return drawsTransition(effect) ? transitionChain(effect, progress) : transitionPlaceholder();
}
/** One run of an effect transition (`effectTransition`, `effectHandover`), as the shared frame and the environment listeners drive it. */
interface RunningEffectTransition {
  readonly effect: TransitionEffect;
  /** The effect's progress now: 0 the layer as it is, 1 gone. */
  progress(): number;
  /** Whether it wants frames: not ended, not holding, not paused. */
  moving(): boolean;
  /** Ends it and removes its chain: `cancelled` with `reason`, unless it had completed. */
  finish(reason: string): void;
  /**
   * The handle's `cancel`: `finish`, except for a layer that has gone, whose chain is removed with the capture of
   * the content that changed in the same task, or when that task ends if none did.
   */
  release(reason: string): void;
  /** Jumps to the end state and completes with `reason`; nothing once it has completed or ended. */
  complete(reason: string): void;
  pause(): void;
  resume(): void;
  step(now: number): void;
}
/**
 * Makes an enrolled layer's content inert for a transition effect while the boundary keeps
 * its hit area. Children added meanwhile are locked too. Returns the release; `broken` runs
 * when application code makes locked content interactive again.
 */
function lockContent(boundary: HTMLElement, broken: () => void) {
  const owned = new Set<HTMLElement>();
  const lock = (node: Node) => { if (node instanceof HTMLElement && !node.inert) { node.inert = true; owned.add(node); } };
  for (const child of boundary.children) lock(child);
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === "childList" && record.target === boundary) record.addedNodes.forEach(lock);
      else if (record.type === "attributes" && record.target instanceof HTMLElement && owned.has(record.target) && !record.target.inert) {
        owned.delete(record.target);
        broken();
        return;
      }
    }
  });
  observer.observe(boundary, { childList: true, subtree: true, attributes: true, attributeFilter: ["inert"] });
  return () => {
    observer.disconnect();
    for (const node of owned) node.inert = false;
    owned.clear();
  };
}
/**
 * The time of the frame the document is building, or built last (`document.timeline.currentTime`): the same in
 * every callback of one frame. Undefined where the document has no timeline.
 */
function frameTime() {
  const time = document.timeline?.currentTime;
  return typeof time === "number" ? time : undefined;
}
