import { useState } from "react";
import { createCanvasHosts, mountCanvasApp, Surface, useGPUHost } from "@underglass/react";

function Profile() {
  const gpu = useGPUHost();
  const [name, setName] = useState("Ada");
  return (
    <Surface id="profile" origin="center" className="profile"
      layout={{ x: 20, y: 30, width: 280, height: 160, padding: 16, direction: "column", gap: 8 }}
      appearance={{ background: "white", color: "#1d1b26", radius: 16 }}>
      <label htmlFor="name">Name</label>
      <input id="name" value={name} onChange={event => setName(event.target.value)} />
      <output>Hello, {name}!</output>
      <button onClick={() => gpu.transition("profile", {
        keyframes: [{ offset: 0 }, { offset: 0.5, rotation: 8, scaleX: 1.05, scaleY: 1.05 }, { offset: 1 }],
        timing: { duration: 600 },
      })}>Wiggle</button>
    </Surface>
  );
}

const hosts = createCanvasHosts(document.getElementById("profile-stage")!);
const controller = mountCanvasApp({
  ...hosts,
  onStatusChange: ({ mode, reason }) => {
    const status = document.getElementById("profile-mode")!;
    status.textContent = mode === "gpu" ? "WebGPU" : mode === "admitting" ? "Checking GPU support..." : "Ordinary DOM";
    status.title = reason;
  },
}, <Profile />);

void controller.enable({ whenVisible: true });
