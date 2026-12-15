/// <reference types="@types/webxr" preserve="true" />
/**
 * Public entry point of `@underglass/core`: the framework-neutral runtime that framework adapters
 * (`@underglass/react`, or your own) and plain-DOM applications build on. It holds the shared GPU
 * engine, the mount boundary, enrollment, motion, effects and the typed style compiler, and never
 * imports a UI framework. Anything not re-exported here is internal. Build-time generators
 * (`./build`) and the worker backend (`./worker`,
 * `./worker/thread`) are separate package entries.
 */
export { CanvasRuntime } from "./runtime.js";
export type { AdmissionPolicy, EnableOptions, LayerDefinition, RuntimeOptions, CanvasController } from "./runtime.js";
export type { AdmissionReasonCode } from "./admission.js";
export type { CanvasState, CanvasAdmissionState, CanvasLayerState, CanvasDiagnostics } from "./state.js";
export { createCanvasHosts, canvasHostsMarkup } from "./hosts.js";
export type { CanvasHosts } from "./hosts.js";
export { EnrollmentError } from "./enrollment.js";
export type { EnrollmentOptions, EnrollmentErrorCode } from "./enrollment.js";
export { affine, pivot } from "./affine.js";
export type { Transform, TransformOrigin, Affine, Point } from "./affine.js";
export { compileStyle } from "./compiler.js";
export type { Layout, Appearance, CompiledStyle } from "./compiler.js";
export { mountApplicationModule } from "./module.js";
export type { LocalApplicationModule } from "./module.js";
export type { RendererStatus as CanvasStatus } from "./renderer.js";
export { GPU_VALUE_ATTRIBUTE } from "./renderer.js";
export type { AnimationPlayback, ReleaseOptions } from "./animation.js";
export type { CSSAnimationSource } from "./css-animation.js";
export type { CompiledAnimation, CompiledProgramSet, ShaderProgram, ShaderBinding } from "./compiled.js";
export type { Ripple } from "./ripple.js";
export { defineEffect } from "./effects.js";
export type { ApplicationEffect, ParameterRange, EffectDescriptor, EffectTime, EffectHandle, EffectResult, MaterialDescriptor, MaterialHandle, CustomMaterial, ReliefMaterial, ObjectsMaterial, StageMaterial, InstrumentMaterial } from "./effects.js";
export type { HandoverEffect, EffectHandoverOptions } from "./effect-transition.js";
export { defineTransitionEffect } from "./effect-transition.js";
export type { TransitionEffect, TransitionOperation, EffectTransitionOptions, EffectMotion } from "./effect-transition.js";
export { dissolveTransition, burnTransition, irisTransition, scanTransition, mosaicTransition, exposureTransition, blindsTransition, waterTransition, pixelateTransition, glitchTransition, genieTransition, foldTransition } from "./transitions-pack.js";
export type { InstrumentScene, InstrumentObject, InstrumentPart, InstrumentProfile, InstrumentPose, InstrumentRecipe, InstrumentEmitter, InstrumentCaster, InstrumentMeshProfile, InstrumentMeshSource } from "./instrument-scene.js";
export type { ReliefScene, ReliefPrimitive, ReliefObject, ReliefMaterial as ReliefSceneMaterial } from "./relief.js";
export type { SceneEmitter, ProtectedRects } from "./emitters.js";
export type { StageScene, StageParticle } from "./stage.js";
export type { MotionKeyframe, MotionTiming, MotionDescriptor, MotionHandle, TransitionHandle, TransitionResult, CoordinatedMotion } from "./motion.js";
