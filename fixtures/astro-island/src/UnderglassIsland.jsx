// The Astro island: a React component that starts Underglass in a frame the page rendered outside it. It never
// renders the frame itself, so the Underglass root is not inside the island's React root.
import { useEffect, useState } from "react";
import { createCanvasHosts, mountCanvasApp } from "@underglass/react";
import { Profile } from "./Profile.jsx";

export default function UnderglassIsland({ frame }) {
  const [controller, setController] = useState(null);
  const [mode, setMode] = useState("dom");
  useEffect(() => {
    const hosts = createCanvasHosts(document.getElementById(frame));
    const gpu = mountCanvasApp({ ...hosts, onStatusChange: status => setMode(status.mode) }, <Profile />);
    setController(gpu);
    // For the browser test only (`tests/browser/astro-island.test.mjs`); an application does not need it.
    window.astroIsland = gpu;
    return () => {
      // An island can unmount (for example on a page swap): dispose the runtime and take the hosts out of the
      // frame, so a later mount finds it empty again.
      gpu.dispose();
      hosts.remove();
      delete window.astroIsland;
    };
  }, [frame]);
  return (
    <p>
      <button id="enable-gpu" type="button" disabled={!controller} onClick={() => controller.enable()}>Enable GPU</button>
      {" "}Mode: <output id="mode">{mode}</output>
    </p>
  );
}
