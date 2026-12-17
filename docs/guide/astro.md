# Astro

An Astro site can run an Underglass application in an island. Astro renders the page, and a React component
loaded with `client:only="react"` starts Underglass in the browser. Everything in
[Getting started](getting-started.md) holds inside it: the application starts in ordinary DOM, and GPU
presentation is an explicit `enable()`.

There is no Astro package. The island uses `@underglass/react` as any React application does. For the Strata
components rendered as HTML with no JavaScript, see `@underglass/ui/astro` in the
[Strata README](../../packages/ui/README.md#astro).

## Install

```sh
npx astro add react          # Astro's React integration (@astrojs/react)
npm install @underglass/react
```

## The page

Underglass needs one sized element **outside every React root**, and an island is a React root. So the page
renders the frame as ordinary HTML, and the island only finds it:

```astro
---
import UnderglassIsland from "../components/UnderglassIsland.jsx";
---
<div id="stage" style="position: relative; width: 640px; height: 320px"></div>
<UnderglassIsland client:only="react" frame="stage" />
```

## The island

The island mounts the application from an effect, and disposes it when it unmounts:

```tsx
import { useEffect, useState } from "react";
import { createCanvasHosts, mountCanvasApp, type CanvasController } from "@underglass/react";
import { Profile } from "./Profile";

export default function UnderglassIsland({ frame }: { frame: string }) {
  const [controller, setController] = useState<CanvasController | null>(null);
  const [mode, setMode] = useState("dom");
  useEffect(() => {
    const hosts = createCanvasHosts(document.getElementById(frame)!);
    const gpu = mountCanvasApp({ ...hosts, onStatusChange: status => setMode(status.mode) }, <Profile />);
    setController(gpu);
    return () => { gpu.dispose(); hosts.remove(); };
  }, [frame]);
  return (
    <p>
      <button type="button" disabled={!controller} onClick={() => controller!.enable()}>Enable GPU</button>
      {" "}Mode: {mode}
    </p>
  );
}
```

`Profile` is an ordinary Underglass component, such as the one in [Getting started](getting-started.md#your-first-layer).

## What to know

- **Use `client:only`.** GPU presentation runs only in the browser, and `mountCanvasApp` creates its own root.
  `client:load` or `client:visible` would render the island on the server too, where there is no frame to mount
  into.
- **Two React roots.** The island's root holds only the island's own controls (here the Enable GPU button);
  the application lives in the root `mountCanvasApp` creates in the frame. React context does not cross from
  one to the other: put the application's providers inside the tree you pass to `mountCanvasApp`.
- **Never render the frame from the island.** A frame inside the island's own JSX would put the Underglass root
  inside another React root, which is not covered (framework-owned roots, SCOPE-003 in
  [open issues](../open-issues.md)).
- **Unmounting.** `dispose()` unmounts the application and `hosts.remove()` empties the frame, so the island can
  mount again into the same frame.
- **The frame is empty in the HTML.** The application renders in the browser. For HTML rendered ahead of time,
  see [Prerendering and hydration](server-rendering.md), which this page does not combine with Astro.
- **Vue works the same way** with `npx astro add vue`, `@underglass/vue` and `client:only="vue"`; only the React
  island is tested.

The complete example is `fixtures/astro-island`, and `tests/browser/astro-island.test.mjs` builds it and checks it
in DOM and GPU mode.
