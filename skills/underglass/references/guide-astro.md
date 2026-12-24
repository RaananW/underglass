<!-- Generated from docs/guide/astro.md by `npm run build:skills`. Do not edit: change the source and run it again. -->
# Astro

Online: https://underglass.dev/docs/guide/astro

An Astro site can run an Underglass application in an island. Astro renders the page, and a React component
loaded with `client:only="react"` starts Underglass in the browser. Everything in
[Getting started](guide-getting-started.md) holds inside it: the application starts in ordinary DOM, and GPU
presentation is an explicit `enable()`.

There is no Astro package. The island uses `@underglass/react` as any React application does. For the Strata
components rendered as HTML with no JavaScript, see `@underglass/ui/astro` in the
[Strata README](https://github.com/RaananW/underglass/blob/main/packages/ui/README.md#astro).

Use this pattern for an interactive example embedded in a page whose prose and navigation should work without
the demo. Keep a form or other content that must work **without JavaScript** outside the `client:only` island;
ordinary DOM mode inside the island means *without GPU*, not *without JavaScript*.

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
import UnderglassIsland from "../components/UnderglassIsland";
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

Save the island above as `src/components/UnderglassIsland.tsx`. In `src/components/Profile.tsx`, export the
`Profile` component from [Getting started](guide-getting-started.md#your-first-layer) as a named export (leave its
mounting code out; the island handles that).
With JavaScript enabled, use the profile before clicking **Enable GPU**. Then enable GPU and check that the mode
changes on a supported browser and the profile stays usable. If admission leaves it in DOM mode, use
[Troubleshooting](guide-troubleshooting.md) to diagnose it; optionally install
[`@underglass/html-in-canvas-polyfill`](guide-polyfill.md) in the browser before enabling GPU on compatible builds.

## What to know

- **Use `client:only` for this pattern.** Astro skips server rendering for that component, unlike `client:load`
  or `client:visible`, which hydrate server-rendered component markup. The browser effect owns the separate
  Underglass root here; it does not hydrate HTML for the profile. See
  [Astro's framework component guide](https://docs.astro.build/en/guides/framework-components/).
- **Two React roots.** The island's root holds only the island's own controls (here the Enable GPU button);
  the application lives in the root `mountCanvasApp` creates in the frame. React context does not cross from
  one to the other: put the application's providers inside the tree you pass to `mountCanvasApp`.
- **Never render the frame from the island.** A frame inside the island's own JSX would put the Underglass root
  inside another React root, which is not covered (framework-owned roots, SCOPE-003 in
  [open issues](https://github.com/RaananW/underglass/blob/main/docs/open-issues.md)).
- **Unmounting.** `dispose()` unmounts the application and `hosts.remove()` empties the frame, so the island can
  mount again into the same frame.
- **The frame is empty in the HTML.** The application renders in the browser. For HTML rendered ahead of time,
  see [Prerendering and hydration](guide-server-rendering.md), which this page does not combine with Astro.
- **Vue works the same way** with `npx astro add vue`, `@underglass/vue` and `client:only="vue"`; only the React
  island is tested.

The complete example is the
[Astro island fixture](https://github.com/RaananW/underglass/tree/main/fixtures/astro-island).
The repository's browser test fills and saves the form in DOM mode; in GPU mode it checks the hit target at the
drawn Save button's center and clicks there to verify that the original form updates without leaving GPU mode.
