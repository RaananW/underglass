/**
 * Type-level check of the published API. It is compiled by `tsc` in the installed-package consumer; the
 * build fails if a public type or function is missing or an internal file becomes importable.
 */
import {
  mountApplicationModule, defineEffect,
  type AdmissionPolicy, type AdmissionReasonCode, type EnableOptions, type MountCanvasOptions, type CanvasController, type RuntimeOptions,
  type CanvasState, type CanvasAdmissionState, type CanvasLayerState, type CanvasDiagnostics, type CanvasStatus,
  type LocalApplicationModule, type LayerDefinition, type SurfaceProps, type BoxProps,
  type PresenceProps, type Transform, type Affine, type Point, type Layout, type Appearance,
  type EnrollmentOptions, type EnrollmentErrorCode, type AnimationPlayback, type CSSAnimationSource,
  type Ripple, type ApplicationEffect, type ParameterRange, type EffectDescriptor,
  type EffectTime, type EffectHandle, type EffectResult, type MotionKeyframe, type MotionTiming,
  type MotionDescriptor, type MotionHandle, type TransitionHandle, type TransitionResult, type CoordinatedMotion,
  type CompiledProgramSet, type ShaderProgram, type ShaderBinding,
} from "@underglass/react";
import { workerCompositorProgram } from "@underglass/react/build";
import { mountWorkerCanvasApp, WorkerSurface,
  type WorkerMountOptions, type WorkerSurfaceProps, type WorkerProgram, type WorkerAnimation, type WorkerStats,
} from "@underglass/react/worker";
import { startWorkerCompositor } from "@underglass/react/worker/thread";
import * as coreWorker from "@underglass/core/worker";
import * as coreThread from "@underglass/core/worker/thread";
// The framework-neutral runtime that framework adapters build on.
import { CanvasRuntime, compileStyle, createCanvasHosts, type CompiledStyle, type CanvasController as CoreController } from "@underglass/core";
import { workerCompositorProgram as coreWorkerProgram } from "@underglass/core/build";
import { defineColorFilters, contrast, duotone, exposure, saturation, type ColorAdjustments, type ColorMatrix, type RGB } from "@underglass/core/filters";

const shadow: RGB = [0, 20, 80];
const palette = defineColorFilters([contrast(1.2), duotone(shadow, [255, 240, 210]), exposure(0.5), saturation(0)]);
export const grade = (settings: ColorAdjustments): EffectDescriptor => palette.effect(1, settings);
export const rows: ColorMatrix = palette.matrix(1);
// @ts-expect-error Each output channel needs three weights and a bias.
export const incomplete: ColorMatrix = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

// Internal implementations are deliberately not package entry points.
// @ts-expect-error Internal implementation files are not public subpaths.
import type { CanvasRuntime as ReactInternalRuntime } from "@underglass/react/dist/library/react.js";
// @ts-expect-error Internal implementation files are not public subpaths.
import type { SurfaceRendererOptions } from "@underglass/core/dist/library/renderer.js";
// `@underglass/react` re-exports the core controller type rather than declaring its own.
export const sameController = (controller: CanvasController): CoreController => controller;
// Every compiled style value is a string a framework can bind directly.
export const styleValues: (string | undefined)[] = Object.values(compileStyle({ width: 1 }) satisfies CompiledStyle);
// Naming each exported type in a tuple makes the compiler fail if any of them stops being exported.
export type PublicTypes = [
  AdmissionPolicy, AdmissionReasonCode, EnableOptions, MountCanvasOptions, CanvasController, RuntimeOptions, CanvasState, CanvasAdmissionState, CanvasLayerState, CanvasDiagnostics, CanvasStatus, LocalApplicationModule, LayerDefinition,
  SurfaceProps, BoxProps, PresenceProps, Transform, Affine, Point, Layout, Appearance,
  EnrollmentOptions, EnrollmentErrorCode, AnimationPlayback, CSSAnimationSource, Ripple,
  ApplicationEffect, ParameterRange, EffectDescriptor, EffectTime, EffectHandle, EffectResult,
  MotionKeyframe, MotionTiming, MotionDescriptor, MotionHandle, TransitionHandle, TransitionResult, CoordinatedMotion, CompiledProgramSet, ShaderProgram, ShaderBinding,
  WorkerMountOptions, WorkerSurfaceProps, WorkerProgram, WorkerAnimation, WorkerStats,
];
// Referenced values keep the runtime exports of every public entry point imported.
export const publicFunctions = [mountApplicationModule, defineEffect, workerCompositorProgram,
  mountWorkerCanvasApp, WorkerSurface, startWorkerCompositor, CanvasRuntime, createCanvasHosts, coreWorkerProgram];
export const frameworkNeutralWorker = [coreWorker.WorkerCanvasController, coreThread.startWorkerCompositor];
// The prebuilt programs are typed by core itself, not by its rendering engine.
export const programs = (set: CompiledProgramSet, worker: WorkerProgram): readonly ShaderProgram[] => [...set.programs, worker.shader];
// `AdmissionPolicy` accepts only the documented value; `"automatic"` was removed in 0.8.0.
export const explicit: AdmissionPolicy = "explicit";
// @ts-expect-error Removed in 0.8.0.
export const automatic: AdmissionPolicy = "automatic";
// @ts-expect-error The always-false `admission.pending` was removed in 0.8.0.
export const removedPending = (controller: CanvasController) => controller.state().admission.pending;
// @ts-expect-error Automatic admission is a closed, explicit policy.
export const invalidPolicy: AdmissionPolicy = "always";
// `state()` has a named type: the documented fields, and the diagnostics it extends.
export const snapshot = (controller: CanvasController): CanvasState => controller.state();
export const enabled = async (controller: CanvasController): Promise<CanvasState> => controller.enable();
export const modes = (state: CanvasState): ["dom" | "admitting" | "gpu" | "disposed", string, boolean] => [state.mode, state.admission.intent, state.initializing];
export const placed = (state: CanvasState): (CanvasLayerState & { origin?: unknown })[] => state.layers;
export const captures = (state: CanvasDiagnostics): number => state.metrics.captures;
// @ts-expect-error The documented fields are typed, not `any`.
export const notANumber = (state: CanvasState): number => state.mode;
// `enable` waits for the stage with `whenVisible`, and the admission state carries the coded reason and the wait (#335).
export const enableWhenVisible = (controller: CanvasController) => controller.enable({ whenVisible: true } satisfies EnableOptions);
export const offscreenCode = (controller: CanvasController): AdmissionReasonCode | undefined => controller.state().admission.reasonCode;
export const stageWait = (controller: CanvasController): "visible" | undefined => controller.state().admission.waiting;
// @ts-expect-error `whenVisible` is a boolean.
export const invalidEnable = (controller: CanvasController) => controller.enable({ whenVisible: "yes" });
