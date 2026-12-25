# Underglass documentation

Use HTML-in-Canvas with React or Vue, animate native controls with WebGPU, and choose between browser support, the polyfill and ordinary DOM.

## Guide

Start here if you are using Underglass or writing components for it.

1. [What is HTML-in-Canvas?](guide/html-in-canvas.md): the browser API Underglass builds on, with 2D and WebGPU examples.
2. [HTML-in-Canvas in React](guide/getting-started.md): a controlled input, motion and GPU enablement.
3. [Concepts](guide/concepts.md): the two modes, layers, admission, what the GPU adds over CSS.
4. [Motion](guide/motion.md): transitions, groups, `Presence`, animation ownership.
5. [Effects](guide/effects.md): built-in effects and your own WGSL.
6. [Building components](guide/components.md): the standard for components that work in Underglass.
7. [Troubleshooting](guide/troubleshooting.md): every fallback reason and its fix.
8. [HTML-in-Canvas polyfill and browser support](guide/polyfill.md): when to use `@underglass/html-in-canvas-polyfill` and what it costs.
9. [Other frameworks and plain DOM](guide/frameworks.md): the core runtime without React, and writing an adapter.
10. [Prerendering and hydration](guide/server-rendering.md): HTML rendered ahead of time, hydrated in place.
11. [Astro](guide/astro.md): an Underglass application in a `client:only` React island.

## AI coding agents

An [agent skill](https://agentskills.io) gives an AI coding agent the Underglass API and the rules that keep GPU
mode on. The [`skills` CLI](https://github.com/vercel-labs/skills), which supports Claude Code, Cursor, Codex,
GitHub Copilot and other agents, installs it in one of two ways.

From the installed packages, which matches the version the project installed and is updated with it (packages
newer than 1.2.0; [what ships where](distribution.md#the-agent-skill)):

```sh
npx skills sync
```

From the repository, which describes `main` and can be ahead of the installed version:

```sh
npx skills add RaananW/underglass
```

The skill is [`skills/underglass`](../skills/underglass/SKILL.md): a short `SKILL.md` and a copy of the Guide and
Reference pages below. An agent that reads the web can start from <https://underglass.dev/llms.txt> instead.

## Reference

- [API reference](api.md): every export, option and contract.
- [Effects contract](effects.md): effect validation, time and fallback rules in detail.
- [Worker compositor](worker.md): the worker path.
- [Distribution](distribution.md): packing and installing the library.
- [Showcase](showcase.md): the example gallery and its deployment.

## Articles

- [Real React controls, drawn by WebGPU: keeping every click on the right element](articles/real-controls-drawn-by-webgpu.md): how Underglass keeps hit-testing, focus and React's tree honest while the GPU draws real controls, what broke, what it costs and where it stops.
- [Choosing a renderer: CSS, React Three Fiber, React Konva or Underglass?](articles/choosing-a-renderer.md): when to use CSS, View Transitions, a scene renderer or live GPU presentation for HTML.

## Contributing

- [Architecture](architecture.md) and the GPU-first contract.
- [Open issues](open-issues.md): known limits and unperformed validation.
- [Releasing](releasing.md): versions, changesets, the Release workflow and how to enable publishing.
- [Change notes](changes/README.md): the notes written before Changesets, kept as history.
- [GPU browser tests in CI](ci-gpu-runner.md): the self-hosted GPU runner.
- [Probe: a pinned stage driven by scroll](showcase-deck-probe.md): the evidence behind the planned home page.
- [Strata documents](ui-library/README.md): the status of each plan, spec and component page of the 3D UI library.
- [3D UI library plan](ui-library/plan.md): the plan for a component library with its own 3D design language.
- [Instrument level plan](ui-library/instrument.md): 3D-first hardware components (knobs, faders, switches, lamps) as a fourth Strata level.
- [Strata design language](ui-library/design-language.md): the spec and [tokens](../packages/ui/src/tokens/strata.tokens.json) of the 3D UI library.
- [Archive](archive/): the phase-by-phase engineering history, measurements and verification records.
