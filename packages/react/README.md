# HTML-in-Canvas for React with Underglass

`@underglass/react` uses HTML-in-Canvas and WebGPU to animate the original controls in your React app.
Inputs, focus and clicks stay native. The ESM adapter needs matching React and React DOM
versions (`^18.3.1` or `^19.0.0`) and brings the framework-neutral `@underglass/core` runtime
with it. It follows semantic versioning ([what that covers](https://underglass.dev/docs/reference/api#versioning-and-stability)); known limits are in [open issues](https://github.com/RaananW/underglass/blob/main/docs/open-issues.md).

[React tutorial](https://underglass.dev/docs/guide/getting-started) · [Live examples](https://underglass.dev/examples) · [API reference](https://underglass.dev/docs/reference/api) · [Source](https://github.com/RaananW/underglass)

```sh
npm install @underglass/react react react-dom
```

Without native HTML-in-Canvas the app stays in ordinary DOM by default. On browsers with
WebGPU and `Element.moveBefore`, you can opt into
[`@underglass/html-in-canvas-polyfill`](https://underglass.dev/docs/guide/polyfill)
before enabling GPU mode. It adds capture latency and is not required for DOM fallback.

Import supported runtime APIs from `@underglass/react`; it re-exports the core
types and helpers React applications need. The separate
`@underglass/react/build` export is for build tooling, providing compositor
generation and animation lowering; other internal subpaths are not exported.
The `@underglass/css-compiler` package supplies opt-in JSON-configured
Vite/webpack integration and generated `CompiledProgramSet` artifacts.
Pass one to `mountCanvasApp` and explicitly call `ownCompiledAnimation` after
original-element enrollment. Existing runtime CSS/WAAPI APIs remain available
for noncompiled applications.

The opt-in `@underglass/react/worker` adapter and
`@underglass/react/worker/thread` entry move shared WebGPU
composition/upload and decorative clocks to an app-owned module worker.
Generate its literal program with `workerCompositorProgram` from `/build`.
React/DOM/layout/capture remain on the main thread; essential controls have
fixed geometry. This is a separate bounded route, not a CSS speedup,
arbitrary-component worker adapter or replacement for the default runtime.

React retains the original controls and state. GPU admission requires
functional native capture, current hit geometry and the qualified browser
contract; useful default DOM is not proof of GPU support.

See the [distribution contract](https://github.com/RaananW/underglass/blob/main/docs/distribution.md)
(also bundled as `docs/distribution.md`) for bootstrap, peer requirements, browser limits
and explicit disable/disposal. Repository examples, tooling and historical evidence are
not package contents. Manual (screen reader, physical device) and performance-budget
qualification remain open.

## License

Apache License 2.0. See [LICENSE](LICENSE).
