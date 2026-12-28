/**
 * Feedback (design language section 20): opt-in synthesised sound and haptics for Instrument controls, both off by
 * default. Decorative: nothing depends on it, every sound and pulse goes with a visible change of state, and it never
 * blocks, delays or changes the native event path (every listener is passive and only observes).
 * - **Where it is on:** `feedback.sound` and `feedback.haptics`, tokens set per application (`createStrataTheme({
 *   feedback: { sound: true } })`) or per scope (`StrataScope feedback`), resolved on the control itself; or, for the
 *   whole page, the `sound` and `haptics` options of `attachStrataFeedback`, which override the tokens when given.
 *   `muted: true` silences everything.
 * - **Sound:** four sounds, click (a push button), tick (a detent), thunk (a latch) and snap (a lever, rocker or
 *   paddle thrown), each synthesised from three parameters (`feedback.<sound>.pitch`, `.decay` and `.noise`: the
 *   premium set, in the tokens until characters land), with no audio assets. The `AudioContext` is created only on the
 *   visitor's first gesture (`pointerdown` or `keydown`) on a control whose sound is on, and resumed there, as
 *   browsers require; until then, and with sound off, no audio object exists at all. Each sound is panned towards its
 *   control's place across the viewport.
 * - **Haptics:** a short `navigator.vibrate` pulse where the device has one, only in answer to the visitor's own
 *   input on the control, and never under `prefers-reduced-motion: reduce`.
 * Controls call `strataFeedback(element, kind)`: the switch forms on every throw (`dom/switch.ts`), a detented Fader
 * with `tick` as each detent passes (`dom/fader.ts`), a detented Knob the same (`dom/knob.ts`), and a Lamp with `click`
 * as it is toggled or goes down (`dom/lamp.ts`), a detented JogWheel `tick` for each step (`dom/jog-wheel.ts`), and a PatchPoint `click` as it is
 * connected and `thunk` as it is disconnected (`dom/patch-point.ts`).
 */

import { acquireStrataDelegate, type StrataDelegateScope } from "./delegate.ts";

/** The four sounds of a character's sound set. */
export type StrataSoundKind = "click" | "tick" | "thunk" | "snap";
/** One sound's three parameters: its tone (Hz), its decay (the envelope's time constant, ms) and its noise (0–1). */
export interface StrataSound { pitch: number; decay: number; noise: number }

/** The premium sound set, the tokens' defaults (`feedback.<sound>.*`). */
export const strataSoundSet: Record<StrataSoundKind, StrataSound> = {
  click: { pitch: 2400, decay: 4, noise: 0.6 },
  tick: { pitch: 3200, decay: 2, noise: 0.3 },
  thunk: { pitch: 140, decay: 18, noise: 0.25 },
  snap: { pitch: 1800, decay: 6, noise: 0.75 },
};
/** The pulse per sound, ms. */
export const strataPulses: Record<StrataSoundKind, number> = { click: 8, tick: 5, thunk: 16, snap: 12 };

/** How long a sound lasts: five of its decay's time constants, in samples. */
export const strataSoundLength = (sound: StrataSound, sampleRate: number) => Math.max(1, Math.round((sampleRate * 5 * sound.decay) / 1000));

/**
 * One sound as samples (mono, −1 to 1, peak 0.8): a tone at `pitch` mixed with deterministic noise by `noise`, under
 * an exponential envelope of time constant `decay` that starts after a 0.3 ms attack and fades to exactly 0 over its
 * last tenth. Pure, so tests and an `AudioBuffer` see the same samples.
 */
export function synthesiseStrataSound(sound: StrataSound, sampleRate = 48000): Float32Array {
  const length = strataSoundLength(sound, sampleRate), samples = new Float32Array(length);
  const tau = Math.max(1e-4, sound.decay / 1000), attack = Math.max(1, Math.round(sampleRate * 0.0003)), fade = Math.max(1, Math.round(length / 10));
  const mix = Math.min(1, Math.max(0, sound.noise));
  let seed = 0x2545f491, peak = 0;
  for (let index = 0; index < length; index++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const time = index / sampleRate, noise = seed / 0x80000000 - 1;
    const tone = Math.sin(2 * Math.PI * sound.pitch * time);
    const envelope = Math.exp(-time / tau) * Math.min(1, index / attack) * Math.min(1, (length - 1 - index) / fade);
    samples[index] = ((1 - mix) * tone + mix * noise) * envelope;
    peak = Math.max(peak, Math.abs(samples[index]!));
  }
  if (peak > 0) for (let index = 0; index < length; index++) samples[index] = (samples[index]! / peak) * 0.8;
  return samples;
}

/** The page's feedback options; each overrides the tokens when given. */
export interface StrataFeedbackOptions {
  /** Sound everywhere on (`true`) or off (`false`); by default each control's `feedback.sound` token decides. */
  sound?: boolean;
  /** Haptics everywhere on or off; by default each control's `feedback.haptics` token decides. */
  haptics?: boolean;
  /** The application's mute: no sound and no pulse while true. */
  muted?: boolean;
  /** Loudness, 0–1 (0.5 by default). */
  volume?: number;
}
export interface StrataFeedbackHandle {
  /** Changes the options (merged with the current ones). */
  update(options: StrataFeedbackOptions): void;
  /** The audio context, once a gesture on a control with sound on has created it. */
  context(): AudioContext | undefined;
  /** Removes the options, closes the audio context and gives back the handle's hold on the gesture listeners (they go when no control needs them either); idempotent. */
  detach(): void;
}

interface FeedbackState { options: StrataFeedbackOptions; context?: AudioContext; buffers: Map<string, AudioBuffer>; gesture: WeakMap<Element, number> }
const states = new WeakMap<Document, FeedbackState>();

/** A control's resolved `feedback.<name>` token (on when it is 1). */
const token = (element: Element, name: string) => {
  try { return Number.parseFloat(getComputedStyle(element).getPropertyValue(`--strata-feedback-${name}`)) >= 0.5; } catch { return false; }
};
const soundOf = (element: Element, kind: StrataSoundKind): StrataSound => {
  const style = getComputedStyle(element), fallback = strataSoundSet[kind];
  const read = (key: keyof StrataSound) => { const value = Number.parseFloat(style.getPropertyValue(`--strata-feedback-${kind}-${key}`)); return Number.isFinite(value) ? value : fallback[key]; };
  return { pitch: read("pitch"), decay: read("decay"), noise: read("noise") };
};
const soundOn = (state: FeedbackState, element: Element) => !state.options.muted && (state.options.sound ?? token(element, "sound"));
const hapticsOn = (state: FeedbackState, element: Element) => !state.options.muted && (state.options.haptics ?? token(element, "haptics"))
  && !(typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);
/** The Instrument controls feedback belongs to (the switch forms, faders, knobs and lamps; a lamp's row, since a press on its label is a press on it). */
const controls = ".ug-switch[data-strata-form] .ug-switch__input, .ug-knob__input, .ug-fader__input, .ug-lamp, .ug-push, .ug-rotary__select, .ug-rotary__radio, .ug-jog-wheel__input, .ug-patch-point";
/** Those, and the Pad and the Keypad's keys (`dom/pad.ts`, `dom/keypad.ts`): a gesture on one is the visitor's own input, and its press plays `click`. */
const withPads = `${controls}, .ug-pad, .ug-keypad__key`;

/** The page's feedback state, created once per document. The gesture listeners that feed it are `listenForStrataFeedback`'s. */
function stateOf(doc: Document): FeedbackState {
  let state = states.get(doc);
  if (!state) states.set(doc, state = { options: {}, buffers: new Map(), gesture: new WeakMap() });
  return state;
}

/** Installs the gesture listeners of `doc` (one set per document, reference-counted by `listenForStrataFeedback`). */
function installFeedback(doc: Document, scope: StrataDelegateScope): void {
  const created = stateOf(doc);
  // The first gesture on a control with sound on creates the audio context (and every gesture resumes it), inside the
  // gesture, as browsers allow. A trusted gesture also marks the control as the visitor's own input, for haptics.
  const gesture = (event: Event): Element | undefined => {
    // A press on a latching form's label (a Checkbox's row) is a press on its key.
    const target = event.target as Element | null;
    const control = target?.closest?.(withPads) ?? target?.closest?.("label")?.querySelector?.(":scope > .ug-latch");
    if (!control || !event.isTrusted) return undefined;
    const at = event.timeStamp || performance.now();
    created.gesture.set(control, at);
    // An arrow key on a radio selects its neighbour: the keys of a bank or a segmented control share the visitor's gesture.
    const radio = control.matches(".ug-latch") ? control.querySelector<HTMLInputElement>(":scope > input[type=radio]") : null;
    if (radio?.name) for (const other of doc.querySelectorAll<HTMLInputElement>(".ug-latch > input[type=radio]")) if (other.name === radio.name && other.form === radio.form && other.parentElement) created.gesture.set(other.parentElement, at);
    // The same for a selector's radios: an arrow key moves the check, and the focus, to the next radio of the group.
    if (control.matches(".ug-rotary__radio")) { const name = (control as HTMLInputElement).name; if (name) for (const other of doc.querySelectorAll<HTMLInputElement>(".ug-rotary__radio")) if (other.name === name && other.form === (control as HTMLInputElement).form) created.gesture.set(other, at); }
    if (!soundOn(created, control)) return control;
    try {
      const Context = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
      if (!created.context && Context) created.context = new Context();
      if (created.context?.state === "suspended") void created.context.resume().catch(() => undefined);
    } catch { /* no audio: feedback stays silent */ }
    return control;
  };
  // A gesture lasts as long as its pointer is held: a slow drag passes detents, and a long press lets go, well over a second after the press.
  // So a move or the release of a pointer pressed on a control is the visitor's own input on it too; one held still renews nothing.
  const held = new Map<number, Element>();
  const holding = (event: PointerEvent) => {
    const control = held.get(event.pointerId);
    if (!control || !event.isTrusted) return;
    // A move with no button down: the page never saw the release, so the gesture is over.
    const over = event.type === "pointermove" && event.buttons === 0;
    if (!over) created.gesture.set(control, event.timeStamp || performance.now());
    if (over || event.type === "pointerup") held.delete(event.pointerId);
  };
  scope.listen(doc, "pointerdown", event => { const control = gesture(event); if (control) held.set(event.pointerId, control); else held.delete(event.pointerId); }, { capture: true, passive: true });
  scope.listen(doc, "pointermove", holding, { capture: true, passive: true });
  scope.listen(doc, "pointerup", holding, { capture: true, passive: true });
  scope.listen(doc, "pointercancel", event => { held.delete(event.pointerId); }, { capture: true, passive: true });
  scope.listen(doc, "keydown", gesture, { capture: true, passive: true });
  // With no control left to hear, the audio context the gestures created is not kept running.
  scope.onRelease(() => { void created.context?.close().catch(() => undefined); created.context = undefined; created.buffers.clear(); });
}

/**
 * Sets the page's feedback options (sound and haptics override the tokens when given; `muted` silences everything) and
 * makes sure the gesture listeners are in place. The switch forms' behaviour attaches the listeners itself, so this is
 * only needed to set options.
 */
export function attachStrataFeedback(options: StrataFeedbackOptions = {}, doc: Document = document): StrataFeedbackHandle {
  const release = listenForStrataFeedback(doc), state = stateOf(doc);
  state.options = { ...options };
  return {
    update: next => { state.options = { ...state.options, ...next }; },
    context: () => state.context,
    detach: () => { state.options = {}; void state.context?.close().catch(() => undefined); state.context = undefined; state.buffers.clear(); release(); },
  };
}

/**
 * Makes sure `doc` listens for the gestures that unlock audio: one set per document, reference-counted. Returns a disposer; the last one
 * for the document removes the listeners and closes the audio context they created.
 */
export function listenForStrataFeedback(doc: Document = document): () => void { return acquireStrataDelegate(doc, installFeedback); }

/**
 * Plays `kind` for `element` and pulses, where each is on for it: sound only once a gesture has created the audio
 * context, a pulse only within a second of the visitor's own gesture on the control (a press, a key, or a move or the release
 * of the pointer held on it). Never throws.
 */
export function strataFeedback(element: Element, kind: StrataSoundKind): void {
  try {
    const doc = element.ownerDocument, state = stateOf(doc);
    const control = element.closest(withPads) ?? element;
    const own = (performance.now() - (state.gesture.get(control) ?? -Infinity)) < 1000;
    if (own && hapticsOn(state, control)) (doc.defaultView?.navigator ?? navigator).vibrate?.(strataPulses[kind]);
    const context = state.context;
    if (!context || context.state === "closed" || !soundOn(state, control)) return;
    const sound = soundOf(control, kind), key = `${kind}:${sound.pitch}:${sound.decay}:${sound.noise}:${context.sampleRate}`;
    let buffer = state.buffers.get(key);
    if (!buffer) {
      const samples = synthesiseStrataSound(sound, context.sampleRate);
      buffer = context.createBuffer(1, samples.length, context.sampleRate);
      buffer.getChannelData(0).set(samples);
      state.buffers.set(key, buffer);
    }
    const source = context.createBufferSource(), gain = context.createGain(), pan = context.createStereoPanner();
    const box = control.getBoundingClientRect(), width = doc.defaultView?.innerWidth || 1;
    pan.pan.value = Math.max(-1, Math.min(1, ((box.left + box.width / 2) / width) * 2 - 1)) * 0.6;
    gain.gain.value = Math.min(1, Math.max(0, state.options.volume ?? 0.5));
    source.buffer = buffer;
    source.connect(gain).connect(pan).connect(context.destination);
    source.start();
  } catch { /* feedback is decorative: never let it break the control */ }
}
