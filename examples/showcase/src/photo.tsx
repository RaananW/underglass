import { useEffect, useRef, useState } from "react";
import { defineEffect, Surface } from "@underglass/react";
import { policy, residentChain, useScene, useSceneArt } from "./scene";
import lake from "./st-mary-lake.jpg";
import "./photo.css";

// Map luminance to a line from the shadow colour to the highlight colour, then add
// back a fraction of the original chroma. Endpoints outside 0..255 deepen contrast.
function look(name: string, dark: number[], light: number[], saturation: number) {
  const luma = [0.2126, 0.7152, 0.0722];
  const rows = dark.map((black, i) => [
    ...luma.map((weight, j) => weight * ((light[i] - black) / 255 - saturation) + (i === j ? saturation : 0)),
    black / 255,
  ]);
  return { name, rows };
}

const families = [
  { name: "Film", looks: [
    look("Amber", [23, 6, 17], [288, 251, 195], 1.1),
    look("Cinema", [-28, 8, 29], [299, 258, 213], 1.2),
    look("Faded", [44, 40, 51], [248, 233, 212], 0.74),
    look("Blush", [42, 9, 28], [283, 228, 231], 0.8),
    look("Chrome", [-36, -28, -18], [292, 285, 273], 1.65),
    look("Instant", [20, 31, 26], [270, 249, 216], 0.95),
  ] },
  { name: "Colour", looks: [
    look("Glacier", [3, 13, 45], [194, 260, 299], 1.15),
    look("Vivid", [-12, -10, -5], [263, 267, 269], 1.95),
    look("Jade", [0, 36, 33], [215, 279, 223], 0.85),
    look("Orchid", [34, 0, 76], [290, 226, 271], 1.35),
    look("Citrus", [34, 21, -29], [282, 272, 160], 1.6),
    look("Negative", [255, 255, 255], [0, 0, 0], -1),
  ] },
  { name: "Mono", looks: [
    look("Silver", [0, 0, 0], [255, 255, 255], 0),
    look("Noir", [-65, -65, -65], [313, 313, 313], 0),
    look("Pearl", [62, 62, 62], [267, 267, 267], 0),
    look("Sepia", [38, 20, 9], [289, 251, 189], 0),
    look("Selenium", [11, 14, 34], [232, 242, 280], 0),
    look("Plate", [250, 242, 222], [-20, 0, 29], 0),
  ] },
  { name: "Duo", looks: [
    look("Marine", [4, 16, 84], [61, 255, 240], 0),
    look("Ember", [36, 0, 38], [318, 120, 40], 0),
    look("Punch", [23, 10, 67], [306, 102, 186], 0),
    look("Acid", [10, 32, 40], [222, 302, 20], 0),
    look("Iris", [46, 8, 135], [255, 182, 242], 0),
    look("Clay", [103, 32, 20], [287, 245, 182], 0),
  ] },
];
const looks = families.flatMap(family => family.looks);
const neutral = { strength: 1, exposure: 0, contrast: 1 };
const original = { ...neutral, strength: 0 };

// Compile the fixed table once. Only the four numeric uniforms change during an edit.
const grade = defineEffect({
  name: "showcase-photo", geometry: "color", bounds: "layer", capabilities: ["webgpu"],
  parameters: { look: { min: 0, max: looks.length - 1 }, strength: { min: 0, max: 1 },
    exposure: { min: -1, max: 1 }, contrast: { min: 0.5, max: 1.5 } },
  wgsl: `
    let rows = array<vec4f, ${looks.length * 3}>(
      ${looks.flatMap(item => item.rows.map(row => `vec4f(${row.map(n => n.toFixed(5))})`)).join(",")});
    let i = u32(parameters.x) * 3u;
    let rgb = vec4f(color.rgb, 1.0);
    let tinted = vec3f(dot(rows[i], rgb), dot(rows[i+1u], rgb), dot(rows[i+2u], rgb));
    let lit = mix(color.rgb, tinted, parameters.y) * exp2(parameters.z);
    return vec4f((lit - 0.5) * parameters.w + 0.5, color.a);`,
});

function matrix(index: number, { strength, exposure, contrast } = neutral) {
  return looks[index].rows.map((row, i) => row.map((value, j) =>
    (value * strength + (i === j ? 1 - strength : 0)) * 2 ** exposure * contrast + (j === 3 ? (1 - contrast) / 2 : 0)));
}

function Filter({ id, rows }: { id: string; rows: number[][] }) {
  return <filter id={id} colorInterpolationFilters="sRGB">
    <feColorMatrix values={rows.map(([r, g, b, offset]) => `${r} ${g} ${b} 0 ${offset}`).join(" ") + " 0 0 0 1 0"} />
  </filter>;
}

// Export source pixels, not a screenshot of the scaled preview or the rest of the stage.
async function save(image: HTMLImageElement, rows: number[][]) {
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser could not create an export canvas.");
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = pixels.data;
  for (let at = 0; at < data.length; at += 4) {
    const r = data[at], g = data[at + 1], b = data[at + 2];
    for (let i = 0; i < 3; i++) {
      const row = rows[i];
      data[at + i] = r * row[0] + g * row[1] + b * row[2] + 255 * row[3];
    }
  }
  context.putImageData(pixels, 0, 0);
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve));
  if (!blob) throw new Error("The browser could not encode this PNG.");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "underglass.png";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function PhotoEditor() {
  const scene = useScene();
  const [source, setSource] = useState(lake);
  const [family, setFamily] = useState(families[0]);
  const [selected, select] = useState(1);
  const [settings, adjust] = useState(neutral);
  const [compare, setCompare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const pending = useRef<string | null>(null);
  const values = compare ? original : settings;
  const { strength, exposure, contrast } = values;
  useSceneArt(() => ({ layout: {}, className: "photo-frame",
    content: <img ref={image} src={source} alt="" onLoad={() => setReady(true)}
      onError={() => setError("The photo could not be displayed.")} /> }), [source]);
  useEffect(() => {
    scene.setChain([{ kind: "custom", definition: grade, parameters: { look: selected, strength, exposure, contrast },
      time: { seconds: 0 }, ...policy }]);
  }, [scene, selected, strength, exposure, contrast]);
  useEffect(() => () => { scene.setChain(residentChain()); }, [scene]);
  useEffect(() => () => { if (source !== lake) URL.revokeObjectURL(source); }, [source]);
  useEffect(() => () => { if (pending.current) URL.revokeObjectURL(pending.current); }, []);

  async function open(photo: File) {
    setError("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(photo.type)) {
      setError("Choose a JPEG, PNG or WebP image."); return;
    }
    const url = URL.createObjectURL(photo);
    pending.current = url;
    setBusy(true);
    const next = new Image();
    next.src = url;
    try {
      await next.decode();
      if (next.naturalWidth * next.naturalHeight > 24_000_000 || Math.max(next.naturalWidth, next.naturalHeight) > 8192) {
        throw new Error("Choose a photo up to 24 MP and 8192 pixels per side.");
      }
      // Only publish the browser-resolved local image URL after a successful decode.
      const decoded = new URL(next.currentSrc);
      if (decoded.protocol !== "blob:" || decoded.origin !== location.origin) {
        throw new Error("The photo must come from this device.");
      }
      setReady(false);
      setCompare(false);
      setSource(decoded.href);
    } catch (failure) {
      URL.revokeObjectURL(url);
      setError(failure instanceof DOMException ? "This photo could not be decoded." : String(failure));
    } finally { pending.current = null; setBusy(false); }
  }

  return <Surface id="photo-tools" className="photo-tools" aria-label="Photo editor">
    <svg width="0" height="0" aria-hidden="true"><defs>
      <Filter id="photo-edit" rows={matrix(selected, values)} />
      {family.looks.map(item => <Filter key={item.name} id={`grade-${item.name}`} rows={item.rows} />)}
    </defs></svg>
    <div className="photo-bar">
      <strong>Darkroom</strong>
      <input hidden ref={file} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Choose a local photo"
        onChange={event => { const photo = event.target.files?.[0]; event.target.value = ""; if (photo) void open(photo); }} />
      <button disabled={busy} onClick={() => file.current?.click()}>Open photo</button>
      <button className="photo-save" disabled={busy || !ready} onClick={async () => {
        setError(""); setBusy(true);
        try { await save(image.current!, matrix(selected, values)); }
        catch (failure) { setError(String(failure)); } finally { setBusy(false); }
      }}>Save PNG</button>
    </div>
    <div className="photo-caption">
      <span>{source === lake ? "St. Mary Lake" : "Local photo"} / {strength ? looks[selected].name : exposure || contrast !== 1 ? "Custom" : "Original"}</span>
      <button aria-pressed={compare} onClick={() => setCompare(!compare)}>Original</button>
    </div>
    <div className="photo-panel">
      <h3>Filters <small>24</small></h3>
      <div className="photo-families">{families.map(group =>
        <button key={group.name} aria-pressed={group === family} onClick={() => setFamily(group)}>{group.name}</button>)}</div>
      <div className="photo-looks">{family.looks.map(item =>
        <button key={item.name} aria-pressed={item === looks[selected] && strength > 0} onClick={() => {
          select(looks.indexOf(item)); setCompare(false); if (!settings.strength) adjust({ ...settings, strength: 1 });
        }}>
          <img src={source} alt="" style={{ filter: `url(#grade-${item.name})` }} />{item.name}
        </button>)}</div>
      <h3>Adjust <button onClick={() => { adjust(original); setCompare(false); }}>Reset</button></h3>
      {(["strength", "exposure", "contrast"] as const).map(key => <label key={key}>
        {key}<span>{key === "exposure" ? `${settings[key].toFixed(2)} EV` : `${Math.round(settings[key] * 100)}%`}</span>
        <input type="range" aria-label={key} min={grade.parameters[key].min} max={grade.parameters[key].max} step="0.01"
          value={settings[key]} onChange={event => { setCompare(false); adjust({ ...settings, [key]: event.target.valueAsNumber }); }} />
      </label>)}
    </div>
    <div className="photo-status" role="status">{error || (busy ? "Processing locally..." : "On this device only. No uploads.")}</div>
  </Surface>;
}
