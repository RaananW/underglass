// The Underglass application: ordinary React with one GPU layer. It runs in the root `mountCanvasApp` owns,
// not in the Astro island's root.
import { useState } from "react";
import { Surface, useGPUHost } from "@underglass/react";

export function Profile() {
  const gpu = useGPUHost();
  const [name, setName] = useState("Ada");
  const [saved, setSaved] = useState(0);
  return (
    <Surface id="profile" origin="center"
      layout={{ x: 40, y: 40, width: 280, height: 210, padding: 16, direction: "column", gap: 8 }}
      appearance={{ background: "white", color: "#1d1b26", radius: 16 }}>
      <label htmlFor="name">Name</label>
      <input id="name" value={name} onChange={event => setName(event.target.value)} />
      <button id="save" type="button" onClick={() => setSaved(count => count + 1)}>Save</button>
      <button id="wiggle" type="button" onClick={() => gpu.transition("profile", {
        keyframes: [{ offset: 0 }, { offset: 0.5, rotation: 8, scaleX: 1.05, scaleY: 1.05 }, { offset: 1 }],
        timing: { duration: 600 },
      })}>Wiggle</button>
      <output id="saved">Saved {saved} times as {name}</output>
    </Surface>
  );
}
