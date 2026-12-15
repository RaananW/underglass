/**
 * Effect transitions: a layer leaving or arriving through an effect chain. A `TransitionEffect` (from
 * `defineTransitionEffect`) names the chain's operations and gives their parameters for a progress of 0 (the layer
 * untouched) to 1 (nothing left of it); `controller.effectTransition` runs one over time on a layer, with the layer's
 * content inert meanwhile, and `controller.effectHandover` runs two on one clock: one layer out, another in. This
 * module holds the public types, the definition's validation and the pure parts of a run (the chain at a progress,
 * the timing); the runtime owns the frames. The built-in definitions are in `transitions-pack.ts`.
 */
import { validateEffects, type ApplicationEffect, type EffectDescriptor } from "./effects.js";
import { easing } from "./timeline.js";

/**
 * One operation of a transition effect's chain: a built-in effect, or a custom one from `defineEffect`. `playing`
 * runs the operation's own clock (`seconds`) while the transition runs, for an effect that moves by itself (a ripple).
 */
export type TransitionOperation =
  | { readonly kind: "ripple" | "chromatic" | "dissolve"; readonly playing?: boolean }
  | { readonly kind: "custom"; readonly definition: ApplicationEffect; readonly playing?: boolean };
/**
 * An effect chain that takes a layer away: 1..3 operations, in the order an effect chain takes them (sampling effects
 * before colour effects), and their parameters for a progress in 0..1. At 0 the chain must leave the layer exactly as
 * it is, and at 1 draw nothing of it. Create one with `defineTransitionEffect`.
 */
export interface TransitionEffect {
  /** 1..48 characters of lowercase letters, digits and hyphens, starting with a letter. */
  readonly name: string;
  readonly operations: readonly TransitionOperation[];
  /** One parameter set per operation, in order, for `progress` in 0..1. Called every frame of a transition. */
  parameters(progress: number): readonly Record<string, number>[];
}
/** Timing of `controller.effectTransition`. Times are milliseconds; `duration` plus `delay` is at most 60000. */
export interface EffectTransitionOptions {
  duration: number;
  /** Time before the effect moves; an arriving layer is not drawn meanwhile. */
  delay?: number;
  /** `linear` (the default), a named CSS easing or `cubic-bezier(...)`. The progress stays within 0..1. */
  easing?: string;
  /**
   * `out` (the default) takes the layer away: afterwards it stays gone, and its content inert, until the layer is
   * removed, another effect or transition takes it, or the handle is cancelled. `in` brings the layer in and ends
   * with the layer as it is, interactive.
   */
  direction?: "out" | "in";
}
/**
 * The effect of `controller.effectHandover`: one for both layers, or one for the layer that leaves (`out`) and one
 * for the layer that arrives (`in`).
 */
export type HandoverEffect = TransitionEffect | { readonly out: TransitionEffect; readonly in: TransitionEffect };
/**
 * Timing of `controller.effectHandover`. Times are milliseconds; `duration` plus `delay` plus the size of `offset` is
 * at most 60000.
 */
export interface EffectHandoverOptions {
  /** How long each of the two layers takes. */
  duration: number;
  /** Time before either layer moves; the arriving layer is not drawn meanwhile. */
  delay?: number;
  /** `linear` (the default), a named CSS easing or `cubic-bezier(...)`, for both layers. */
  easing?: string;
  /**
   * How long after the leaving layer starts the arriving one does. 0 (the default) moves both together; `duration`
   * brings the one in when the other has gone; in between they overlap. Negative starts the arriving layer first.
   */
  offset?: number;
}
/** An effect transition as an enter or exit of `Presence`: the effect and its timing. `Presence` sets the direction. */
export interface EffectMotion extends Omit<EffectTransitionOptions, "direction"> {
  effect: TransitionEffect;
}

const INERT = { bounds: "layer", interaction: "inert", media: "identity", fallback: "static" } as const;
// Definitions returned by `defineTransitionEffect`: only a validated, frozen one is run.
const transitionEffects = new WeakSet<TransitionEffect>();
const clamp = (value: number) => Math.min(1, Math.max(0, value));

/**
 * The validated effect chain of `effect` at `progress`, with the `inert` interaction of a transition. Throws when the
 * parameters do not match the operations or leave their ranges.
 */
export function transitionChain(effect: TransitionEffect, progress: number): EffectDescriptor[] {
  const parameters = effect.parameters(progress);
  if (!Array.isArray(parameters) || parameters.length !== effect.operations.length) throw new Error(`Transition effect ${effect.name} requires one parameter set per operation`);
  return validateEffects(effect.operations.map((operation, index) => ({
    kind: operation.kind, ...(operation.kind === "custom" ? { definition: operation.definition } : {}),
    parameters: parameters[index], time: { seconds: 0, playing: operation.playing ?? false }, ...INERT,
  }) as EffectDescriptor));
}
/**
 * The chain a transition holds where its own cannot be installed (a custom effect without WebGPU, where nothing is
 * drawn anyway): an identity that keeps the layer's content inert, so a transition behaves the same there.
 */
export function transitionPlaceholder(): EffectDescriptor[] {
  return [{ kind: "dissolve", parameters: { amount: 0, speed: 0 }, time: { seconds: 0 }, ...INERT }];
}
/**
 * Validates and freezes a transition effect: a name, 1..3 operations, and a `parameters` function whose chains at
 * progress 0, 0.5 and 1 are valid effect chains (operation order, parameter names and ranges). It cannot check what
 * the shaders draw: the chain must be an identity at 0 and draw nothing at 1.
 */
export function defineTransitionEffect(definition: TransitionEffect): TransitionEffect {
  if (!definition || !/^[a-z][a-z0-9-]{0,47}$/.test(definition.name) || !Array.isArray(definition.operations)
    || definition.operations.length < 1 || definition.operations.length > 3 || typeof definition.parameters !== "function") {
    throw new Error("Transition effect requires a name, 1..3 operations and a parameters function");
  }
  for (const operation of definition.operations) {
    if (!operation || !["ripple", "chromatic", "dissolve", "custom"].includes(operation.kind)
      || (operation.playing !== undefined && typeof operation.playing !== "boolean")) throw new Error("Transition effect operations require a kind and a boolean playing");
  }
  const parameters = definition.parameters;
  const result: TransitionEffect = Object.freeze({
    name: definition.name,
    operations: Object.freeze(definition.operations.map(operation => Object.freeze({ ...operation }))),
    parameters: (progress: number) => parameters(progress),
  });
  for (const progress of [0, 0.5, 1]) transitionChain(result, progress);
  transitionEffects.add(result);
  return result;
}
/**
 * Validates the arguments of an effect transition and returns its timing: `progress(from, elapsed)` is the effect's
 * progress `elapsed` ms after the start for a run that began at progress `from`, and `ended(elapsed)` whether it has
 * reached `target` (0 for `in`, 1 for `out`).
 */
export function transitionTiming(effect: TransitionEffect, options: EffectTransitionOptions) {
  if (!transitionEffects.has(effect)) throw new Error("Effect transitions require an effect from defineTransitionEffect");
  if (!options || Object.keys(options).some(key => !["duration", "delay", "easing", "direction"].includes(key))) throw new Error("Unsupported effect transition option");
  const { duration, delay = 0, direction = "out" } = options;
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(delay) || delay < 0 || duration + delay > 60000
    || (direction !== "out" && direction !== "in")) throw new Error("Effect transitions require a duration above 0, at most 60000ms including delay, and direction in or out");
  const curve = easing(options.easing ?? "linear");
  const target = direction === "in" ? 0 : 1;
  return {
    duration, delay, direction, target,
    progress: (from: number, elapsed: number) => from + (target - from) * clamp(curve.at(clamp((elapsed - delay) / duration))),
    ended: (elapsed: number) => elapsed - delay >= duration,
  };
}
/** The timing of one run of an effect transition, from `transitionTiming`. */
export type TransitionTiming = ReturnType<typeof transitionTiming>;
/**
 * Validates the arguments of an effect handover and returns the effect and timing of its two runs, which share one
 * clock: the layer that leaves (`out`) and the one that arrives (`in`), the later of them delayed by `offset`.
 */
export function handoverTimings(effect: HandoverEffect, options: EffectHandoverOptions) {
  const single = transitionEffects.has(effect as TransitionEffect);
  const pair = single ? { out: effect as TransitionEffect, in: effect as TransitionEffect } : effect as { out: TransitionEffect; in: TransitionEffect };
  if (!pair || (!single && Object.keys(pair).sort().join() !== "in,out") || !transitionEffects.has(pair.out) || !transitionEffects.has(pair.in)) {
    throw new Error("Effect handovers require an effect from defineTransitionEffect, or { out, in } of them");
  }
  if (!options || Object.keys(options).some(key => !["duration", "delay", "easing", "offset"].includes(key))) throw new Error("Unsupported effect handover option");
  const { duration, delay = 0, easing, offset = 0 } = options;
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(delay) || delay < 0 || !Number.isFinite(offset)
    || duration + delay + Math.abs(offset) > 60000) throw new Error("Effect handovers require a duration above 0 and a finite offset, at most 60000ms including delay and offset");
  return {
    out: { effect: pair.out, timing: transitionTiming(pair.out, { duration, delay: delay + Math.max(0, -offset), easing, direction: "out" }) },
    in: { effect: pair.in, timing: transitionTiming(pair.in, { duration, delay: delay + Math.max(0, offset), easing, direction: "in" }) },
  };
}
