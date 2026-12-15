/**
 * Example 11, "Transition effects": the twelve transition effects that ship in `@underglass/react`, run on one live card.
 * Three elements are layers (direct children of the Underglass root): a decorative wall, the card's slot and the controls.
 * The slot holds a `Presence` whose `enter` and `exit` are `{ effect, duration }`, so the picked effect takes the card away
 * and brings it back; the card is unmounted while it is gone, and its state lives here, so it returns with what was typed.
 * The slot keeps its size meanwhile, so nothing is laid out again. The controls are a layer of their own: they keep
 * working while the card carries an effect (a layer with an effect takes no input).
 *
 * In ordinary DOM, and without WebGPU, nothing of an effect is drawn: the card stays for the duration and then goes. With
 * reduced motion a transition completes at once. The stage is fluid (`fluidStage` in `catalog.ts`), so the example fits a
 * phone's width; it writes no shader of its own.
 */
import "@underglass/ui/css";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Presence, useGPUHost, useSurfaceRef,
  dissolveTransition, burnTransition, irisTransition, scanTransition, mosaicTransition, exposureTransition, blindsTransition, waterTransition,
  pixelateTransition, glitchTransition, genieTransition, foldTransition,
  type TransitionEffect, type TransitionResult,
} from "@underglass/react";
import { Button, Field, Panel, Slider, Switch, TextField, ToggleButton } from "@underglass/ui/react";
import { useReducedMotion } from "./shared";
import { useSceneArt } from "./scene";

/** The twelve built-in transition effects, in the order the guide lists them, each with what a visitor sees. */
const effects: readonly { id: string; label: string; effect: TransitionEffect; does: string }[] = [
  { id: "dissolve", label: "Dissolve", effect: dissolveTransition, does: "A noise mask eats the card." },
  { id: "burn", label: "Burn", effect: burnTransition, does: "It burns away along a noise front with a glowing rim." },
  { id: "iris", label: "Iris", effect: irisTransition, does: "An aperture opens from the centre, behind a shock wave." },
  { id: "scan", label: "Scan", effect: scanTransition, does: "A bar of light crosses it: a glass rod that magnifies what it passes." },
  { id: "mosaic", label: "Mosaic", effect: mosaicTransition, does: "Tiles turn edge on, one after the other, and are gone." },
  { id: "exposure", label: "Exposure", effect: exposureTransition, does: "Overexposed until nothing is left; the type burns out first." },
  { id: "blinds", label: "Blinds", effect: blindsTransition, does: "Slats slide out one after the other." },
  { id: "water", label: "Water", effect: waterTransition, does: "It goes under water: it ripples and its colours part." },
  { id: "pixelate", label: "Pixelate", effect: pixelateTransition, does: "It breaks into blocks that grow, then drop out." },
  { id: "glitch", label: "Glitch", effect: glitchTransition, does: "A broken signal: slices tear sideways and bands drop out." },
  { id: "genie", label: "Genie", effect: genieTransition, does: "Drawn into a funnel and poured through its bottom edge." },
  { id: "fold", label: "Fold", effect: foldTransition, does: "Four panels fold up on its top edge, shaded as they tilt." },
];
/** The layer the effects run on: the slot the card stands in. */
const CARD = "tx-card";
/** `here` and `gone` are rests; between them the card is `leaving` or `arriving` through an effect. */
type Phase = "here" | "leaving" | "gone" | "arriving";

/** The transition effects example: the card in its slot, and the panel that picks an effect and plays it. */
export function TransitionEffects() {
  const controller = useGPUHost();
  const reduced = useReducedMotion();
  // No art for this example: the shared art layer shrinks to one empty pixel, as in the Strata examples.
  useSceneArt(() => ({ layout: { x: 0, y: 0, width: 1, height: 1, overflow: "hidden" }, content: null }), []);
  const wall = useSurfaceRef<HTMLDivElement>({ id: "tx-wall", decorative: true });
  const slot = useSurfaceRef<HTMLElement>({ id: CARD });
  const controls = useSurfaceRef<HTMLElement>({ id: "tx-controls" });
  // The two parts that give the stage its height, kept beside their enrolment.
  const slotElement = useRef<HTMLElement | null>(null), controlsElement = useRef<HTMLElement | null>(null);
  const setSlot = useCallback((element: HTMLElement | null) => { slotElement.current = element; slot(element); }, [slot]);
  const setControls = useCallback((element: HTMLElement | null) => { controlsElement.current = element; controls(element); }, [controls]);

  const [picked, setPicked] = useState("burn");
  const [duration, setDuration] = useState(900);
  const [present, setPresent] = useState(true);
  const [phase, setPhase] = useState<Phase>("here");
  // The effect of the transition that runs or ran last, and how it ended (`onComplete`).
  const [ran, setRan] = useState("");
  const [ended, setEnded] = useState("");
  const [waiting, setWaiting] = useState(false);
  // The card's own state. It is kept here, above `Presence`, which unmounts the card while it is gone.
  const [note, setNote] = useState("Still a real input");
  const [presses, setPresses] = useState(0);
  const [pinned, setPinned] = useState(false);
  // Set by **Play out and back**: the exit's completion brings the card back after a pause.
  const returning = useRef(false);
  const later = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(later.current), []);

  // The stage is one canvas with GPU on and cannot take its height from the content, so the height is measured from the
  // two parts and written on the stage (the property `.stage-fluid` reads).
  useLayoutEffect(() => {
    const parts = [slotElement.current!, controlsElement.current!];
    let stage: HTMLElement | null = null;
    const measure = () => {
      stage ??= parts[0]!.closest<HTMLElement>(".stage");
      if (!stage) return;
      const inset = parseFloat(getComputedStyle(parts[0]!.parentElement!).paddingBottom) || 0;
      stage.style.setProperty("--ig-stage-height", `${Math.ceil(Math.max(...parts.map(part => part.offsetTop + part.offsetHeight)) + inset)}px`);
    };
    const observer = new ResizeObserver(measure);
    for (const part of parts) observer.observe(part);
    measure();
    return () => { observer.disconnect(); stage?.style.removeProperty("--ig-stage-height"); };
  }, []);

  const chosen = effects.find(entry => entry.id === picked)!;
  /**
   * Whether the runtime takes an effect now. It refuses one while GPU presentation starts or ends, and `Presence` starts
   * its transition in a layout effect, where a refusal would take the example down: so nothing is started meanwhile.
   */
  const ready = () => {
    const state = controller.state(), resources = state.resources;
    return !(state.initializing || state.transitioning || resources.pendingEngines || resources.probeReadbacks || (resources.pendingCleanups && state.mode !== "gpu"));
  };
  // Takes the card away or brings it back through the picked effect. `round`: an exit is followed by the enter.
  function run(next: boolean, round = false) {
    clearTimeout(later.current);
    if (!ready()) { setWaiting(true); return; }
    returning.current = round;
    setWaiting(false); setRan(chosen.label); setEnded("");
    setPresent(next); setPhase(next ? "arriving" : "leaving");
  }
  // `Presence` reports the newest transition only, so `present` here is the direction that ended.
  function completed(result: TransitionResult) {
    setPhase(present ? "here" : "gone");
    setEnded(`${result.status} · ${result.reason}`);
    if (present || !returning.current) return;
    returning.current = false;
    const back = (tries: number) => {
      later.current = setTimeout(() => {
        if (ready()) { setPresent(true); setPhase("arriving"); }
        else if (tries < 50) back(tries + 1);
      }, tries ? 100 : 260);
    };
    back(0);
  }
  const status = waiting ? "GPU presentation is starting. Try again in a moment."
    : phase === "leaving" ? `${ran}: leaving.`
    : phase === "arriving" ? `${ran}: arriving.`
    : phase === "gone" ? `Gone through ${ran} (${ended}). The card is unmounted.`
    : ended ? `Back through ${ran} (${ended}). It takes input again.` : "The card is on stage.";
  const motion = { effect: chosen.effect, duration };
  return <>
    <div ref={wall} className="tx-wall" data-strata-theme="dark" aria-hidden="true" inert style={{ pointerEvents: "none" }} />
    <section ref={setSlot} id={CARD} className="tx-slot" data-strata-theme="dark" aria-label="The card">
      <Presence id={CARD} present={present} enter={motion} exit={motion} onComplete={completed}>
        <Panel className="tx-card" title="A live card" titleLevel={3}>
          <div className="tx-band" aria-hidden="true"><span>Underglass</span><b>1.0</b></div>
          <Field label="Note" controlId="tx-note" help="Typed text comes back with the card.">
            <TextField value={note} maxLength={40} autoComplete="off" onChange={event => setNote(event.target.value)} />
          </Field>
          <p className="ug-cluster tx-row">
            <Button id="tx-press" onClick={() => setPresses(value => value + 1)}>Press</Button>
            <output id="tx-presses">Pressed {presses} {presses === 1 ? "time" : "times"}</output>
            <Switch id="tx-pin" checked={pinned} onChange={event => setPinned(event.target.checked)}>Pinned</Switch>
          </p>
        </Panel>
      </Presence>
    </section>
    <Panel ref={setControls} id="tx-controls" className="tx-controls" data-strata-theme="dark" title="Pick an effect" titleLevel={3}>
      <div className="tx-effects" role="group" aria-label="Transition effect">
        {effects.map(entry => <ToggleButton key={entry.id} id={`tx-effect-${entry.id}`} pressed={entry.id === picked} onPressedChange={() => setPicked(entry.id)}>{entry.label}</ToggleButton>)}
      </div>
      <p className="tx-does" id="tx-does">{chosen.does}</p>
      <p className="ug-cluster">
        <Button id="tx-play" variant="accent" aria-disabled={phase !== "here"} onClick={() => run(false, true)}>Play out and back</Button>
        <Button id="tx-toggle" onClick={() => run(!present)}>{present ? "Take away" : "Bring back"}</Button>
      </p>
      <output id="tx-status" className="tx-status" role="status" data-phase={phase}>{status}</output>
      <Field label="Duration" controlId="tx-duration" help={`${duration} ms each way.`}>
        <Slider min={300} max={2400} step={100} value={duration} onChange={event => setDuration(Number(event.target.value))} />
      </Field>
      <p className="tx-hint">{reduced ? "Reduced motion is on: a transition completes at once."
        : "The effects are drawn by the GPU. In ordinary DOM the card stays for the duration, then goes."}</p>
    </Panel>
  </>;
}
