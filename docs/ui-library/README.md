# Strata documents

Strata is the 3D design language of `@underglass/ui`. This directory holds its plans, its specification and the
component pages. Each document has one status here, so you can tell what exists from what is still a proposal.

- **implemented**: the code is in `packages/ui` or `packages/core`, and the document describes it.
- **proposal**: the document describes something not yet built, or values that are still provisional.

Documents on the Strata work that has landed are **implemented**, even when their own header still says "plan" or
"draft": the header records the date it was written. The probe reports and design notes written along the way are in
the [archive](../archive/): [Phase 0](../archive/phase0.md), [Phase 4](../archive/phase4.md),
[Objects](../archive/phase4-objects.md), [Phase 5](../archive/phase5.md),
[Instrument Phase I0](../archive/instrument-phase0.md) and [Instrument design notes](../archive/instrument-phase2.md).

| Document | Status | What it is |
| --- | --- | --- |
| [plan.md](plan.md) | implemented | The plan for the library: scope, tiers, the GPU presentation levels. All its phases landed. |
| [design-language.md](design-language.md) | implemented | The specification: rules, tokens, ranges. The tokens ship in `packages/ui/src/tokens`. |
| [rendering-model.md](rendering-model.md) | implemented | The engine-neutral rendering standard. Parts 1 to 3 are normative; part 2D (Instrument) is a draft that core implements. |
| [prototypes.md](prototypes.md) | implemented | The look prototypes (`ui-proto-look.html`) that settled the look. Throwaway pages, kept as the record. |
| [instrument.md](instrument.md) | implemented | The Instrument level: 3D-first hardware components. Core work items 1 to 5 and the components (Knob, Fader, Lamp and others) exist; the owner's look sign-off is pending. |
| [instrument-characters.md](instrument-characters.md) | implemented | How each character after `premium` was tuned. |
| [instrument-spec-notes.md](instrument-spec-notes.md) | proposal | The list of provisional values in the Instrument spec. They stay proposals until the look sign-off. |
| [components/](components/README.md) | implemented | One page per component, 57 in all: the markup contract that the HTML, React, Vue and Astro components render. |
