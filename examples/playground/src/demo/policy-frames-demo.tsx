/**
 * Entry for `policy-frames.html`: the fixture of `tests/browser/policy-frames.test.mjs`, which counts the runtime's
 * policy passes and owned-animation source checks per frame (`state().metrics.policyPasses`, `ownershipChecks`).
 * `?owned=N` (0..3, default 3) red layers `owned-0..` on the top row carry a typed motion each (x 0 -> 60 px, 1000 ms,
 * alternating), owned before admission and paused until a test plays it; four blue layers `free-0..3` on the bottom row
 * are free for `transition`/`transitionGroup` (`?clip` makes them clip their overflow) and take a React-driven `x` shift (`policyProbe.shift`, one commit for all four). Every layer holds a native button that counts its clicks. Layer `i` of a
 * row starts at x = 20 + 200 i (y 20 or 220) and is 110 x 110. `window.policyProbe` drives the page.
 */
import { useState } from "react";
import { createRoot, flushSync } from "./react-root";
import { defineEffect, mountCanvasApp, Surface, type MotionHandle } from "@underglass/react";

const params = new URLSearchParams(location.search);
const owned = Number(params.get("owned") ?? 3);
if (![0, 1, 2, 3].includes(owned)) throw new Error("Invalid owned layer count");
// `?clip`: the free layers clip their own overflow, so a tilt is a policy violation (a tilted clip has no exact hits).
const clip = params.has("clip");

// One layer: a solid square with a click counter in its top-left corner.
function Layer({ id, x, y, background, shift = 0 }: { id: string; x: number; y: number; background: string; shift?: number }) {
  const [clicks, setClicks] = useState(0);
  return <Surface id={id} layout={{ x, y, width: 110, height: 110, padding: 8, ...(clip && id.startsWith("free-") ? { overflow: "hidden" as const } : {}) }}
    transform={shift ? { x: shift } : {}} appearance={{ background, color: "black", fontSize: 12 }}>
    <button id={`${id}-button`} onClick={() => setClicks(value => value + 1)}>{id} {clicks}</button>
  </Surface>;
}
// Set by `App`: commits a new `x` shift of the four free layers in one React commit.
let setShift: (value: number) => void = () => {};
// Set by `App`: mounts or removes the red decorative layer `extra` (top row, at x `?extra=`, 20 by default).
let setExtra: (value: boolean) => void = () => {};
function App() {
  const [shift, set] = useState(0);
  setShift = set;
  const [extra, change] = useState(false);
  setExtra = change;
  return <>
    {extra && <Surface id="extra" decorative inert aria-hidden="true" layout={{ x: Number(params.get("extra") ?? 20), y: 20, width: 110, height: 110 }} appearance={{ background: "rgb(240,30,60)" }} />}
    {Array.from({ length: owned }, (_, index) => <Layer key={`owned-${index}`} id={`owned-${index}`} x={20 + index * 200} y={20} background="rgb(240,30,60)" />)}
    {Array.from({ length: 4 }, (_, index) => <Layer key={`free-${index}`} id={`free-${index}`} x={20 + index * 200} y={220} background="rgb(30,100,220)" shift={shift} />)}
  </>;
}
const controller = mountCanvasApp({
  outputCanvas: document.querySelector<HTMLCanvasElement>("#output")!,
  ordinaryHost: document.getElementById("ordinary")!, createRoot, flushSync,
  budgets: { layers: 8, pixels: 2_000_000 },
  onMeasure: sample => window.policySample?.(sample.kind),
  onStatus: message => { document.getElementById("status")!.textContent = message.startsWith("{") ? JSON.parse(message).mode : message; },
}, <App />);
const motions: MotionHandle[] = [];
for (let index = 0; index < owned; index++) {
  const motion = controller.createMotion(`owned-${index}`, {
    keyframes: [{ offset: 0, x: 0 }, { offset: 1, x: 60 }],
    timing: { duration: 1000, iterations: 20, direction: "alternate", easing: "linear" },
  });
  motion.own();
  motions.push(motion);
}
const admitted = await controller.enable();
if (admitted.mode !== "gpu") throw new Error(`Admission failed: ${admitted.reason}`);
await controller.settle();
window.policyProbe = { controller, motions, define: defineEffect, state: () => controller.state(), settle: () => controller.settle(), dispose: () => controller.dispose(),
  shift: (value: number) => flushSync(() => setShift(value)), extra: (value: boolean) => flushSync(() => setExtra(value)) };
declare global { interface Window {
  /** Called with the kind of every timing sample core reports, in the task that reports it. */
  policySample?: (kind: string) => void;
  policyProbe: {
  controller: typeof controller; motions: MotionHandle[]; define: typeof defineEffect;
  state(): ReturnType<typeof controller.state>; settle(): Promise<void>; dispose(): ReturnType<typeof controller.dispose>;
  /** Commits a React `x` shift (CSS px) of the four free layers in one synchronous commit. */
  shift(value: number): void;
  /** Mounts or removes the red decorative layer `extra` in one synchronous commit (use it with `?owned=0`). */
  extra(value: boolean): void;
} } }
