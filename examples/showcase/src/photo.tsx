import { useEffect, useMemo, useRef, useState } from "react";
import { Surface } from "@underglass/react";
import { defineColorFilters, duotone, type ColorMatrix, type RGB } from "@underglass/core/filters";
import { residentChain, useScene, useSceneArt } from "./scene";
import lake from "./st-mary-lake.jpg";
import "./photo.css";

function look(name: string, dark: RGB, light: RGB, chroma: number) {
  return { name, rows: duotone(dark, light, chroma) };
}

const families: { name: string; looks: { name: string; rows: ColorMatrix }[] }[] = [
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
  { name: "Light", looks: [
    look("Dawn", [61, 26, 78], [308, 267, 173], 0.55),
    look("Mist", [92, 117, 132], [254, 260, 267], 0.42),
    look("Sunbeam", [40, 17, -28], [342, 311, 215], 1.25),
    look("Dusk", [13, 5, 54], [282, 157, 129], 0.65),
    look("Moonlit", [-36, -14, 28], [136, 199, 246], 0.35),
    look("Neon", [-62, -37, 87], [327, 250, 283], 1.85),
  ] },
  { name: "Prism", looks: [
    { name: "Infrared", rows: [[0, 1.3, 0, -0.1], [0.8, 0, 0.15, 0], [0, 0.2, 0.65, 0.09]] },
    { name: "Lagoon", rows: [[0.5, 0.1, 0, 0], [0, 0.3, 0.85, 0], [0.65, 0.5, 0, 0.04]] },
    { name: "Candy", rows: [[0.1, 0, 1.15, 0], [0, 0.8, 0, 0.08], [0.95, 0, 0, 0.17]] },
    { name: "Solar", rows: [[-1, 0, 0, 1], [0, 1, 0, 0], [0, 0, -1, 1]] },
    { name: "Voltage", rows: [[1.8, -0.8, 0, 0], [0, 1.9, -0.9, 0], [-0.7, 0, 1.7, 0]] },
    { name: "Orbit", rows: [[0, 0, 1, 0], [1, 0, 0, 0], [0, 1, 0, 0]] },
  ] },
];
const looks = families.flatMap(family => family.looks);
const grade = defineColorFilters(looks.map(item => item.rows));
const neutral = { strength: 1, exposure: 0, contrast: 1 };
const original = { ...neutral, strength: 0 };
const limits = { strength: [0, 1], exposure: [-1, 1], contrast: [0.5, 1.5] };

function Filter({ id, rows }: { id: string; rows: ColorMatrix }) {
  return <filter id={id} colorInterpolationFilters="sRGB">
    <feColorMatrix values={rows.map(([r, g, b, offset]) => `${r} ${g} ${b} 0 ${offset}`).join(" ") + " 0 0 0 1 0"} />
  </filter>;
}

// Export source pixels, not a screenshot of the scaled preview or the rest of the stage.
async function save(image: HTMLImageElement, rows: ColorMatrix) {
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
  const matrix = grade.matrix(selected, values);
  const previews = useMemo(() => family.looks.map(item =>
    <Filter key={item.name} id={`grade-${item.name}`} rows={grade.matrix(looks.indexOf(item))} />), [family]);
  useSceneArt(() => ({ layout: {}, className: "photo-frame",
    content: <img ref={image} src={source} alt="" onLoad={() => setReady(true)}
      onError={() => setError("The photo could not be displayed.")} /> }), [source]);
  useEffect(() => {
    scene.setChain([grade.effect(selected, values)]);
  }, [scene, selected, values]);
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
      <Filter id="photo-edit" rows={matrix} />
      {previews}
    </defs></svg>
    <div className="photo-bar">
      <strong>Darkroom</strong>
      <input hidden ref={file} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Choose a local photo"
        onChange={event => { const photo = event.target.files?.[0]; event.target.value = ""; if (photo) void open(photo); }} />
      <button disabled={busy} onClick={() => file.current?.click()}>Open photo</button>
      <button className="photo-save" disabled={busy || !ready} onClick={async () => {
        setError(""); setBusy(true);
        try { await save(image.current!, matrix); }
        catch (failure) { setError(String(failure)); } finally { setBusy(false); }
      }}>Save PNG</button>
    </div>
    <div className="photo-caption">
      <span>{source === lake ? "St. Mary Lake" : "Local photo"} / {strength ? looks[selected].name : exposure || contrast !== 1 ? "Custom" : "Original"}</span>
      <button aria-pressed={compare} onClick={() => setCompare(!compare)}>Original</button>
    </div>
    <div className="photo-panel">
      <h3>Filters <small>{looks.length}</small></h3>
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
        <input type="range" aria-label={key} min={limits[key][0]} max={limits[key][1]} step="0.01"
          value={settings[key]} onChange={event => { setCompare(false); adjust({ ...settings, [key]: event.target.valueAsNumber }); }} />
      </label>)}
    </div>
    <div className="photo-status" role="status">{error || (busy ? "Processing locally..." : "On this device only. No uploads.")}</div>
  </Surface>;
}
