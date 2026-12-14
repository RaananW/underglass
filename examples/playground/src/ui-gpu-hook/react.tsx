/**
 * Check page for React's `useStrataGpu` (`ui-gpu-hook-react.html`): a component that writes its `parts` option inline, as
 * applications do, around one Strata panel. `window.strataHookProbe` renders it again and hands out the hook's handle, for
 * `tests/browser/ui-gpu-hook.test.mjs`; `ui-gpu-hook-vue.html` mirrors it.
 */
import "@underglass/ui/css";
import { useState } from "react";
import { flushSync } from "react-dom";
import { mountCanvasApp, useGPUHost } from "@underglass/react";
import { Button, useStrataGpu } from "@underglass/ui/react";
import { hosts, inlineParts } from "./parts";

let renders = 0;
let render = () => {}, setScale = (_scale: number) => {};
let handle: ReturnType<typeof useStrataGpu>;

function App() {
  const [tick, setTick] = useState(0), [scale, changeScale] = useState(1), [count, setCount] = useState(0);
  renders++;
  render = () => flushSync(() => setTick(tick + 1));
  setScale = next => flushSync(() => changeScale(next));
  handle = useStrataGpu(useGPUHost(), { parts: inlineParts(scale) });
  return (
    <section className="ug-panel" id="hook-panel" data-strata-face="raised" data-strata-elevation="floating" aria-label="Hook" style={{ position: "absolute", left: 20, top: 20, width: 320 }}>
      <p>Render <output id="tick">{tick}</output></p>
      <Button id="count" onClick={() => setCount(value => value + 1)}>Count {count}</Button>
    </section>
  );
}

const controller = mountCanvasApp(hosts(), <App />);
window.strataHookProbe = { controller, handle: () => handle.current, render: () => render(), setScale: scale => setScale(scale), renders: () => renders };
void controller.enable().then(() => handle.current?.refresh());
