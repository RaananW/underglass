/**
 * Entry for `effect-transitions.html`: effect transitions on layers with real controls, under GPU. Four
 * `useSurfaceRef` layers are direct root children: `keep` (a native button that recolours its panel, the layer that
 * stays), `card` (a card with a counting button, which `controller.effectTransition` takes away and brings back),
 * `stage` (a `Presence` whose enter and exit are effect transitions) and `next` (a second card with a counting
 * button, which `controller.effectHandover` brings in while `card` goes out, or the other way round).
 * `window.transitionProbe` drives the page from `tests/browser/effect-transitions.test.mjs`. Query flags: `?strict`
 * (StrictMode), `?dom` (no automatic enable), `?stacked` (`next` lies exactly over `card`), `?late` (`next` is not
 * mounted until `mountNext(true)`).
 */
import { version, useState } from "react";
import { createRoot, flushSync } from "./react-root";
import {
  mountCanvasApp, Presence, useSurfaceRef, defineEffect, defineTransitionEffect,
  dissolveTransition, burnTransition, irisTransition, scanTransition, mosaicTransition, exposureTransition, blindsTransition, waterTransition,
  pixelateTransition, glitchTransition, genieTransition, foldTransition,
  type CanvasController, type EffectTransitionOptions, type TransitionEffect, type TransitionHandle, type TransitionResult,
} from "@underglass/react";
import "./effect-transitions.css";
import type { EffectHandoverOptions, HandoverEffect } from "@underglass/react";

const params = new URLSearchParams(location.search);
/** An application's own transition: the card slides out to the left, by a custom displacement. */
const slide = defineTransitionEffect({
  name: "probe-slide",
  operations: [{ kind: "custom", definition: defineEffect({
    name: "probe-slide", parameters: { amount: { min: 0, max: 1 } }, geometry: "displacement", bounds: "layer", capabilities: ["webgpu"],
    wgsl: "return local + vec2f(parameters.x * extent.x, 0.0);",
  }) }],
  parameters: progress => [{ amount: progress }],
});
const effects: Record<string, TransitionEffect> = {
  dissolve: dissolveTransition, burn: burnTransition, iris: irisTransition, scan: scanTransition, mosaic: mosaicTransition,
  exposure: exposureTransition, blinds: blindsTransition, water: waterTransition,
  pixelate: pixelateTransition, glitch: glitchTransition, genie: genieTransition, fold: foldTransition, slide,
};
// The stage's `Presence`: long enough for the test to look at the middle of an exit.
const stageEffect = effects[params.get("stage") ?? "burn"]!;
const stageDuration = Number(params.get("duration") ?? 1200);

type Mode = "sync" | "default";
/** The effect of a handover by name: one for both layers, or one each. */
type HandoverNames = string | { out: string; in: string };
const handoverEffect = (names: HandoverNames): HandoverEffect => typeof names === "string"
  ? effects[names] ?? ({ name: names } as TransitionEffect) : { out: effects[names.out]!, in: effects[names.in]! };
// Every result of `run` and `handover`, in the order they ended, and every `onComplete` of the stage's `Presence`.
const results: (TransitionResult & { effect: string; direction: string })[] = [];
const completions: TransitionResult[] = [];
let handle: TransitionHandle | undefined;
let controller!: CanvasController;
let setStagePresent!: (value: boolean) => void;
let setNextMounted!: (value: boolean) => void;
let setCardEmpty!: (value: boolean) => void;

function App() {
  const keep = useSurfaceRef<HTMLElement>({ id: "keep" });
  const card = useSurfaceRef<HTMLElement>({ id: "card" });
  const stage = useSurfaceRef<HTMLElement>({ id: "stage" });
  const [warm, setWarm] = useState(false);
  const next = useSurfaceRef<HTMLElement>({ id: "next" });
  const [clicks, setClicks] = useState(0);
  const [nextClicks, setNextClicks] = useState(0);
  const [stagePresent, setPresent] = useState(true);
  const [nextMounted, setMounted] = useState(!params.has("late"));
  const [cardEmpty, setEmpty] = useState(false);
  setStagePresent = setPresent;
  setNextMounted = setMounted;
  setCardEmpty = setEmpty;
  return <>
    <section ref={keep} id="keep" className="keep-panel" style={{ background: warm ? "rgb(220,120,20)" : "rgb(30,100,220)" }}>
      <strong>Stays mounted</strong>
      <div><button id="recolour" onClick={() => setWarm(value => !value)}>Recolour</button></div>
      <output id="recoloured">{warm ? "warm" : "cool"}</output>
    </section>
    <section ref={card} id="card" className="transition-layer">
      {!cardEmpty && <div className="transition-card" id="card-face">
        <strong>Card</strong>
        <div><button id="card-button" onClick={() => setClicks(value => value + 1)}>Count</button></div>
        <output id="card-clicks">{clicks}</output>
      </div>}
    </section>
    <section ref={stage} id="stage" className="transition-layer">
      <Presence id="stage" present={stagePresent} enter={{ effect: stageEffect, duration: stageDuration }} exit={{ effect: stageEffect, duration: stageDuration }}
        onComplete={result => { completions.push(result); }}>
        <div className="transition-card" id="stage-card"><strong>Stage</strong><input id="stage-input" aria-label="Stage value" defaultValue="stage" /></div>
      </Presence>
    </section>
    {nextMounted && <section ref={next} id="next" className={params.has("stacked") ? "transition-layer stacked" : "transition-layer"}>
      <div className="transition-card" id="next-face">
        <strong>Next</strong>
        <div><button id="next-button" onClick={() => setNextClicks(value => value + 1)}>Count</button></div>
        <output id="next-clicks">{nextClicks}</output>
      </div>
    </section>}
  </>;
}
controller = mountCanvasApp({
  outputCanvas: document.querySelector<HTMLCanvasElement>("#output")!,
  ordinaryHost: document.querySelector<HTMLElement>("#ordinary")!,
  overlayHost: document.querySelector<HTMLElement>("#overlay")!,
  createRoot, flushSync, strict: params.has("strict"),
  onStatus: message => { document.querySelector<HTMLElement>("#status")!.textContent = message; },
}, <App />);
function state() {
  return { ...controller.state(), reactVersion: version, results: results.map(entry => ({ ...entry })), completions: completions.map(entry => ({ ...entry })) };
}
window.transitionProbe = {
  state, names: Object.keys(effects), settle: () => controller.settle(), dispose: () => controller.dispose(),
  enable: () => controller.enable(), disable: () => controller.disable(),
  /** Starts an effect transition on the card; its result joins `state().results` when it ends. */
  run: (effect, options) => {
    const started = controller.effectTransition("card", effects[effect]!, options);
    handle = started;
    void started.finished.then(result => { results.push({ ...result, effect, direction: options.direction ?? "out" }); });
  },
  /** Starts a handover from one layer to another; its result joins `state().results` when both runs have ended. */
  handover: (from, to, effect, options) => {
    const started = controller.effectHandover(from, to, handoverEffect(effect), options);
    handle = started;
    void started.finished.then(result => { results.push({ ...result, effect: typeof effect === "string" ? effect : `${effect.out}>${effect.in}`, direction: `${from}>${to}` }); });
  },
  /** What `effectHandover` throws for these arguments, or `undefined`. */
  refusedHandover: (from, to, effect, options) => {
    try { controller.effectHandover(from, to, handoverEffect(effect), options).cancel(); return undefined; }
    catch (error) { return String(error); }
  },
  cancel: () => handle?.cancel(),
  /**
   * Takes the card's content out of its layer, which stays, and cancels the handle of the last `run` in the same task:
   * before the removal ("cancel-first") or after it. `fillCard` puts the content back.
   */
  emptyCard: order => {
    if (order === "cancel-first") handle?.cancel();
    flushSync(() => setCardEmpty(true));
    if (order !== "cancel-first") handle?.cancel();
  },
  fillCard: () => flushSync(() => setCardEmpty(false)),
  /** What `effectTransition` throws for these arguments, or `undefined`. */
  refused: (id, effect, options) => {
    try { controller.effectTransition(id, effects[effect] ?? ({ name: effect } as TransitionEffect), options).cancel(); return undefined; }
    catch (error) { return String(error); }
  },
  /** Replaces the card's chain with a plain effect chain, as an application could while a transition runs. */
  replace: () => {
    controller.setEffects("card", [{ kind: "dissolve", parameters: { amount: 0, speed: 0 }, time: { seconds: 0 },
      bounds: "layer", interaction: "inert", media: "identity", fallback: "static" }]).cancel();
  },
  /** Mounts or removes the `next` layer in this task, as an application does with the page it hands over to or from. */
  mountNext: value => flushSync(() => setNextMounted(value)),
  showStage: (value, mode) => { if (mode === "sync") flushSync(() => setStagePresent(value)); else setStagePresent(value); },
};
if (!params.has("dom")) void controller.enable().catch(error => { document.querySelector("#status")!.textContent = String(error); console.error(error); });
declare global {
  interface Window { transitionProbe: {
    state: typeof state; names: string[]; settle(): Promise<void>; dispose(): ReturnType<CanvasController["dispose"]>;
    enable(): ReturnType<CanvasController["enable"]>; disable(): ReturnType<CanvasController["disable"]>;
    run(effect: string, options: EffectTransitionOptions): void; cancel(): void;
    emptyCard(order: "cancel-first" | "removal-first"): void; fillCard(): void;
    refused(id: string, effect: string, options: EffectTransitionOptions): string | undefined;
    handover(from: string, to: string, effect: HandoverNames, options: EffectHandoverOptions): void;
    refusedHandover(from: string, to: string, effect: HandoverNames, options: EffectHandoverOptions): string | undefined;
    replace(): void; mountNext(value: boolean): void; showStage(value: boolean, mode: Mode): void;
  } }
}
