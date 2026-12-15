/**
 * Public entry point of `@underglass/react`: the typed React components and hooks and the explicit
 * `mountCanvasApp` bootstrap, plus the framework-neutral host helpers, enrollment errors, trusted
 * local module adapter and public authoring, motion and effect types re-exported from
 * `@underglass/core`. Anything not re-exported here is internal. Build-time generators (`./build`)
 * and the worker backend (`./worker`, `./worker/thread`)
 * are separate package entries.
 */
export { GPUHost, Surface, Box, NativeScroll, NativeOverlay, Presence, useSurfaceRef, useNativeOverlayHost, useGPUHost, mountCanvasApp, prerenderCanvasApp } from "./react.js";
export type { SurfaceProps, BoxProps, PresenceProps, MountCanvasOptions } from "./react.js";
// Named re-exports of core, the same as `@underglass/vue`'s plus `canvasHostsMarkup` (prerendering);
// `tests/unit/adapter-exports.unit.test.mjs` holds the two lists to each other.
export { createCanvasHosts, canvasHostsMarkup, EnrollmentError, mountApplicationModule, defineEffect, defineTransitionEffect } from "@underglass/core";
// The built-in transition effects: each is a pure definition, so a bundler drops the ones an application does not import.
export { dissolveTransition, burnTransition, irisTransition, scanTransition, mosaicTransition, exposureTransition, blindsTransition, waterTransition, pixelateTransition, glitchTransition, genieTransition, foldTransition } from "@underglass/core";
export type {
  TransitionEffect, TransitionOperation, EffectTransitionOptions, EffectMotion, HandoverEffect, EffectHandoverOptions,
  CanvasController, CanvasHosts, EnrollmentOptions, EnrollmentErrorCode, Transform, TransformOrigin, Affine, Point,
  Layout, Appearance, LocalApplicationModule, AdmissionPolicy, AdmissionReasonCode, EnableOptions, LayerDefinition, RuntimeOptions, CanvasStatus, CanvasState, CanvasAdmissionState, CanvasLayerState, CanvasDiagnostics,
  AnimationPlayback, ReleaseOptions, CSSAnimationSource, CompiledAnimation, CompiledProgramSet, Ripple,
  ApplicationEffect, ParameterRange, EffectDescriptor, EffectTime, EffectHandle, EffectResult, MaterialDescriptor, MaterialHandle, CustomMaterial, ReliefMaterial, ReliefScene, ReliefPrimitive, ReliefSceneMaterial,
  MotionKeyframe, MotionTiming, MotionDescriptor, MotionHandle, TransitionHandle, TransitionResult, CoordinatedMotion,
  ShaderProgram, ShaderBinding,
} from "@underglass/core";
