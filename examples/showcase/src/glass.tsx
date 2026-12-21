import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { defineEffect, Surface } from "@underglass/react";
import { policy, residentChain, useScene, useSceneArt } from "./scene";
import { useReducedMotion } from "./shared";
import "./glass.css";

const width = 316, height = 208, radius = 24;
const skies = [
  { name: "Dusk", top: "#33265e", middle: "#eb6573", horizon: "#ffcd78", water: "#663f80" },
  { name: "Glacier", top: "#103986", middle: "#22afc1", horizon: "#e9ffdc", water: "#016894" },
  { name: "Lilac", top: "#35117b", middle: "#aa72ed", horizon: "#ffbae3", water: "#783baa" },
];

// The two pairs of uniforms are the same top-left corners as the Surface transforms.
const coordinate = { min: 0, max: 8192 };
const refract = defineEffect({
  name: "glass-edge", geometry: "displacement", bounds: "layer", capabilities: ["webgpu"],
  parameters: { skyX: coordinate, skyY: coordinate, noteX: coordinate, noteY: coordinate },
  wgsl: `
    let halfSize = vec2f(min(${width}.0, extent.x - 32.0), ${height}.0) * 0.5;
    var sampleAt = local;
    for (var i = 0; i < 2; i++) {
      let p = local - select(parameters.xy, parameters.zw, i == 1) - halfSize;
      let q = abs(p) - halfSize + ${radius}.0;
      let inside = ${radius}.0 - length(max(q, vec2f(0.0))) - min(max(q.x, q.y), 0.0);
      let rim = smoothstep(0.0, 5.0, inside) * (1.0 - smoothstep(5.0, 29.0, inside));
      sampleAt -= sign(p) * max(q + 6.0, vec2f(0.0)) * rim + p * smoothstep(0.0, 18.0, inside) * 0.06;
    }
    return sampleAt;`,
});
const reflection = defineEffect({
  name: "glass-reflection", geometry: "color", bounds: "layer", capabilities: ["webgpu"],
  parameters: { x: coordinate, y: coordinate },
  wgsl: `
    let delta = local - parameters.xy;
    let glow = exp(-dot(delta, delta) / 26000.0);
    let line = abs(delta.x + delta.y * 0.6);
    let shine = glow * (0.21 + 0.32 * exp(-line * line / 800.0));
    return vec4f(mix(color.rgb, vec3f(1.0, 0.95, 0.88), shine), color.a);`,
});

function Wallpaper({ sky, sun }: { sky: typeof skies[number]; sun: number }) {
  return <svg viewBox="0 0 1100 640" width="100%" height="100%" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id="sky" x2="0" y2="1">
        <stop stopColor={sky.top} /><stop offset=".48" stopColor={sky.middle} /><stop offset="1" stopColor={sky.horizon} />
      </linearGradient>
      <linearGradient id="lake" x2="0" y2="1">
        <stop stopColor={sky.horizon} /><stop offset=".35" stopColor={sky.water} /><stop offset="1" stopColor="#101634" />
      </linearGradient>
      <pattern id="waves" width="56" height="12" patternUnits="userSpaceOnUse">
        <path d="M0 0h56 M6 7h22 M40 7h6" stroke="white" opacity=".24" />
      </pattern>
    </defs>
    <rect width="1100" height="400" fill="url(#sky)" />
    <circle cx="550" cy={sun} r="93" fill="#fff5c3" />
    <circle cx="550" cy={sun} r="140" fill="none" stroke="#fff7de" opacity=".55" />
    <path fill={sky.water} d="M0 310 147 112 281 244 365 216 507 330 646 243 714 265 887 108 1100 226V410H0Z" />
    <path fill="#312749" d="M0 154 120 263 206 217 340 335 399 301 549 376 700 306 748 327 958 180 1100 318V410H0Z" />
    <path fill="#141930" d="M0 245 204 336 253 325 510 398H660L850 311 891 314 1100 180V405H0Z" />
    <rect y="400" width="1100" height="240" fill="url(#lake)" />
    <path fill="#fff1bb" opacity=".6" d="M507 400H593L640 640H460Z" />
    <rect y="400" width="1100" height="240" fill="url(#waves)" />
    <path fill="#11152b" d="M0 450 360 560 295 578 460 640H0ZM1100 501 740 624 803 640H1100Z" />
  </svg>;
}

type WindowId = "display" | "notes";
type Point = { x: number; y: number };

export function LiquidGlass() {
  const scene = useScene();
  const reduced = useReducedMotion();
  const reset = useRef<HTMLButtonElement>(null);
  const [sky, setSky] = useState(skies[0]);
  const [sun, setSun] = useState(216);
  const [note, setNote] = useState("Last light on the lake.\nStay until the stars come out.");
  const [stageWidth, resize] = useState(0);
  const [positions, place] = useState<Partial<Record<WindowId, Point>>>({});
  const drag = useRef<{ id: WindowId; pointer: number; offset: Point } | null>(null);
  const [light, illuminate] = useState({ x: 550, y: 170 });
  const narrow = stageWidth < 720;
  const size = Math.min(width, stageWidth - 32);
  const display = positions.display ?? { x: narrow ? 16 : Math.round(stageWidth * 0.09), y: narrow ? 74 : 134 };
  const notes = positions.notes ?? { x: stageWidth - size - (narrow ? 16 : Math.round(stageWidth * 0.09)), y: narrow ? 340 : 290 };
  useSceneArt(() => ({ className: "glass-wall", layout: {}, content: <Wallpaper sky={sky} sun={sun} /> }), [sky, sun]);
  useLayoutEffect(() => {
    const stage = reset.current!.closest<HTMLElement>(".stage")!;
    function measure() { resize(stage.clientWidth); place({}); }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    function move(event: globalThis.PointerEvent) {
      if (reduced || event.pointerType === "touch") return;
      const box = stage.getBoundingClientRect();
      illuminate({ x: Math.max(0, event.clientX - box.left), y: Math.max(0, event.clientY - box.top) });
    }
    stage.addEventListener("pointermove", move);
    return () => { observer.disconnect(); stage.removeEventListener("pointermove", move); };
  }, [reduced]);
  useLayoutEffect(() => {
    if (!stageWidth) return;
    scene.setChain([
      { kind: "custom", definition: refract, parameters: { skyX: display.x, skyY: display.y, noteX: notes.x, noteY: notes.y }, time: { seconds: 0 }, ...policy },
      { kind: "custom", definition: reflection, parameters: light, time: { seconds: 0 }, ...policy },
    ]);
  }, [scene, stageWidth, display.x, display.y, notes.x, notes.y, light]);
  useEffect(() => () => { scene.setChain(residentChain()); }, [scene]);

  function pane(id: WindowId, title: string, position: Point, children: ReactNode) {
    const move = (x: number, y: number) => place(current => ({ ...current, [id]: {
      x: Math.max(8, Math.min(Math.round(x), stageWidth - size - 8)),
      y: Math.max(56, Math.min(Math.round(y), 640 - height - 52)),
    } }));
    function grab(event: PointerEvent<HTMLButtonElement>) {
      if (event.button !== 0 || drag.current) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { id, pointer: event.pointerId, offset: { x: event.clientX - position.x, y: event.clientY - position.y } };
    }
    return <Surface id={id} className="glass-pane" layout={{ width: size, height }} transform={position} aria-label={title}>
      <button className="glass-grip" aria-label={`Move ${title}`} title="Drag or use arrow keys" onPointerDown={grab}
        onLostPointerCapture={() => { drag.current = null; }}
        onPointerMove={event => {
          const held = drag.current;
          if (held?.id === id && held.pointer === event.pointerId) move(event.clientX - held.offset.x, event.clientY - held.offset.y);
        }} onKeyDown={event => {
          const { key } = event;
          if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(key)) return;
          event.preventDefault();
          move(position.x + (key === "ArrowRight" ? 12 : key === "ArrowLeft" ? -12 : 0),
            position.y + (key === "ArrowDown" ? 12 : key === "ArrowUp" ? -12 : 0));
        }}>{title}<span aria-hidden="true">⠿</span></button>
      {children}
    </Surface>;
  }

  return <>
    <Surface id="glass-menu" className="glass-menu">
      <strong>Alpine</strong><button ref={reset} onClick={() => place({})}>Reset windows</button>
    </Surface>
    {stageWidth > 0 && <>
      {pane("display", "Display", display, <>
        <div className="glass-skies">{skies.map(item => <button key={item.name} aria-pressed={sky === item} onClick={() => setSky(item)}>
          <i style={{ background: `linear-gradient(${item.top}, ${item.middle}, ${item.horizon})` }} />{item.name}</button>)}</div>
        <label>Sun height<input type="range" min="0" max="240" value={348 - sun} onChange={event => setSun(348 - event.target.valueAsNumber)} /></label>
      </>)}
      {pane("notes", "Field notes", notes, <>
        <textarea aria-label="Field note" placeholder="Write a note..." value={note} onChange={event => setNote(event.target.value)} />
        <small>{note.length} characters</small>
      </>)}
    </>}
    <Surface id="glass-hint" decorative className="glass-hint">Drag a title bar or use arrow keys</Surface>
  </>;
}
